// Inject after the library with disposable test storage.
setTimeout(async()=>{
 const lines=[]
 const check=(name,pass)=>{if(!pass)throw Error(name+' '+JSON.stringify(errors.map(t=>t.message)));lines.push('PASS '+name)}
 function delay(){return new Promise(r=>setTimeout(r,120))}
 async function picture(n){
 const c=document.createElement('canvas')
 c.width=250;c.height=160
 const ctx=c.getContext('2d')
 ctx.fillStyle='rgb('+n*33+',75,155)';ctx.fillRect(0,0,250,160)
 ctx.fillStyle='white';ctx.fillRect(n*20,n*10,60,90)
 return new File([await encode(c)],n+'.webp',{type:'image/webp'})
 }
 try{
 check('Loaded',!!state)
 const dt=new DataTransfer()
 dt.items.add(await picture(1));dt.items.add(await picture(2))
 document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))
 await delay()
 check('Drop two',batch.length===2)
 await commit(true);await delay()
 check('Persisted two',state.assets.length===2)
 const clipboard=new DataTransfer()
 clipboard.items.add(await picture(3))
 document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:clipboard,bubbles:true,cancelable:true}))
 await delay()
 check('Clipboard',batch.length===1)
 await commit(true);await delay()
 const img=await picture(4)
 const zip=new File([archive([['test.webp',new Uint8Array(await img.arrayBuffer())]])],'images.zip')
 await scan([{file:zip}]);await commit(true);await delay()
 check('ZIP',state.assets.length===4)
 await scan([{file:img,method:'file'}])
 check('Exact match',batch[0].exact)
 await commit(true);await delay()
 check('Repeat kept four',state.assets.length===4)
 window.prompt=()=> 'Test collection'
 $('#create').click();await delay()
 check('Create collection',!!state.sets['Test collection'])
 choose('All Photos');$('#all').click();await act('use')
 active=state.assets[3];await act('earlier');check('Reorder',state.order[2]===active.id)
 await act('cover');check('Cover',state.order[0]===active.id)
 state=null;await load();check('Reload persisted',state.order[0]===active.id)
 check('Mobile width',document.documentElement.scrollWidth===innerWidth)
 }catch(err){lines.push('FAIL '+err.message)}
 document.body.innerHTML='<pre style="white-space:pre-wrap"></pre>'
 document.querySelector('pre').textContent=lines.join('\n')
},100)
