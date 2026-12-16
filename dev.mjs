import http from 'node:http'
import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {studio} from './bundle.mjs'
const digest=b=>createHash('sha256').update(b).digest('hex')
const path=k=>k==='catalog-v1'?'.private/state.json':'.private/objects/'+k
const bucket={
 async get(k){
 const f=path(k)
 if(!existsSync(f))return null
 const data=readFileSync(f),etag=digest(data)
 return {body:data,etag,httpEtag:'"'+etag+'"',json:async()=>JSON.parse(data),arrayBuffer:async()=>data}
 },
 async put(k,data,opt){
 const f=path(k)
 if(opt.onlyIf.etagMatches&&digest(readFileSync(f))!==opt.onlyIf.etagMatches)return null
 if(opt.onlyIf.etagDoesNotMatch&&existsSync(f))return null
 writeFileSync(f+'.tmp',data);renameSync(f+'.tmp',f)
 return {httpEtag:'"'+digest(data)+'"'}
 }
}
const host='127.0.0.1:8787'
http.createServer(async(req,res)=>{
 try{
 if(req.headers.host!==host||!req.url.startsWith('/')||req.url.startsWith('//')||(!['GET','HEAD'].includes(req.method)&&req.headers.origin!=='http://'+host))throw Error('Local requests only')
 if(req.url.startsWith('/api/release'))throw Error('Publish only through the authenticated studio')
 const headers=new Headers(req.headers)
 headers.set('Origin','https://media.srcincotta.com')
 const r=await studio(new Request('https://media.srcincotta.com'+req.url,{headers,method:req.method,body:['GET','HEAD'].includes(req.method)?undefined:req,duplex:'half'}),{MEDIA:bucket})
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))
 }catch(e){res.writeHead(403);res.end(e.message)}
}).listen(8787,'127.0.0.1',()=>console.log('http://127.0.0.1:8787'))

