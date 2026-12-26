import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { CdpBrowser } from '../cdp-client.mjs'
import { pack, unpack } from '../whp.mjs'
import { signatureName, verifiedFiles, signingData } from '../plugin-signature.mjs'
import { generateKeyPairSync, sign } from 'node:crypto'

const temp = fs.mkdtempSync(path.join(os.tmpdir(),'wh-store-'))
process.env.RAIDSCOPE_STATE=process.env.RAIDSCOPE_CONNECTOR_DIR=process.env.RAIDSCOPE_GAME=temp
const read=f=>fs.readFileSync(new URL(f,import.meta.url))
const training=read('../packages/TRAINING-1.0.0.whp')
const umad=read(`../packages/UMAD-${JSON.parse(read('../plugins/UMAD/manifest.json')).version}.whp`)
const {manage}=await import('../plugin-store.mjs')
await import('../plugins.mjs')
function change(fields) {
  const files=unpack(training)
  files.set('manifest.json',Buffer.from(JSON.stringify({...JSON.parse(files.get('manifest.json')),...fields})))
  return pack(files)
}
const install=bytes=>manage('install',null,bytes)
const list=async()=> (await manage('list')).plugins
const probe=()=>JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',`
  import { Source } from './source.mjs'
  import {review} from './core.mjs'
  import {html} from './replay.mjs'
  import {forReport} from './plugins.mjs'
  import {reportFight} from './adapters/fflogs-fight.mjs'
  const src=new Source('examples/Training/Network_training.log')
  src.read()
  const r=review(src.engine.history[0],true)
  const ff=review(reportFight({start:0,end:8000,fight:{id:1,startTime:0,encounterID:9999998,friendlyPlayers:[1]},
    actors:[{id:1,type:'Player',subType:'Paladin'},{id:2,type:'NPC'}],
    events:[{timestamp:1000,type:'begincast',sourceID:2,abilityGameID:0xff02,duration:3000}]}),true)
  console.log(JSON.stringify([r.mod,r.aoes.map(a=>a.kind),forReport(1085).id,ff.aoes.length,html(r,true).includes('data:image/')]))
`],{cwd:path.dirname(import.meta.dirname),windowsHide:true}))
let child
const browser=new CdpBrowser()
try {
  assert.equal((await list()).length,1)
  await install(training)
  assert.deepEqual(probe(),['training',['circle','donut'],'umad',1,true])
  await install(change({version:'1.0.1'}))
  const broken=Buffer.from(training)
  broken[48]^=1
  const script=unpack(umad)
  const unsigned=verifiedFiles(umad)
  await assert.rejects(install(pack(unsigned)),/签名/)
  const fake=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
  const forged=new Map(script)
  forged.set(signatureName,sign('sha256',signingData(pack(unsigned)),{
    key:fake.privateKey,dsaEncoding:'ieee-p1363'
  }))
  await assert.rejects(install(pack(forged)),/签名/)
  const changed=new Map(script)
  changed.set('manifest.json',Buffer.from(JSON.stringify({...JSON.parse(script.get('manifest.json')),version:'1.1.3'})))
  await assert.rejects(install(pack(changed)),/签名/)
  const damaged=Buffer.from(umad)
  damaged[10]^=1
  await assert.rejects(install(damaged),/签名/)
  script.set('index.mjs',Buffer.from('throw Error()'))
  await assert.rejects(install(pack(script)),/签名/)
  for(const bad of [broken,change({api:3}),change({id:'../bad'}),pack(script),Buffer.alloc(1024)])
    await assert.rejects(install(bad))
  assert.equal((await list()).find(p=>p.manifest.id==='training').manifest.version,'1.0.1')
  await manage('disable','training')
  assert.equal(probe()[0],'generic')
  await manage('enable','training')
  await install(change({id:'alternate',zone:'553',fflogs:[1085]}))
  await manage('prefer','alternate')
  assert.equal(probe()[2],'alternate')
  await manage('remove','alternate')
  await manage('remove','umad')
  assert.equal(probe()[2],'generic')
  await install(umad)
  assert.equal(probe()[2],'umad')
  await manage('remove','training')
  console.log('PASS ZIP validation, update rollback, ACT, FFLogs, default, disable, remove, restore')
  if(process.argv.includes('--browser')) {
    child=spawn(process.execPath,['app.mjs','ui','--quiet','--source','examples/Training/Network_training.log'],
      {cwd:path.dirname(import.meta.dirname),windowsHide:true})
    child.stderr.pipe(process.stderr)
    const url=String((await once(child.stdout,'data'))[0]).trim()
    await browser.launch({width:1440,height:1000,scaleFactor:1})
    await browser.navigate(url)
    await browser.waitFor("el('settingsDialog')?.open && !el('stGuide').hidden",6000)
    await browser.evaluate("el('stClose').click()")
    await browser.waitFor("!el('settingsDialog').open")
    await browser.evaluate("WhatHappenSettings.open();document.querySelector('[data-tab=plugins]').click()")
    await browser.waitFor("el('stPanePlugins').innerText.includes('妖星乱舞绝境战')",5000)
    await browser.evaluate("Array.from(el('stPanePlugins').querySelectorAll('button')).find(b=>b.textContent==='仅看机制').click()")
    await browser.waitFor("el('stPanePlugins').innerText.includes('解法与判错已关闭')",5000)
    await browser.evaluate(`(()=>{
      const dt=new DataTransfer()
      dt.items.add(new File([JSON.stringify({api:1,target:'umad',rules:{thunder:[2]}})],'patch.json'))
      const picker=el('stPanePlugins').querySelector('input[accept=".json"]')
      picker.files=dt.files
      picker.dispatchEvent(new Event('change'))
    })()`)
    await browser.waitFor("el('stPanePlugins').innerText.includes('补丁覆盖 暴雷')",5000)
    await browser.evaluate(`(()=>{
      window.confirm=()=>true
      const dt=new DataTransfer()
      dt.items.add(new File([Uint8Array.from(atob('${training.toString('base64')}'),c=>c.charCodeAt(0))],'demo.whp'))
      document.querySelector('.wh-drop').dispatchEvent(new DragEvent('drop',{dataTransfer:dt}))
    })()`)
    await browser.waitFor("el('stPanePlugins').innerText.includes('模拟训练场')",5000)
    assert.ok(await browser.evaluate("el('stPanePlugins').innerText.includes('重新启动')"))
    assert.equal(probe()[0],'training')
    const output=execFileSync(process.execPath,['app.mjs','replay','--source',
      'examples/Training/Network_training.log','--full','--out',temp],{windowsHide:true,cwd:path.dirname(import.meta.dirname)})
    const {file}=JSON.parse(output)
    await manage('disable','training')
    assert.equal(probe()[0],'generic')
    await browser.navigate(pathToFileURL(file).href)
    await browser.waitFor("typeof data !== 'undefined' && data?.mod==='training' && data.aoes.length===2",6000)
    await browser.waitFor("el('status').textContent.includes('离线回放')",6000)
    assert.ok(await browser.evaluate("seek(data.start+3000);const circleFrame=cv.toDataURL();seek(data.start+11000);circleFrame!==cv.toDataURL() && data.chapters.length===2"))
    console.log('PASS desktop plugin tab, drop, persistence and standalone training replay')
  }
} finally {
  child?.kill()
  await browser.close()
  fs.rmSync(temp,{recursive:true,force:true})
}
