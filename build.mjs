import { readFileSync, writeFileSync } from 'node:fs'
const read = name => readFileSync(name,'utf8')
const parts = {portfolio:'portfolio.html',viewer:'viewer.js',vector:'studio.svg'}
const constants = Object.entries(parts).map(([key,file])=>'const '+key+' = '+JSON.stringify(read(file))).join('\n')
writeFileSync('bundle.mjs',read('worker.mjs')+'\n'+constants+'\n')
