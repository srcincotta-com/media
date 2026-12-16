const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
const parse=s=>JSON.parse(new TextDecoder().decode(decode(s)))
const denial=(code)=>new Response('Private archive · '+code,{status:403,headers:{'Cache-Control':'private, no-store'}})
export default {async fetch(req,env){
 const url=new URL(req.url)
 const members = new Set((env.MEMBERS || '').split(',').filter(Boolean))
 if(!['https://media.srcincotta.com','https://auth.srcincotta.com'].includes(url.origin)||(!['GET','HEAD'].includes(req.method)&&!(url.hostname==='media.srcincotta.com'&&url.pathname.startsWith('/api/')&&['POST','PUT'].includes(req.method))))return denial('request')
 if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.TEAM_URL)||!env.ACCESS_AUD)return denial('settings')
 let stage='session'
 try{
  const pieces=(req.headers.get('Cf-Access-Jwt-Assertion')||'').split('.')
  if(pieces.length!==3)return denial('session')
  const [h,p,s]=pieces, head=parse(h), body=parse(p), now=Date.now()/1000
  if(head.alg!=='RS256'||!head.kid||body.iss!==env.TEAM_URL||!Array.isArray(body.aud)||!body.aud.includes(env.ACCESS_AUD)||!Number.isFinite(body.exp)||body.exp<=now||body.nbf>now||body.type!=='app'||!members.has(body.email))return denial('claims')
  stage='keys'
  const res=await fetch(env.TEAM_URL+'/cdn-cgi/access/certs',{redirect:'manual'})
  if(!res.ok)return denial('keys-'+res.status)
  const jwk=(await res.json()).keys.find(k=>k.kid===head.kid&&k.kty==='RSA')
  stage='key-import'
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify'])
  stage='signature'
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(s),new TextEncoder().encode(h+'.'+p)))return denial('signature')
 }catch{return denial(stage)}

 if (url.hostname === 'auth.srcincotta.com') {
   return Response.redirect('https://media.srcincotta.com/screenshots',302)
 }
 if(url.pathname==='/'||url.pathname==='/preview'||url.pathname.startsWith('/api/'))return studio(req,env)
 const send = (data,type,status=200) => new Response(req.method==='HEAD'?null:data,{
   status, headers:{
     'Content-Type':type,
     'Cache-Control':'private, no-store',
     'Cross-Origin-Resource-Policy':'same-origin',
     'X-Content-Type-Options':'nosniff',
     'Referrer-Policy':'no-referrer',
     'X-Robots-Tag':'noindex, noarchive',
     'Content-Security-Policy':"default-src 'none'; img-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
   }
 })
 if (url.pathname === '/studio.svg') return send(vector,'image/svg+xml')
 const archive = await env.ARCHIVE.get('studio-v2','json')
 if (!archive) return send('Archive unavailable','text/plain',503)
 const match = url.pathname.match(/^\/screenshots\/2026\/12\/13\/([1-9]\d{0,4})\.png$/)
 if (match && archive.keys[match[1]-1]) {
   const data = await env.ARCHIVE.get(archive.keys[match[1]-1],'arrayBuffer')
   return data ? send(data,'image/png') : send('Capture unavailable','text/plain',503)
 }
 const path = url.pathname.replace(/\/$/,'')
 const view = !path || path==='/screenshots/2026/12/13' ? 'screenshots' : path.slice(1)
 if (!['screenshots','github','booking','websites','portfolio'].includes(view)) return send('Page not found','text/plain',404)
 const html = archive.page.replace('<!--viewer-->',portfolio)
   .replace("||'screenshots';all", "||'"+view+"';all")
   .replace('</html>','<script>'+viewer+'</script></html>')
 return send(html,'text/html; charset=utf-8')
}}
