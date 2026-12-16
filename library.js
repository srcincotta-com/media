const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const btn=(act,title,extra='')=>`<button data-act="${act}" data-id="media.${act}" ${extra}>${esc(title)}</button>`
const local=location.protocol==='file:', base='/api/', modal=$('#modal'), info=$('#info'), tiles=$('#tiles')
const ref=(a,size='thumb')=>local?'objects/'+a.files[size]:base+'file/'+a.files[size]
const lookup=id=>state.assets.find(a=>a.id===id), selected=()=>[...picked].map(lookup).filter(Boolean)
const tags=s=>[...new Set(s.split(',').map(x=>x.trim()).filter(Boolean))]
const sizeText=n=>n>1048576?(n/1048576).toFixed(2)+' MB':Math.ceil(n/1024)+' KB'
const last=s=>s.split('/').pop()
const meta=a=>a.w+' × '+a.h+' · '+sizeText(a.size)+' · '+a.mime.split('/')[1].toUpperCase()
let state,etag,filter='All Photos',visible=[],picked=new Set(),active,focusIndex=0,toastTimer,dirty=false
const groups=['All Photos','Recent','Favorites','Unassigned','Duplicates','Working selection','Published']
function toast(s){clearTimeout(toastTimer);$('#toast').textContent=s;toastTimer=setTimeout(()=>$('#toast').textContent='',4500)}
function fail(e){toast(e.message);if(modal.open)$('#error').textContent=e.message}
async function api(path,body,method){
 if(local)throw Error('Use the signed-in studio for this action')
 const r=await fetch(base+path,{method:method||(body?'POST':'GET'),redirect:'error',headers:{'X-Studio':'1',...(body instanceof Blob?{}:{'Content-Type':'application/json'}),...(etag?{'If-Match':etag}:{})},body:body instanceof Blob?body:body?JSON.stringify(body):undefined})
 if(!r.ok)throw Error((await r.text()).slice(0,180)||'Request failed')
 return r
}
async function load(){
 if(local)state=JSON.parse(localStorage.getItem('studio-v1')||JSON.stringify(SEED))
 else{const r=await api('state');state=await r.json();etag=r.headers.get('etag')}
 const q=new URLSearchParams(location.hash.slice(1))
 if(q.has('collection'))filter=q.get('collection')
 if(q.has('asset')&&lookup(q.get('asset'))){active=lookup(q.get('asset'));picked.add(active.id);inspect(active)}
 render()
}
async function save(message='Saved'){
 if(dirty)throw Error('Save in progress. Wait and try again.')
 dirty=true
 try{
 state.sets[state.selection]=[...state.order]
 state.sets[state.publishedSet]=[...state.live]
 if(local)localStorage.setItem('studio-v1',JSON.stringify(state))
 else{const r=await api('state',state,'PUT');etag=r.headers.get('etag')}
 render();toast(message)
 }catch(e){alert('Changes were not saved. Reload before editing. '+e.message);throw e}
 finally{dirty=false}
}
function members(a){return Object.keys(state.sets).filter(k=>state.sets[k].includes(a.id))}
function related(a){return state.pairs.filter(g=>g.includes(a.id)).flat().filter(x=>x!==a.id).map(lookup).filter(Boolean)}
function list(key){
 if(key==='Working selection'||key===state.selection)return state.order.map(lookup).filter(Boolean)
 if(key==='Published'||key===state.publishedSet)return state.live.map(lookup).filter(Boolean)
 if(key==='Recent')return [...state.assets].reverse().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,100)
 return state.assets.filter(a=>{
 if(key==='All Photos')return true
 if(key==='Favorites')return a.fav
 if(key==='Duplicates')return a.sources.length>1||related(a).length
 if(key==='Unassigned')return !members(a).length
 if(key.startsWith('@'))return a.sources.some(s=>s.domain===key.slice(1))
 if(key.startsWith('#'))return a.tags.includes(key.slice(1))
 return members(a).some(k=>k===key||k.startsWith(key+'/'))
 })
}
function choose(key){
 filter=key;picked.clear();info.hidden=true;$('#side').classList.remove('open')
 $('#search').value='';location.hash=new URLSearchParams({collection:key});render()
}
function nav(key,name,depth=0){
 return `<button data-key="${esc(key)}" class="${key===filter?'on':''}" style="padding-left:${8+depth*9}px">${esc(name)}</button>`
}
function render(){
 const nodes=new Set()
 Object.keys(state.sets).forEach(k=>k.split('/').forEach((_,i,p)=>nodes.add(p.slice(0,i+1).join('/'))))
 const facets=(title,prefix,names)=>'<h3>'+title+'</h3>'+[...new Set(names)].sort().map(x=>nav(prefix+x,x)).join('')
 $('#tree').innerHTML=groups.map((k,i)=>nav(k,['▦','◷','♡','○','◫','✓','↗'][i]+' '+k)).join('')+'<h3>Collections</h3>'+[...nodes].sort().map(k=>nav(k,last(k),k.split('/').length-1)).join('')+facets('Sources','@',state.assets.flatMap(a=>a.sources.map(s=>s.domain)))+facets('Tags','#',state.assets.flatMap(a=>a.tags))
 const q=$('#search').value.toLowerCase()
 visible=list(filter).filter(a=>[a.name,a.caption,a.alt,a.id,a.label,...a.tags,...a.projects,...a.sources.flatMap(s=>[s.name,s.domain])].join(' ').toLowerCase().includes(q))
 $('#title').textContent=last(filter)
 $('#crumb').textContent=filter.split('/').slice(0,-1).join(' / ')||'LIBRARY'
 $('#total').textContent=visible.length+' photos'+(picked.size?' · '+picked.size+' selected':'')
 tiles.innerHTML=visible.map((a,i)=>`<button class="tile ${picked.has(a.id)?'on':''}" draggable=true data-asset="${a.id}" data-id="media.asset.open" aria-pressed="${picked.has(a.id)}"><img loading="lazy" src="${ref(a)}" alt="${esc(a.alt)}"><span class="tick">${picked.has(a.id)?'✓':''}</span><strong>${a.fav?'♥ ':''}${state.order[0]===a.id?'★ ':''}${esc(a.caption||a.name)}</strong><small>${esc(a.sources[0].domain)} · ${a.w} × ${a.h}</small></button>`).join('')||'<p>No matching photos</p>'
 $('#actions').innerHTML=picked.size?btn('add','Add to…')+btn('use','Select for site')+btn('duplicates.compare','Compare')+btn('export','Export')+btn('clear','Clear'):btn('preview','Preview site')+btn('publishMenu','Gallery versions')
}
function panel(title,content){
 modal.innerHTML=`<div class="bar"><h2>${esc(title)}</h2>${btn('close','Close ×','class="push"')}</div><div id="error" role="alert" class="error"></div>`+content
 if(!modal.open)modal.showModal()
}
function field(key,name,value,type='text',more=''){return `<label>${esc(name)}<input id="${key}" type="${type}" value="${esc(value)}" ${more}></label>`}
function options(selected,empty='Unassigned'){
 return '<option value="">'+empty+'</option>'+Object.keys(state.sets).filter(k=>k!==state.publishedSet).map(k=>`<option ${selected===k?'selected':''}>${esc(k)}</option>`).join('')
}
function inspect(a){
 active=a;info.hidden=false
 const i=state.order.indexOf(a.id)
 info.innerHTML=`<div class="bar">${btn('dismiss','×')}${btn('fav',a.fav?'♥':'♡')}${btn('open','Full screen')}</div>
 <h3>${esc(a.name)}</h3><div style="overflow:hidden"><img id="detail" src="${ref(a,'medium')}" alt="${esc(a.alt)}"></div>
 <p>${meta(a)}<br>${esc(a.date)} · ${state.live.includes(a.id)?'Published':i>=0?'Selected':a.reviewed?'Reviewed':'Imported'}</p>
 ${btn('asset.copy_url','Copy URL')} ${btn('snippet','HTML')} ${btn('md','Markdown')}
 <h3>Property gallery ${i<0?'':i+1+' / '+state.order.length}</h3>
 ${i<0?btn('use','Add to gallery'):btn('cover','Make cover')+btn('earlier','←')+btn('later','→')+btn('remove','Remove')}
 ${field('caption','Caption',a.caption)}${field('alt','Alt text',a.alt)}${field('tags','Tags, comma separated',a.tags.join(', '))}${field('projects','Projects',a.projects.join(', '))}
 ${field('credit','Attribution',a.credit)}
 <label>Rights<select id="rights">${['Unknown','Private only','Owned','Licensed'].map(x=>'<option '+(a.rights===x?'selected':'')+'>'+x+'</option>').join('')}</select></label>
 ${field('proof','Rights evidence or reference',a.proof||'')}
 <label><input type=checkbox id="approval" ${a.approved?'checked':''}> I confirm publication rights and approve this version</label>
 <details><summary>Non-destructive framing</summary>${field('rotation','Clockwise degrees',a.rotation,'number','min=0 max=270 step=90')}${field('crop','Frame retained (%)',a.crop,'range','min=25 max=100')}${field('fx','Focal point X',a.focus.split(' ')[0],'range')}${field('fy','Focal point Y',a.focus.split(' ')[1],'range')}</details>
 ${btn('save','Save & mark reviewed','class="primary"')}
 <p>${esc(members(a).join(' · '))}</p>
 <details><summary>Sources and technical details</summary>${a.sources.map(s=>'<p>'+esc([s.domain,s.name,s.url,s.method,s.path].filter(Boolean).join(' · '))+'</p>').join('')}<small>SHA-256 ${a.id}<br>dHash ${a.hash}<br>Edge score ${a.sharp}<br>Ratio ${(a.w/a.h).toFixed(3)}<br>${Object.keys(a.files).join(', ')}</small></details>
 <p>${related(a).length} possible matches</p>${btn('duplicates.compare','Compare versions')}${btn('export','Download…')}`
 const showFraming=()=>{
  const im=$('#detail')
  im.style.transform='rotate('+Number($('#rotation').value)+'deg) scale('+(100/Number($('#crop').value))+')'
  im.style.transformOrigin=$('#fx').value+'% '+$('#fy').value+'%'
  im.src=ref(a,'original')
 }
 for(const id of ['fx','fy','rotation','crop'])$('#'+id).oninput=showFraming
 info.scrollTop=0
}
function include(key,ids){
 if(!key||key===state.publishedSet)return
 const arr=key===state.selection?state.order:(state.sets[key]??=[])
 for(const id of ids)if(!arr.includes(id))arr.push(id)
}
function reorder(id,to){
 state.order=state.order.filter(k=>k!==id)
 state.order.splice(Math.max(0,to),0,id)
}
function compare(items){
 if(items.length<2)items=[items[0],...related(items[0])]
 if(items.length===1&&items[0].sources.length>1)items=items[0].sources.map(s=>({...items[0],name:s.name}))
 if(items.length<2)throw Error('Select two photographs to compare.')
 const sorted=[...items].sort((a,b)=>b.w*b.h-a.w*a.h||b.sharp-a.sharp||b.size-a.size)
 panel('Compare versions','<p>Suggested • '+esc(sorted[0].name)+'<br>Ranked by pixels, then edge detail, then encoded size. Inspect the framing and watermarks before choosing.</p><div class="compare">'+items.map(a=>`<div><img src="${a.preview||ref(a,'full')}"><p>${esc(a.name)}<br>${meta(a)} · ${(a.w/a.h).toFixed(2)}:1<br>Edge ${a.sharp} · ${(8*a.size/a.w/a.h).toFixed(2)} bits/pixel<br>${esc(a.sources[0].domain)}</p>${!a.preview&&!reviewing?btn('prefer','Prefer this version','data-value="'+a.id+'"'):''}</div>`).join('')+'</div>'+(reviewing?btn('review','Back to review'):''))
 modal.matchesList=items.map(a=>a.id)
}
function fullscreen(i){
 const v=$('#view');focusIndex=(i+visible.length)%visible.length
 const a=visible[focusIndex]
 v.innerHTML=`<div class="bar">${btn('back','←')}${focusIndex+1} / ${visible.length}${btn('forward','→')}${btn('exit','Close','class=push')}</div><img src="${ref(a,'full')}">${esc(a.caption||a.name)}`
 if(!v.open)v.showModal()
}
function doPick(el,multi){
 const id=el.dataset.asset
 if(!multi&&picked.size===1&&picked.has(id)&&!info.hidden){fullscreen(visible.indexOf(lookup(id)));return}
 if(!multi)picked.clear()
 if(multi&&picked.has(id))picked.delete(id);else picked.add(id)
 if(picked.size===1)inspect(selected()[0]);else info.hidden=true
 render()
}
tiles.onclick=e=>{const t=e.target.closest('.tile');if(t)doPick(t,e.metaKey||e.ctrlKey||e.shiftKey||e.target.matches('.tick'))}
tiles.ondragstart=e=>{const id=e.target.closest('.tile').dataset.asset;e.dataTransfer.setData('application/x-studio',JSON.stringify(picked.has(id)?[...picked]:[id]))}
document.ondragover=e=>{e.preventDefault();$('#drop').classList.add('over')}
document.ondragend=document.ondragleave=()=>$('#drop').classList.remove('over')
document.ondrop=async e=>{
 e.preventDefault();document.ondragend()
 try{
 const data=e.dataTransfer.getData('application/x-studio')
 if(!data)return await dropped(e.dataTransfer)
 const key=e.target.closest('[data-key]')?.dataset.key,ids=JSON.parse(data).filter(lookup)
 if(key===state.publishedSet||key==='Published')throw Error('Use Gallery versions to publish approved photos.')
 if(key==='Working selection'||Object.hasOwn(state.sets,key))include(key==='Working selection'?state.selection:key,ids)
 else if([state.selection,'Working selection'].includes(filter)&&e.target.closest('.tile')){
 const to=state.order.indexOf(e.target.closest('.tile').dataset.asset)
 ids.reverse().forEach(id=>reorder(id,to))
 }else return
 await save()
 }catch(err){fail(err)}
}
$('#tree').onclick=e=>{const k=e.target.closest('button');if(k)choose(k.dataset.key)}
$('#create').onclick=async()=>{const key=prompt('Collection path • use / for nesting',Object.hasOwn(state.sets,filter)?filter+'/':'')?.trim()
 if(!key||Object.hasOwn(state.sets,key)||groups.includes(key)||/^[#@]|__proto__|constructor|prototype/.test(key))return
 state.sets[key]=[];await save();choose(key)}
$('#all').onclick=()=>{picked=new Set(visible.map(a=>a.id));info.hidden=true;render()}
$('#size').oninput=e=>tiles.style.setProperty('--size',e.target.value+'px')
$('#listBtn').onclick=()=>tiles.classList.add('list')
$('#gridBtn').onclick=()=>tiles.classList.remove('list')
$('#search').oninput=()=>{picked.clear();info.hidden=true;render()}
$('#theme').onclick=()=>localStorage.appearance=document.body.classList.toggle('dark')?'dark':'light'
document.body.classList.toggle('dark',localStorage.appearance?localStorage.appearance==='dark':matchMedia('(prefers-color-scheme:dark)').matches)
$('#show').onclick=()=>$('#side').classList.add('open')
$('#hide').onclick=()=>$('#side').classList.remove('open')
$('#more').onclick=()=>panel(filter,btn('copySet','Copy collection URL')+btn('manifest','Export JSON')+btn('rename','Rename or move')+btn('detach','Remove selection from collection')+btn('deleteSet','Delete empty collection')+btn('preview','Preview property')+btn('publishMenu','Gallery versions'))
document.onkeydown=e=>{
 if(e.target.matches('input,textarea,select')||modal.open)return
 const open=$('#view').open
 if(e.key==='Escape')info.hidden=true
 if(!visible.length)return
 if(['ArrowLeft','ArrowRight'].includes(e.key)){
 e.preventDefault()
 const d=e.key==='ArrowLeft'?-1:1
 if(open)fullscreen(focusIndex+d)
 else{const el=tiles.children[(visible.indexOf(active)+d+visible.length)%visible.length];if(el){doPick(el,false);$('.tile.on').scrollIntoView({block:'nearest'})}}
 }
 if(e.key===' '&&active&&!open){e.preventDefault();fullscreen(visible.indexOf(active))}
}
