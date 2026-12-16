const maxBytes=20*1024*1024
let reviewing=false,batch=[],errors=[],queue=[],completed=0,scanning=false
function crc(bytes){
 let c=-1
 for(const b of bytes){c^=b;for(let j=0;j<8;j++)c=c>>>1^(c&1?0xedb88320:0)}
 return (c^-1)>>>0
}
async function limited(stream,limit){
 const parts=[];let total=0
 for await(const chunk of stream){
  total+=chunk.length
  if(total>limit)throw Error('Expanded file exceeds limit')
  parts.push(chunk)
 }
 return new Uint8Array(await new Blob(parts).arrayBuffer())
}
async function unzip(file){
 if(file.size>128*1024*1024)throw Error('ZIP exceeds 128 MB')
 const buf=await file.arrayBuffer(),view=new DataView(buf),u=i=>view.getUint16(i,true),v=i=>view.getUint32(i,true)
 let end=buf.byteLength-22
 while(end>=0&&end>buf.byteLength-65600&&v(end)!==0x06054b50)end--
 if(end<0||v(end)!==0x06054b50||u(end+10)>500)throw Error('Invalid ZIP or too many entries')
 let at=v(end+16),total=0,files=[]
 for(let i=0;i<u(end+10);i++){
  if(v(at)!==0x02014b50)throw Error('Invalid directory')
  const len=u(at+28),path=new TextDecoder().decode(new Uint8Array(buf,at+46,len)),start=v(at+42),size=v(at+24),compressed=v(at+20),method=u(at+10),sum=v(at+16)
  if((u(at+8)&1)||!([0,8].includes(method))||/(^|[\\/])\.\.([\\/]|$)|^[\\/]|^\w:/.test(path)||size>maxBytes||(total+=size)>200*1024*1024||size>compressed*200)throw Error('Unsafe, encrypted or oversized ZIP')
  at+=46+len+u(at+30)+u(at+32)
  if(!/\.(jpg|jpeg|png|webp|avif|gif|heic)$/i.test(path)||/(__MACOSX|\/\.)/.test(path))continue
  if(v(start)!==0x04034b50)throw Error('Bad ZIP header')
  const offset=start+30+u(start+26)+u(start+28)
  const bytes=new Uint8Array(buf,offset,compressed)
  if(method&&!window.DecompressionStream)throw Error('Extract this ZIP in Finder and drop the folder')
  const data=method?await limited(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')),size):bytes
  if(data.length!==size||crc(data)!==sum)throw Error('Corrupt ZIP entry')
  files.push(Object.assign(new File([data],last(path)),{originPath:path}))
 }
 if(!files.length)throw Error('No supported photos in ZIP')
 return files
}
function archive(parts){
 const head=[],index=[];let offset=0,dir=0
 for(const [filename,data] of parts){
 const name=new TextEncoder().encode(filename),sum=crc(data)
 function record(central){
 const o=central?6:0,h=new Uint8Array((central?46:30)+name.length),v=new DataView(h.buffer)
 v.setUint32(0,central?0x02014b50:0x04034b50,true)
 if(central){v.setUint16(4,20,true);v.setUint32(42,offset,true)}
 const base=central?2:0
 v.setUint16(base+4,20,true);v.setUint16(base+6,2048,true);v.setUint16(base+12,33,true)
 v.setUint32(base+14,sum,true);v.setUint32(base+18,data.length,true);v.setUint32(base+22,data.length,true)
 v.setUint16(base+26,name.length,true);h.set(name,central?46:30);return h
 }
 const h=record(false),d=record(true)
 head.push(h,data);index.push(d);offset+=h.length+data.length;dir+=d.length
 }
 const end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true)
 for(const i of [8,10])end.setUint16(i,parts.length,true)
 end.setUint32(12,dir,true);end.setUint32(16,offset,true)
 return new Blob([...head,...index,end.buffer],{type:'application/zip'})
}
async function digest(b){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('')}
function mimeOf(raw){
 const b=new Uint8Array(raw),s=String.fromCharCode(...b.slice(0,16))
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg'
 if(s.startsWith('\x89PNG\r\n\x1a\n'))return 'image/png'
 if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP')return 'image/webp'
 if(/^GIF8[79]a/.test(s))return 'image/gif'
 if(s.slice(4,12)==='ftypavif')return 'image/avif'
 throw Error('Unsupported image. Export as JPEG or PNG.')
}
async function pixels(file){
 const im=await createImageBitmap(file,{imageOrientation:'from-image'})
 if(im.width*im.height>50000000){im.close();throw Error('Over 50 megapixels')}
 return im
}
function resize(im,width,edit={}){
 const c=document.createElement('canvas'),turn=(edit.rotation||0)/90
 const w=turn%2?im.height:im.width,h=turn%2?im.width:im.height
 const f=(edit.crop||100)/100, [x,y]=(edit.focus||'50 50').split(' ').map(Number)
 c.width=Math.max(1,Math.round(Math.min(w*f,width)))
 c.height=Math.max(1,Math.round(c.width*h/w))
 const ctx=c.getContext('2d')
 ctx.scale(c.width/(w*f),c.height/(h*f));ctx.translate(w/2-(1-f)*w*x/100,h/2-(1-f)*h*y/100)
 ctx.rotate(turn*Math.PI/2);ctx.drawImage(im,-im.width/2,-im.height/2)
 return c
}
async function encode(c){
 const b=await new Promise(r=>c.toBlob(r,'image/webp',.89))
 if(!b)throw Error('Encoding failed')
 return b
}
function signature(im,f=1){
 const c=document.createElement('canvas');c.width=9;c.height=8
 const ctx=c.getContext('2d')
 ctx.drawImage(im,im.width*(1-f)/2,im.height*(1-f)/2,im.width*f,im.height*f,0,0,9,8)
 const px=ctx.getImageData(0,0,9,8).data
 const gray=i=>.299*px[i*4]+.587*px[i*4+1]+.114*px[i*4+2]
 return Array.from({length:64},(_,i)=>{const j=i+Math.floor(i/8);return gray(j+1)>gray(j)?'1':'0'}).join('')
}
function sharpness(im){
 const c=resize(im,Math.min(960,im.width)),p=c.getContext('2d').getImageData(0,0,c.width,c.height).data
 let sum=0,n=0
 for(let i=c.width+1;i<c.width*(c.height-1)-1;i+=3){
 if(i%c.width===0||i%c.width===c.width-1)continue
 let val=8*p[i*4+1]
 for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)if(dx||dy)val-=p[(i+dx+dy*c.width)*4+1]
 sum+=Math.min(255,Math.max(0,val))**2;n++
 }
 return Math.round(Math.sqrt(sum/(n||1))*10)/10
}
async function examine(file,method,url='',page='',group=''){
 if(file.size>maxBytes)throw Error('Image exceeds 20 MB')
 const mime=mimeOf(await file.slice(0,16).arrayBuffer()),id=await digest(file),im=await pixels(file)
 try{
 const hash=signature(im),variants=[hash,signature(im,.85),signature(im,.7)]
 const candidates=[...state.assets,...batch]
 const same=candidates.find(a=>a.id===id)
 const near=same||candidates.find(a=>[a.hash,...(a.variants||[])].some(sig=>variants.some(h=>[...sig].filter((v,i)=>h[i]!==v).length<=5)))
 const name=file.name||'Clipboard image'
 const path=file.webkitRelativePath||file.originPath||name
 const domain=path.split('/').includes('homes-com')?'homes.com':path.split('/').includes('realtor-com')?'realtor.com':'Local'
 const source={name,method,url,page,domain:url?new URL(url).hostname:domain,path}
 batch.push({id,sha256:id,name,hash,variants,mime,size:file.size,w:im.width,h:im.height,sharp:sharpness(im),date:new Date().toISOString().slice(0,10),sources:[source],preview:URL.createObjectURL(await encode(resize(im,300))),file,group,match:near,exact:!!same,checked:!same,rotation:0,crop:100,focus:'50 50'})
 }finally{im.close()}
}
async function upload(file,edit={}){
 const id=await digest(file),files={original:id}
 const im=await pixels(file)
 try{
 await api('file/'+id,file,'PUT')
 const done={}
 for(const [name,width] of Object.entries({thumb:240,small:480,medium:960,large:1600,full:2560})){
 const w=Math.min(width,Math.round((edit.rotation%180?im.height:im.width)*(edit.crop||100)/100))
 if(!done[w]){
 const blob=await encode(resize(im,width,edit)),key=(await digest(blob))+'-0'
 await api('file/'+key,blob,'PUT')
 done[w]=key
 }
 files[name]=done[w]
 }
 return files
 }finally{im.close()}
}
function clearReview(){
 reviewing=false;batch.forEach(a=>URL.revokeObjectURL(a.preview));batch=[];errors=[];queue=[];completed=0
}
function picker(){
 panel('Import media',`<div class="bar">${btn('files','Choose photos')}${btn('dir','Choose folder')}${btn('camera','Camera')}${btn('clipboard','Paste image')}</div><label>Image or webpage URLs<textarea id="urls" rows=5 placeholder="One https:// link per line"></textarea></label>${btn('discover','Find images','class=primary')}<p>Only supported public sources can be fetched. For restricted pages, drop authorized files here or use the picker. ZIP files up to 128 MB. Photos up to 20 MB each.</p>`)
}
function review(){
 reviewing=true
 panel('Review import',`<div data-id="media.import.review"><div class="bar"><label>Destination<select id="dest">${options(filter)}</select></label>${field('itags','Tags','')}${field('icredit','Attribution','')}<label>Rights<select id="irights"><option>Unknown</option><option>Private only</option><option>Owned</option><option>Licensed</option></select></label></div>
 <div class="bar">${field('minimum','Minimum width',0,'number','min=0 style="width:96px"')}<label><input type=checkbox id="noise" checked> Hide icons, logos & ads</label><label><input type=checkbox id="skip" checked> Skip exact duplicates</label><label><input type=checkbox id="best" checked> Largest per source group</label>${btn('mark','Select all')}</div>
 <progress id="prog" value="0" max="1"></progress> <span id="status"></span><div id="issues" class="error wrap"></div><div class="bar">${btn('commit','Import selected','class=primary')}${btn('everything','Import all')}${btn('retry','Retry failed')}${btn('cancel','Cancel')}</div><div id="review" class="grid"></div></div>`)
 for(const el of ['minimum','noise','skip','best'])$('#'+el).oninput=drawReview
 drawReview()
}
function allowed(){
 return batch.filter(a=>!a.done&&a.w>=+$('#minimum').value&&(!$('#noise').checked||(!/(?:^|[-_. ])(logo|icon|advert|banner|ads?|avatar|tracker)(?:[-_. ]|$)/i.test(a.name)&&Math.max(a.w,a.h)>=90))&&(!$('#best').checked||!a.group||!batch.some(b=>b.group===a.group&&b.w*b.h>a.w*a.h)))
}
function drawReview(){
 const list=allowed()
 $('#review').innerHTML=list.map(a=>`<div class="wrap"><label><img src="${a.preview}"><input type=checkbox data-n="${batch.indexOf(a)}" ${a.checked?'checked':''}> ${esc(a.name)}</label><small>${meta(a)}<br>${esc(a.sources[0].domain)} · ${a.date}<br>Private · ${a.exact?'Exact duplicate':a.match?'Similar':'New'}</small>${a.match?btn('match','Compare','data-value="'+batch.indexOf(a)+'"'):''}</div>`).join('')
 $('#skip').onchange=()=>{batch.filter(a=>a.exact).forEach(a=>a.checked=!$('#skip').checked);drawReview()}
 $('#review').onchange=e=>batch[e.target.dataset.n].checked=e.target.checked
 $('#status').textContent=completed+' processed · '+list.length+' visible · '+errors.length+' failed'
 $('#issues').textContent=errors.map(t=>t.message).join(' • ')
 $('#prog').max=Math.max(1,completed+queue.length);$('#prog').value=completed
 $('[data-act="commit"]').disabled=$('[data-act="everything"]').disabled=scanning
}
async function scan(tasks){
 if(scanning)return
 queue.push(...tasks)
 scanning=true
 if(!reviewing||!$('#review'))review()
 while(queue.length&&reviewing){
 const t=queue.shift()
 try{
 if(t.url){
 const response=await api('discover',{url:t.url})
 if(response.headers.get('content-type').includes('application/json')){
 if(t.page)throw Error('Expected a direct image')
 const links=await response.json()
 if(!links.length)throw Error('No accessible images. Drop files instead.')
 queue.push(...links.map(x=>({...x,page:t.url})))
 }else{
 const f=new File([await response.blob()],last(new URL(t.url).pathname)||'Web image')
 await examine(f,'URL',t.url,t.page,t.group)
 }
 }else if(/\.zip$/i.test(t.file.name)){
 queue.push(...(await unzip(t.file)).map(file=>({file,method:'ZIP'})))
 }else await examine(t.file,t.method)
 }catch(e){errors.push({...t,message:(t.url||t.file?.name)+' — '+e.message})}
 completed++
 if(reviewing&&$('#review'))drawReview()
 }
 scanning=false
 if(reviewing&&$('#review'))drawReview()
}
async function commit(all){
 const list=allowed().filter(a=>all||a.checked)
 const merge=allowed().filter(a=>!list.includes(a)&&a.exact&&$('#skip').checked)
 for(const a of merge){
 const item=lookup(a.id)
 if(item&&!item.sources.some(s=>s.path===a.sources[0].path&&s.url===a.sources[0].url))item.sources.push(a.sources[0])
 }
 if(!list.length&&!merge.length)throw Error('Choose at least one photo')
 const dest=$('#dest').value
 let count=0
 scanning=true;drawReview()
 $('#prog').max=Math.max(1,list.length)
 for(const a of list){
 if(!reviewing)break
 try{
 let item=lookup(a.id)
 if(!item){
 const {preview,file,match,checked,exact,group,...rest}=a
 item={...rest,files:await upload(file),caption:'',alt:'',projects:[],fav:false,rights:$('#irights').value,credit:$('#icredit').value,tags:tags($('#itags').value),reviewed:false}
 state.assets.push(item)
 if(match&&lookup(match.id)&&match.id!==item.id)state.pairs.push([item.id,match.id])
 }else if(!item.sources.some(s=>s.path===a.sources[0].path&&s.url===a.sources[0].url))item.sources.push(a.sources[0])
 include(dest,[item.id])
 a.done=true
 }catch(e){errors.push({file:a.file,method:a.sources[0].method,message:a.name+' — '+e.message})}
 if($('#prog'))$('#prog').value=++count
 }
 scanning=false
 await save('Library updated')
 if(errors.length&&reviewing)drawReview()
 else{modal.close();clearReview()}
}
async function walk(entry,path=''){
 if(entry.isFile)return [Object.assign(await new Promise((ok,no)=>entry.file(ok,no)),{originPath:path+entry.name})]
 const r=entry.createReader(),all=[]
 while(true){const part=await new Promise((ok,no)=>r.readEntries(ok,no));if(!part.length)break
 for(const child of part)all.push(...await walk(child,path+entry.name+'/'))}
 return all
}
function urls(s){return [...new Set(s.split(/\s+/).filter(x=>/^https?:\/\//i.test(x)))].map(url=>({url}))}
async function dropped(d,method='Drop'){
 const entries=Array.from(d.items||[]).map(i=>i.webkitGetAsEntry?.()).filter(Boolean)
 let files=Array.from(d.files||[])
 const links=urls(d.getData('text/uri-list')||d.getData('text/plain'))
 const imageSrc=d.getData('text/html').match(/<img[^>]+src=["'](https:[^"']+)/i)?.[1]
 if(entries.some(e=>e.isDirectory))files=(await Promise.all(entries.map(e=>walk(e)))).flat().sort((a,b)=>a.originPath.localeCompare(b.originPath,undefined,{numeric:true}))
 if(files.length)return scan(files.map(file=>({file,method})))
 if(imageSrc)return scan([{url:imageSrc}])
 if(links.length)return scan(links)
 const src=d.getData('text/html').match(/<img[^>]+src=["'](https:[^"']+)/i)?.[1]
 if(src)return scan([{url:src}])
 throw Error('Choose files or paste a direct HTTPS link.')
}
document.onpaste=e=>{
 if(e.target.matches?.('input,textarea')&&!e.clipboardData.files.length)return
 e.preventDefault();dropped(e.clipboardData,'Clipboard').catch(fail)
}
for(const id of ['files','dir','camera'])$('#'+id).onchange=e=>{const tasks=Array.from(e.target.files).sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,undefined,{numeric:true})).map(file=>({file,method:id}));e.target.value='';scan(tasks)}
$('#pick').onclick=()=>$('#files').click()
$('#folder').onclick=()=>$('#dir').click()
$('#import').onclick=$('#url').onclick=picker
modal.onclose=()=>{if(!modal.open)clearReview()}
