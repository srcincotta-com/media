const objectKey=/^[a-f0-9]{64}(-[0-9]{1,5})?$/
const assetKey=/^[a-f0-9]{64}$/
const catalog='catalog-v1'
const rootURL='https://media.srcincotta.com'
const listingPath='/copy/discoverhomesmiami.com'
function check(condition,reason='Invalid request'){
 if(!condition)throw new Error(reason)
}
function mediaType(b){
 const s=String.fromCharCode(...b.slice(0,16))
 if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg'
 if(s.startsWith('\x89PNG\r\n\x1a\n'))return 'image/png'
 if(s.startsWith('RIFF')&&s.slice(8,12)==='WEBP')return 'image/webp'
 if(/^GIF8[79]a/.test(s))return 'image/gif'
 if(s.slice(4,12)==='ftypavif')return 'image/avif'
 throw Error('Expected a JPEG, PNG, WebP, AVIF or GIF')
}
async function readBytes(r,limit){
 check(r.body&&Number(r.headers.get('content-length')||0)<=limit,'Missing or oversized content')
 const reader=r.body.getReader(),chunks=[]
 let total=0
 while(true){
 const {done,value}=await reader.read()
 if(done)break
 total+=value.length
 if(total>limit){await reader.cancel();throw Error('Size limit exceeded')}
 chunks.push(value)
 }
 const b=new Uint8Array(total)
 let offset=0
 for(const p of chunks){b.set(p,offset);offset+=p.length}
 return b
}
const publicSources=new Set(['www.homes.com','images.homes.com','www.realtor.com','ap.rdcpix.com','photos.zillowstatic.com','www.zillow.com','images.unsplash.com','images.pexels.com','srcincotta.com','www.srcincotta.com','upload.wikimedia.org','commons.wikimedia.org','www.silviacincotta.com','silviacincotta.com','developer.mozilla.org','mdn.github.io','interactive-examples.mdn.mozilla.net'])
function destination(s,base){
 const u=new URL(s,base)
 check(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&publicSources.has(u.hostname),'Unsupported host or protocol. Drop a local file instead.')
 u.hash=''
 return u.href
}
async function discover(raw){
 const url=destination(raw)
 const r=await fetch(url,{redirect:'manual',headers:{Accept:'text/html,image/*'},signal:AbortSignal.timeout(12000)})
 check(r.ok,'Source returned '+r.status+'. Redirects and restricted pages cannot be imported. Drop local files instead.')
 const type=r.headers.get('Content-Type')||''
 if(!type.includes('text/html')){
 const b=await readBytes(r,20971520)
 return new Response(b,{headers:{'Content-Type':mediaType(b)}})
 }
 const markup=new TextDecoder().decode(await readBytes(r,2097152))
 const results=new Map()
 let counter=0
 function group(el){
 const key=url+'#'+(++counter)
 const add=value=>{
 if(!value||results.size>=60)return
 try{
 const src=destination(value,url)
 if(!results.has(src))results.set(src,{url:src,group:key})
 }catch{}
 }
 for(const name of ['src','data-src','data-original','data-full','content'])add(el.getAttribute(name))
 for(const name of ['srcset','data-srcset'])for(const part of (el.getAttribute(name)||'').split(','))add(part.trim().split(/\s+/)[0])
 }
 if(typeof HTMLRewriter!=='undefined'){
 await new HTMLRewriter().on('img, picture source, meta[property="og:image"]',{element:group}).transform(new Response(markup, {headers:{'content-type':'text/html'}})).text()
 }else{
 for(const node of markup.match(/<(?:img|source)\b[^>]{1,8192}>/gi)||[]){
 const attrs=Object.fromEntries([...node.matchAll(/([a-z-]+)\s*=\s*["']([^"']*)["']/gi)].map(m=>[m[1].toLowerCase(),m[2].replaceAll('&amp;','&')]))
 group({getAttribute:k=>attrs[k]})
 }
 }
 return Response.json([...results.values()])
}
function cleanText(value){return String(value||'').replace(/[<>"&]/g,' ').slice(0,600)}
function photoList(items,publicMode=false,prefix='/api/file/'){
 return items.map(a=>{
 const path=k=>prefix+a.files[k]
 return {src:path('full'),thumbnail:path('thumb'),srcset:[...new Map(['small','medium','large','full'].map((k,i)=>[path(k),Math.min(a.w,[480,960,1600,2560][i])])).entries()].map(([s,w])=>s+' '+w+'w').join(', '),caption:cleanText(a.caption),alt:cleanText(a.alt),attribution:cleanText(a.credit)}
 })
}
function listingPage(template,photos){
 if(!photos.length)return template
 return template.replace('photos=[]',()=> 'photos='+JSON.stringify(photos).replaceAll('<','\\u003c')).replace('<style>',()=>'<link rel="preload" as="image" href="'+photos[0].src+'" imagesrcset="'+photos[0].srcset+'" imagesizes="(min-width:760px) 545px, 100vw"><style>')
}
function validate(next,old){
 check(next.assets.length<=5000&&next.assets.length>=old.assets.length,'Invalid catalog size')
 const ids=new Set(next.assets.map(a=>a.id))
 check(ids.size===next.assets.length&&old.assets.every(a=>ids.has(a.id)),'Removing originals is disabled')
 for(const a of next.assets){
 check(assetKey.test(a.id)&&a.id===a.files.original&&Number.isInteger(a.w)&&Number.isInteger(a.h)&&a.w>0&&a.h>0&&a.w*a.h<=50000000)
 for(const k of ['thumb','small','medium','large','full'])check(typeof a.files[k]==='string'&&objectKey.test(a.files[k])&&a.files[k].includes('-')&&!ids.has(a.files[k]),'Only derived images can be selected')
 check(Array.isArray(a.sources)&&a.sources.length&&Array.isArray(a.projects)&&Array.isArray(a.tags))
 if(a.approved)check(['Owned','Licensed'].includes(a.rights)&&a.proof?.trim()&&a.credit?.trim()&&a.reviewed,'Missing rights evidence')
 }
 check(Array.isArray(next.order)&&new Set(next.order).size===next.order.length&&next.order.every(id=>ids.has(id)))
 check(Object.keys(next.sets).every(k=>!['__proto__','constructor','prototype'].includes(k)&&next.sets[k].every(id=>ids.has(id))))
 for(const key of ['history','current','live'])next[key]=old[key]
 for(const id of old.live){
 const a=next.assets.find(x=>x.id===id)
 check(a.approved,'Unpublish this photo before withdrawing its approval.')
 }
 next.sets[next.publishedSet]=next.live
 next.sets[next.selection]=next.order
}
function release(s,options){
 const prior=options.version?s.history.find(v=>v.version===options.version):null
 if(options.version)check(prior,'Unknown version')
 const items=options.withdraw?[]:prior?prior.photos:s.order.map(id=>s.assets.find(a=>a.id===id))
 check(items.length||options.withdraw||prior,'No photos selected')
 const photos=items.map(item=>{
 const a=s.assets.find(a=>a.id===item.id)
 check(a?.approved&&a.reviewed&&a.proof&&a.credit&&['Owned','Licensed'].includes(a.rights),'Publication blocked. Record rights and approval for every photo.')
 if(prior)check(JSON.stringify(item.files)===JSON.stringify(publicFiles(a)),'Framing changed. Review and approve this version again.')
 return {id:a.id,w:a.w,caption:item.caption,alt:item.alt,credit:a.credit,files:publicFiles(a)}
 })
 const version=crypto.randomUUID()
 s.history.push({version,date:new Date().toISOString(),photos})
 s.current=version;s.live=photos.map(a=>a.id);s.sets[s.publishedSet]=s.live
}
function publicFiles(a){
 const {thumb,small,medium,large,full}=a.files
 return {thumb,small,medium,large,full}
}
async function studio(req,env){
 const path=new URL(req.url).pathname,read=['GET','HEAD'].includes(req.method)
 if(!read&&(req.headers.get('Origin')!==rootURL||req.headers.get('X-Studio')!=='1'||!path.startsWith('/api/')))return denial('origin')
 const send=(data,type='application/json',status=200,etag)=>new Response(req.method==='HEAD'?null:data,{status,headers:{
 'Content-Type':type,'Cache-Control':'private,no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,noarchive',
 'Content-Security-Policy':"default-src 'none'; img-src 'self' blob: data: https://www.google.com https://maps.google.com; connect-src 'self'; frame-src https://www.google.com; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
 ...(etag?{ETag:etag}:{})}})
 try{
 if(path==='/'&&read)return send(library,'text/html; charset=utf-8')
 const store=env.MEDIA
 const value=async(limit=4000000)=>JSON.parse(new TextDecoder().decode(await readBytes(req,limit)))
 if(path==='/api/discover'&&req.method==='POST'){
 const r=await discover((await value(8192)).url)
 return send(r.body,r.headers.get('Content-Type'))
 }
 if(path.startsWith('/api/file/')){
 const key=path.slice(10)
 check(objectKey.test(key))
 if(req.method==='PUT'){
 const b=await readBytes(req,20971520),type=mediaType(b)
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('')
 check(key===hash||key===hash+'-0','File digest mismatch')
 if(key.endsWith('-0'))check(['image/webp','image/png'].includes(type)&&safeRendition(b),'Invalid rendition')
 await store.put(key,b,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:type}})
 return send('{}')
 }
 check(read)
 const file=await store.get(key)
 if(!file)return send('Missing image','text/plain',404)
 const b=new Uint8Array(await file.arrayBuffer())
 return send(b,mediaType(b))
 }
 const saved=await store.get(catalog)
 check(saved,'Catalog unavailable')
 if(path==='/api/state'&&read)return send(saved.body,'application/json',200,saved.httpEtag)
 const old=await saved.json()
 if(path==='/preview'&&read)return send(listingPage(propertyTemplate,photoList(old.order.map(id=>old.assets.find(a=>a.id===id)))),'text/html; charset=utf-8')
 if(req.headers.get('If-Match')!==saved.httpEtag)return send('Catalog changed. Reload before saving.','text/plain',409)
 let next=old
 if(path==='/api/state'&&req.method==='PUT'){next=await value();validate(next,old)}
 else if(path==='/api/release'&&req.method==='POST')release(next,await value(8192))
 else return send('Unknown action','text/plain',404)
 next.version=old.version+1
 const json=JSON.stringify(next)
 check(json.length<3900000,'Catalog limit reached')
 const result=await store.put(catalog,json,{onlyIf:{etagMatches:saved.etag}})
 if(!result)return send('Concurrent change. Reload.','text/plain',409)
 return send('{}','application/json',200,result.httpEtag)
 }catch(e){return send(String(e.message).slice(0,210),'text/plain',400)}
}
function safeRendition(b){
 const fmt=mediaType(b),d=new DataView(b.buffer,b.byteOffset,b.byteLength)
 let at=fmt==='image/webp'?12:8
 if(!['image/webp','image/png'].includes(fmt))return false
 while(at+8<=b.length){
 const web=fmt==='image/webp',i=at+(web?0:4),kind=String.fromCharCode(...b.slice(i,i+4))
 if(['EXIF','XMP ','eXIf','iTXt','tEXt','zTXt'].includes(kind))return false
 const size=d.getUint32(at+(web?4:0),web)
 at+=size+(web?8+size%2:12)
 }
 return at===b.length
}
// Named service entrypoint. Only site-approved renditions are visible here.
async function approved(store,key){
 const catalogObject=await store.get(catalog)
 const s=await catalogObject.json(),items=s.history.find(v=>v.version===s.current)?.photos||[]
 if(!key)return photoList(items,true,listingPath+'/media/')
 if(!objectKey.test(key)||!items.some(a=>Object.values(a.files).includes(key))||s.assets.some(a=>a.id===key))return new Response('Missing',{status:404})
 const file=await store.get(key)
 if(!file)return new Response('Missing',{status:404})
 const b=new Uint8Array(await file.arrayBuffer())
 if(!safeRendition(b))return new Response('Unavailable',{status:403})
 return new Response(b,{headers:{'Content-Type':mediaType(b),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
}
