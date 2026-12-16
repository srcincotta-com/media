const publicBase='https://site.srcincotta.com/copy/discoverhomesmiami.com'
function download(blob,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function copy(text){
 try{await navigator.clipboard.writeText(text);toast('Copied')}
 catch{prompt('Copy this value',text)}
}
function share(a,kind){
 const published=state.history.find(x=>x.version===state.current)?.photos.find(x=>x.id===a.id)
 const uri=k=>published?publicBase+'/media/'+published.files[k]:new URL(ref(a,k),location.href).href
 const alt=esc(published?.alt||a.alt)
 const src=uri('full')
 const widths=new Map(['small','medium','large','full'].map((k,i)=>[uri(k),Math.min(published?.w||a.w,[480,960,1600,2560][i])]))
 const responsive=[...widths].map(([url,width])=>url+' '+width+'w').join(', ')
 if(!published&&!confirm('This link requires Studio sign-in. Copy it for private use?'))return
 return copy(kind==='md'?'!['+alt.replaceAll(']','')+']('+src+')':kind==='snippet'?'<img src="'+src+'" srcset="'+responsive+'" sizes="100vw" alt="'+alt+'">':src)
}
async function downloadItems(mode){
 const parts=[]
 if(selected().reduce((n,a)=>n+a.size,0)>250000000)throw Error('Choose a smaller batch (250 MB limit)')
 for(const a of selected()){
 const r=await fetch(ref(a,mode),{redirect:'error'})
 if(!r.ok)throw Error('Download failed for '+a.name)
 const bytes=new Uint8Array(await r.arrayBuffer())
 const ext=mimeOf(bytes.slice(0,16)).slice(6)
 parts.push([a.id.slice(0,10)+'-'+a.name.replace(/[^a-z0-9_-]/gi,'_').slice(0,90)+'.'+ext,bytes])
 }
 if(parts.length===1)download(new Blob([parts[0][1]]),parts[0][0])
 else download(archive(parts),'Studio-'+mode+'.zip')
}
async function edit(){
 const a=active
 if(!$('#rotation').checkValidity())throw Error('Choose 0, 90, 180 or 270 degrees')
 const next={rotation:+$('#rotation').value,crop:+$('#crop').value,focus:$('#fx').value+' '+$('#fy').value}
 const changed=Object.keys(next).some(k=>a[k]!==next[k])
 if($('#approval').checked&&(!['Licensed','Owned'].includes($('#rights').value)||!$('#proof').value.trim()||!$('#credit').value.trim()))throw Error('Approval requires ownership or a license, a reference and credit.')
 if(changed){
 if($('#approval').checked)throw Error('Save the new framing without approval first. Check watermarks before approving it.')
 const r=await api('file/'+a.id)
 a.files=await upload(await r.blob(),next)
 }
 Object.assign(a,next,{tags:tags($('#tags').value),projects:tags($('#projects').value),rights:$('#rights').value,proof:$('#proof').value.trim(),approved:$('#approval').checked,credit:$('#credit').value.trim(),caption:$('#caption').value,alt:$('#alt').value,reviewed:true})
 await save();inspect(a)
}
function menuVersions(){
 const pending=state.order.map(lookup).filter(a=>!a.approved)
 panel('Discover Homes Miami',`<p>${state.order.length} selected · ${pending.length} waiting for approval · ${state.live.length} published</p><p>Private edits remain private until you publish. Only licensed or owned photos with recorded approval can go live. Check credit and watermark visibility before publishing.</p>${btn('preview','Private preview')} ${btn('collection.publish','Publish selection','class=primary '+(pending.length||!state.order.length||local?'disabled':''))} ${btn('withdraw','Unpublish all',!state.live.length?'disabled':'')}<h3>Versions</h3>`+state.history.slice().reverse().map(v=>`<p>${esc(v.date)} · ${v.photos.length} photos ${btn('restore','Restore version','data-value="'+v.version+'"')}</p>`).join(''))
}
function preview(){
 if(local)return window.open('preview.html','_blank')
 window.open('/preview','_blank','noopener')
}
async function act(action,val){
 const a=active
 switch(action){
 case 'close':case 'cancel':modal.close();return
 case 'files':case 'dir':case 'camera':$('#'+action).click();return
 case 'clipboard':{
 if(!navigator.clipboard?.read)throw Error('Use Paste or Command + V in the library')
 const tasks=[]
 for(const item of await navigator.clipboard.read()){
 const mime=item.types.find(t=>t.startsWith('image/'))
 if(mime)tasks.push({file:new File([await item.getType(mime)],'Clipboard.'+mime.split('/')[1]),method:'Clipboard'})
 }
 if(!tasks.length)throw Error('No image in clipboard')
 return scan(tasks)}
 case 'discover':{const tasks=urls($('#urls').value);if(!tasks.length)throw Error('Paste a full HTTPS URL');return scan(tasks)}
 case 'retry':{const tasks=errors;errors=[];return scan(tasks)}
 case 'review':review();return
 case 'match':{const item=batch[val];return compare([item,item.match])}
 case 'mark':allowed().forEach(a=>a.checked=true);drawReview();return
 case 'commit':case 'everything':return commit(action==='everything')
 case 'exit':$('#view').close();return
 case 'back':case 'forward':fullscreen(focusIndex+(action==='back'?-1:1));return
 case 'dismiss':info.hidden=true;return
 case 'open':fullscreen(visible.indexOf(a));return
 case 'fav':a.fav=!a.fav;await save();inspect(a);return
 case 'save':return edit()
 case 'clear':picked.clear();info.hidden=true;render();return
 case 'add':panel('Add to collection','<select id="newdest">'+options(filter)+'</select>'+btn('assign','Add selected'));return
 case 'assign':if(!$('#newdest').value)throw Error('Pick a destination');include($('#newdest').value,[...picked]);modal.close();break
 case 'use':include(state.selection,[...picked]);break
 case 'earlier':case 'later':case 'cover':reorder(a.id,action==='cover'?0:state.order.indexOf(a.id)+(action==='earlier'?-1:1));break
 case 'remove':state.order=state.order.filter(id=>id!==a.id);break
 case 'duplicates.compare':return compare(selected())
 case 'prefer':{
 const ids=modal.matchesList
 for(const key of [state.selection,...Object.keys(state.sets).filter(k=>k.endsWith('/Best versions'))]){
 const arr=key===state.selection?state.order:state.sets[key],pos=arr.findIndex(id=>ids.includes(id))
 const newList=arr.filter(id=>!ids.includes(id))
 newList.splice(pos<0?newList.length:pos,0,val)
 if(key===state.selection)state.order=newList
 else state.sets[key]=newList
 }
 modal.close();break}
 case 'copySet':return copy(location.href.split('#')[0]+'#'+new URLSearchParams({collection:filter}))
 case 'rename':case 'deleteSet':case 'detach':{
 const keys=Object.keys(state.sets).filter(k=>k===filter||k.startsWith(filter+'/'))
 if(!keys.length)throw Error('Choose a collection in the sidebar')
 if(action==='detach'){
 if(filter===state.publishedSet||!state.sets[filter])throw Error('Choose a working collection')
 if(filter===state.selection)state.order=state.order.filter(id=>!picked.has(id))
 else state.sets[filter]=state.sets[filter].filter(id=>!picked.has(id))
 }else if(action==='deleteSet'){
 if(keys.length!==1||state.sets[filter]?.length!==0||[state.selection,state.publishedSet].includes(filter))throw Error('Only empty, unlinked leaf collections can be deleted')
 delete state.sets[filter];filter='All Photos'
 }else{
 const target=prompt('New path',filter)?.trim()
 if(!target||/^[#@]|__proto__|constructor|prototype/.test(target)||groups.includes(target))return
 const renamed=k=>target+k.slice(filter.length)
 if(keys.some(k=>Object.hasOwn(state.sets,renamed(k))))throw Error('Path already exists')
 for(const k of keys){const n=renamed(k);state.sets[n]=state.sets[k];delete state.sets[k];for(const prop of ['selection','publishedSet'])if(state[prop]===k)state[prop]=n}
 filter=target
 }
 modal.close();break}
 case 'manifest':{
 const data=visible.map(a=>({...a,memberships:members(a),related:related(a).map(x=>x.id),selected:state.order.includes(a.id),published:state.live.includes(a.id)}))
 return download(new Blob([JSON.stringify({version:state.version,collection:filter,assets:data},null,2)]),'collection.json')}
 case 'asset.copy_url':case 'snippet':case 'md':return share(a,action)
 case 'export':return panel('Download '+picked.size+' selected',btn('original','Originals')+btn('full','Optimized')+'<p>Multiple files are bundled into a ZIP. Originals can include private location data.</p>')
 case 'original':case 'full':return downloadItems(action)
 case 'preview':return preview()
 case 'publishMenu':return menuVersions()
 case 'restore':case 'collection.publish':case 'withdraw':{
 if(!confirm('Update the public property gallery now?'))return
 $('#error').textContent='Checking permissions and preparing release…'
 await api('release',{version:val||'',withdraw:action==='withdraw'})
 location.reload();return}
 }
 await save()
 if(!info.hidden&&a)inspect(a)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]')
 if(b)act(b.dataset.act,b.dataset.value).catch(fail)
})
load().catch(fail)
