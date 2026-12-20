import fs from 'node:fs'
import path from 'node:path'
import {pack,sha} from '../whp.mjs'
import {execFileSync} from 'node:child_process'
import {signatureName,signingData,verifiedFiles} from '../plugin-signature.mjs'
import {configPlugin,validateManifest} from '../config-plugin.mjs'

const dir=path.resolve(process.argv[2]||'examples/Training')
const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'))
const m=validateManifest(read('manifest.json'))
const config=m.type==='config'
if (config) configPlugin(m,read('rules.json'))
const names=config?['manifest.json','rules.json']:fs.readdirSync(dir,{recursive:true})
const files=new Map()
for (const name of names) {
  const file=path.join(dir,name)
  const stat=fs.lstatSync(file)
  if (stat.isDirectory()) continue
  if (!stat.isFile() || !/^(manifest\.json|waymarks\.json|rules\.json|index\.mjs|view\.js|fflogs(-fields)?\.mjs|(mechanics|solutions)\/[\w-]+\.mjs|(assets|maps)\/.+\.(webp|svg|png))$/.test(name.replaceAll('\\','/')))
    throw Error('非分发文件，请检查 '+name)
  files.set(name.replaceAll('\\','/'),fs.readFileSync(file))
}
const signing=process.argv.includes('--sign')
if (signing) {
  if (m.type!=='script') throw Error('仅对审核过的脚本插件签名')
  const digest=sha(signingData(pack(files)))
  const signature=execFileSync('pwsh',['-NoProfile','-NonInteractive','-File',
    path.join(import.meta.dirname,'sign-plugin.ps1'),digest],{windowsHide:true,encoding:'utf8'})
  files.set(signatureName,Buffer.from(signature.trim(),'base64'))
}
const buf=pack(files)
if (signing) verifiedFiles(buf)
const out=path.resolve(import.meta.dirname,'..','packages')
fs.mkdirSync(out,{recursive:true})
const file=path.join(out,m.id.toUpperCase()+'-'+m.version+(config||signing?'.whp':'.unsigned.whp'))
fs.writeFileSync(file,buf)
console.log(file,sha(buf))
