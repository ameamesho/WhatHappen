// Explicit opt-in: a local package never becomes discoverable just by existing.
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {sha,unpack} from '../whp.mjs'
import {verifiedFiles} from '../plugin-signature.mjs'
import {version,signingData,readCatalog,compare} from '../updates.mjs'
import {managed} from '../update-worker.mjs'

const file=path.resolve(import.meta.dirname,'..','updates.json')
const items=fs.existsSync(file)?readCatalog(fs.readFileSync(file)):[]
const [asset,minCore,channel='stable',notes]=process.argv.slice(2)
if(!asset||!/^\d+\.\d+\.\d+$/.test(minCore)||!['stable','preview'].includes(channel))
  throw Error('node tools/release.mjs <zip|whp> <minimum core version> [stable|preview] [notes]')
const bytes=fs.readFileSync(asset)
const entry={channel,minCore,file:path.basename(asset),sha256:sha(bytes)}
if(asset.endsWith('.whp')){
  const m=JSON.parse(verifiedFiles(bytes).get('manifest.json'))
  Object.assign(entry,{id:m.id,version:m.version,name:m.name,changes:notes||m.changes||'',tag:m.id.toUpperCase()+'-'+m.version})
  if(entry.file!==entry.tag+'.whp'||m.id==='core') throw Error('插件文件名或 ID 错误')
}else{
  const files=unpack(bytes,true)
  for(const key of files.keys()) if(!key.startsWith('WhatHappen/')||!managed(key.slice(11))) throw Error('非程序文件 '+key)
  for(const name of ['app.mjs','updates.mjs','WhatHappen.exe','runtime/node.exe','update-worker.mjs','index.html'])
    if(!files.has('WhatHappen/'+name)) throw Error('缺少 '+name)
  if(!notes||entry.file!=='WhatHappen-'+version+'-win-x64.zip'||!files.get('WhatHappen/updates.mjs').equals(fs.readFileSync(new URL('../updates.mjs',import.meta.url)))) throw Error('本体版本或说明错误')
  Object.assign(entry,{id:'core',version,name:'WhatHappen',changes:notes,tag:'v'+version})
}
const prev=items.find(a=>a.id===entry.id && a.channel===channel)
if(prev && compare(entry.version,prev.version)<0) throw Error('拒绝降级')
if(prev) Object.assign(prev,entry)
else items.push(entry)
const data={schema:1,items}
const signature=execFileSync('pwsh',['-NoProfile','-NonInteractive','-File',path.join(import.meta.dirname,'sign-plugin.ps1'),sha(signingData(data))],{encoding:'utf8',windowsHide:true}).trim()
const output=JSON.stringify({data,signature},null,2)+'\n'
readCatalog(output)
fs.writeFileSync(file,output)
console.log(entry.id,entry.version,entry.sha256)

