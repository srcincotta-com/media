import './build.mjs'
const {default:worker}=await import('./bundle.mjs')
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {readFileSync} from 'node:fs'
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048})
global.fetch=async()=>Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'test'}]})
const env={MEMBERS:'first@example.org,second@example.net',ARCHIVE:{get:async key=>key==='studio-v2'
  ? {keys:Array(11).fill('png'), page:"<!--viewer-->||'screenshots';all</html>"}
  : new Uint8Array([1,2])},TEAM_URL:'https://test.cloudflareaccess.com',ACCESS_AUD:'example'}
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
const base='https://media.srcincotta.com'
const token=claims=>{
 const data=encode({alg:'RS256',kid:'test'})+'.'+encode({iss:env.TEAM_URL,aud:['example'],email:'first@example.org',exp:Date.now()/1000+300,type:'app',...claims})
 return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url')
}
const run=(jwt,path='/github')=>worker.fetch(new Request(base+path,{headers:jwt?{'Cf-Access-Jwt-Assertion':jwt}:{}}),env)
for(const jwt of [null,'fake',token({email:'someone@example.org'}),token({email:'someone@example.net'}),token({exp:0}),token({aud:['wrong']}),token({iss:'wrong'}),token({})+'aaa'])assert.equal((await run(jwt)).status,403)
for(const email of ['first@example.org','second@example.net']){
 const res=await run(token({email}));assert.equal(res.status,200);assert.match(await res.text(),/\|\|'github';all/)
}
assert.equal((await run(null,'/index.html')).status,403)
console.log('Access tests passed using simulated tokens')

for (let i=1;i<=11;i++){
 const path='/screenshots/2026/12/13/'+i+'.png'
 assert.equal((await run(null,path)).status,403)
 assert.equal((await run(token({email:'other@example.com'}),path)).status,403)
 assert.equal((await run(token({}),path)).headers.get('Content-Type'),'image/png')
}
for(const path of ['/','/screenshots/2026/12/13','/github','/websites','/booking'])assert.equal((await run(token({}),path)).status,200)
assert.equal((await run(token({}),'/screenshots/2026/12/13/12.png')).status,404)

assert.equal((await run(token({}),'/studio.svg')).headers.get('Content-Type'),'image/svg+xml')
assert.equal((await run(token({}),'/portfolio')).status,200)
for(const allowed of [true,false]){
 const req=new Request('https://auth.srcincotta.com/',{headers:allowed?{'Cf-Access-Jwt-Assertion':token({})}:{}})
 assert.equal((await worker.fetch(req,env)).status,allowed?302:403)
}
// Test the size controls without a browser or any real customer data.
const nodes = {}
const select = name => nodes[name] ??= {querySelector:select,style:{},scrollTo(){}}
global.document = {querySelector:select,querySelectorAll:()=>[]}
await import('./viewer.js')
const img=select('img')
img.naturalWidth=2048
img.naturalHeight=1202
for (const width of [390,1400]) {
  Object.assign(select('.pane'),{clientWidth:width,clientHeight:850})
  select('.actual').onclick()
  assert.equal(img.style.width,'2048px')
  select('.fit').onclick()
  assert.equal(img.style.width,width+'px')
  select('.plus').onclick()
  assert.equal(img.style.width,width*1.5+'px')
}
