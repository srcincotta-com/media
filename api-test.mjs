import './build.mjs'
import {default as worker,studio,release,approved,validate,destination,discover} from './bundle.mjs'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
const raw=existsSync('.private/state.json')?readFileSync('.private/state.json','utf8'):null
const sample={assets:[],history:[],live:[],sets:{Selected:[],Published:[]},selection:'Selected',publishedSet:'Published',order:[],version:1}
const state=raw?JSON.parse(raw):sample
const initial=JSON.stringify(state)
const map=new Map([['catalog-v1',initial]])
const hash=b=>createHash('sha256').update(b).digest('hex')
const env={MEDIA:{
 async get(key){
 const b=map.get(key)||(/^[a-f0-9-]+$/.test(key)&&existsSync('.private/objects/'+key)?readFileSync('.private/objects/'+key):null)
 if(!b)return null
 const etag=hash(b)
 return {body:b,json:async()=>JSON.parse(b),etag,httpEtag:'"'+etag+'"',arrayBuffer:async()=>b}
 },
 async put(key,data,opt){
 if(opt.onlyIf.etagMatches&&hash(map.get(key))!==opt.onlyIf.etagMatches)return null
 map.set(key,data);return this.get(key)
 }
}}
const site='https://media.srcincotta.com'
const call=(path,method='GET',body,origin=site,tag='"'+hash(initial)+'"')=>studio(new Request(site+path,{method,headers:{Origin:origin,'X-Studio':'1','If-Match':tag},body}),env)
for(const path of ['/','/preview','/api/state','/api/file/'+'f'.repeat(64),'/api/release','/api/discover']){
 const r=await worker.fetch(new Request(site+path),{TEAM_URL:'https://studio.cloudflareaccess.com',ACCESS_AUD:'test'})
 assert.equal(r.status,403)
}
assert.equal((await call('/api/state','PUT',initial,'https://evil.example')).status,403)
assert.equal((await call('/api/state','PUT',initial,site,'bad')).status,409)
assert.equal((await call('/api/state','PUT',initial)).status,200)
const tag=(await call('/api/state')).headers.get('etag')
assert.equal((await call('/api/release','POST','{}',site,tag)).status,400)
assert.equal((await call('/api/file/'+'0'.repeat(64),'PUT','<svg/>')).status,400)
for(const bad of ['http://www.homes.com','https://localhost','https://127.0.0.1','https://[::1]','https://169.254.169.254','https://www.homes.com@evil.com','https://www.homes.com:444','https://x.homes.com','data:text/plain,abc'])assert.throws(()=>destination(bad))
global.fetch=async()=>Response.redirect('https://127.0.0.1/')
await assert.rejects(discover('https://www.homes.com'))
if(raw){
 const preview=await (await call('/preview')).text()
 assert.ok(preview.includes('Sold')&&preview.includes('Independent study'))
 for(const a of state.assets){
 assert.equal(hash(readFileSync('.private/objects/'+a.id)),a.id)
 for(const f of Object.values(a.files))assert.equal((await call('/api/file/'+f)).status,200)
 }
 assert.equal((await approved(env.MEDIA,state.assets[0].id)).status,404)
 assert.equal((await approved(env.MEDIA,state.assets[0].files.full)).status,404)
 const s=structuredClone(state)
 validate(s,state);assert.throws(()=>release(s,{}))
 s.order=[s.assets[0].id]
 Object.assign(s.assets[0],{approved:true,rights:'Owned',proof:'test',credit:'test'})
 release(s,{})
 const v=s.current
 map.set('catalog-v1',JSON.stringify(s))
 assert.equal((await approved(env.MEDIA,s.assets[0].files.full)).status,200)
 assert.equal((await approved(env.MEDIA,s.assets[0].id)).status,404)
 release(s,{withdraw:true});assert.equal(s.live.length,0)
 release(s,{version:v});assert.equal(s.live.length,1)
 const bytes=readFileSync('.private/objects/'+s.assets[0].id)
 global.fetch=async()=>new Response(bytes,{headers:{'content-type':'image/jpeg'}})
 const direct=await discover('https://images.homes.com/example.jpg')
 assert.equal(direct.headers.get('content-type'),'image/jpeg')
 assert.equal((await call('/api/file/'+hash(bytes),'PUT',bytes)).status,200)
 console.log('Private catalog checks passed',state.assets.length,'assets',state.order.length,'preview images')
}
console.log('Access rejection, CSRF, format, destinations, redirect, write and version tests passed')
