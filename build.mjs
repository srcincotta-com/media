import {readFileSync,writeFileSync,existsSync} from 'node:fs'
const read=name=>readFileSync(name,'utf8')
const template=read('library.html')
const ui=['library.js','intake.js','actions.js'].map(read).join('\n')
const library=template.replace('/*LIBRARY*/',()=>ui)
const prop='../websites/site.srcincotta.com/copy/discoverhomesmiami.com/index.html'
const propertyTemplate=read(existsSync(prop)?prop:'listing.html')
if(!propertyTemplate.includes('photos=[]'))throw Error('Require the empty public listing template')
const constants={library,propertyTemplate,portfolio:read('portfolio.html'),viewer:read('viewer.js'),vector:read('studio.svg')}
const bundle=[read('worker.mjs'),read('api.js'),...Object.entries(constants).map(([key,value])=>'const '+key+'='+JSON.stringify(value))].join('\n')
writeFileSync('bundle.mjs',bundle+'\nexport {studio,approved,release,destination,listingPage,photoList,discover,validate,library,propertyTemplate}\n')
writeFileSync('deploy.mjs',bundle+'\nimport {WorkerEntrypoint} from "cloudflare:workers";export class Gallery extends WorkerEntrypoint {async read(key){return approved(this.env.MEDIA,key)}}')
if(existsSync('.private/state.json')){
 const data=JSON.parse(read('.private/state.json'))
 const seed=JSON.stringify(data).replaceAll('<','\\u003c')
 writeFileSync('.private/index.html',template.replace('/*LIBRARY*/',()=> 'const SEED='+seed+';\n'+ui))
 const api=read('api.js')
 const fn=new Function(api+';return listingPage(arguments[0],photoList(arguments[1],false,"objects/"))')
 writeFileSync('.private/preview.html',fn(propertyTemplate,data.order.map(id=>data.assets.find(a=>a.id===id))))
}
