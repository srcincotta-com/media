// Test-only substitute for opaque renderer origins without secure Web Crypto.
if(!crypto.subtle)Object.defineProperty(crypto,'subtle',{value:{async digest(_,b){
 const out=new Uint32Array(8)
 for(const [i,x] of new Uint8Array(b).entries())out[i%8]=Math.imul(out[i%8]+x,16777619)
 return out.buffer
}}})
