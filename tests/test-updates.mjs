import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
import {CdpBrowser} from '../cdp-client.mjs'
import {sha} from '../whp.mjs'
import {replace,managed} from '../update-worker.mjs'

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'wh-update-test-'))
process.env.RAIDSCOPE_STATE=process.env.RAIDSCOPE_CONNECTOR_DIR=process.env.RAIDSCOPE_GAME=tmp
const {choices,readCatalog,stageCore,compare,version,updates}=await import('../updates.mjs')
const dir=path.dirname(import.meta.dirname)
const catalog=fs.readFileSync(path.join(dir,'updates.json'))
const items=readCatalog(catalog)
const bad=JSON.parse(catalog)
bad.data.items[0].version='98.0.0'
assert.throws(()=>readCatalog(JSON.stringify(bad)),/签名/)
assert.ok(compare('2.10.0','2.9.9')>0)
const sample=[
  {id:'core',version:'2.3.0',minCore:'2.1.0',channel:'stable'},
  {id:'new',version:'1.0.0',minCore:'2.3.0',channel:'stable'},
  {id:'new',version:'1.1.0',minCore:'2.4.0',channel:'preview'},
  {id:'old',version:'1.0.1',minCore:'2.1.0',channel:'stable'}]
const local=[{manifest:{id:'old',version:'1.0.0'}}]
assert.deepEqual(choices(sample,local,'stable','2.2.0').map(x=>[x.action,x.blocked]),[['upgrade',false],['new',true],['upgrade',false]])
assert.equal(choices(sample,local,'preview')[1].version,'1.1.0')
assert.equal(choices(sample,local,'stable','2.5.0')[0].action,'current')
await assert.rejects(updates(()=>true,()=>{})('install','core','2.3.0'),/战斗/)
for(const file of ['../app.mjs','state/data.js','onebot.local.json','plugins/test.js','cache/test.mjs']) assert.ok(!managed(file))
const root=path.join(tmp,'app')
fs.mkdirSync(root)
fs.writeFileSync(path.join(root,'app.mjs'),'previous')
fs.writeFileSync(path.join(root,'onebot.local.json'),'preserved')
const zip=process.argv.find(v=>v.endsWith('.zip'))
let stage,files
if(zip){
  const bytes=fs.readFileSync(zip)
  const core=items.find(a=>a.id==='core'&&a.version===version)
  assert.throws(()=>stageCore(bytes,{sha256:'invalid'},root),/校验/)
  stage=stageCore(bytes,core,root)
  files=JSON.parse(fs.readFileSync(path.join(stage,'plan.json'))).files
}else{
  stage=path.join(root,'staging')
  fs.mkdirSync(path.join(stage,'next'),{recursive:true})
  files={}
  for(const name of ['app.mjs','updates.mjs']){
    fs.writeFileSync(path.join(stage,'next',name),'new')
    files[name]=sha('new')
  }
}
await assert.rejects(replace(root,stage,files,()=>{throw Error('startup')}),/startup/)
assert.equal(fs.readFileSync(path.join(root,'app.mjs'),'utf8'),'previous')
assert.ok(!fs.existsSync(path.join(root,'updates.mjs')))
await replace(root,stage,files,()=>{})
assert.equal(sha(fs.readFileSync(path.join(root,'app.mjs'))),files['app.mjs'])
assert.equal(fs.readFileSync(path.join(root,'onebot.local.json'),'utf8'),'preserved')
console.log('PASS signature, discovery, channels, version, combat, rollback, preservation')
if(zip && process.argv.includes('--browser')){
  const fixture=path.join(tmp,'fixture.mjs')
  const pkg=items.find(i=>i.id==='umad'&&i.channel==='stable')
  const bytes=fs.readFileSync(path.join(dir,'packages',pkg.file))
  assert.equal(sha(bytes),pkg.sha256)
  fs.writeFileSync(fixture,"import fs from 'node:fs';globalThis.fetch=async url=>new Response(fs.readFileSync(url.endsWith('.whp')?'pkg.bin':'catalog.json'))")
  fs.writeFileSync(path.join(tmp,'pkg.bin'),bytes)
  fs.writeFileSync(path.join(tmp,'catalog.json'),catalog)
  const child=spawn(path.join(root,'runtime/node.exe'),['--import',pathToFileURL(fixture).href,path.join(root,'app.mjs'),'ui','--quiet'],
    {cwd:tmp,windowsHide:true,env:{...process.env,NO_PROXY:'*',WH_CHECK_UPDATES:'1'}})
  child.stderr.pipe(process.stderr)
  const browser=new CdpBrowser()
  try{
    const url=String((await once(child.stdout,'data'))[0]).trim()
    await browser.launch({width:1440,height:1000,scaleFactor:1})
    await browser.navigate(url)
    await browser.waitFor("el('settingsDialog')?.open")
    await browser.evaluate("el('stClose').click();WhatHappenSettings.open({tab:'updates'})")
    await browser.waitFor("el('stPaneUpdates').innerText.includes('安装插件')")
    const clip=await browser.evaluate("el('settingsDialog').getBoundingClientRect().toJSON()")
    if(process.env.WH_SCREEN) fs.writeFileSync(process.env.WH_SCREEN,await browser.captureClip(clip,1))
    await browser.evaluate("window.confirm=()=>true;Array.from(el('stPaneUpdates').querySelectorAll('button')).find(b=>b.textContent==='安装插件').click()")
    await browser.waitFor("el('stPaneUpdates').innerText.includes('重新打开')")
    await browser.evaluate("document.querySelector('[data-tab=plugins]').click()")
    await browser.waitFor("el('stPanePlugins').innerText.includes('妖星乱舞')")
    console.log('PASS portable UI automatic discovery, confirmation, signed UMAD installation')
  }finally{child.kill();await browser.close();if(child.exitCode===null&&child.signalCode===null)await once(child,'exit')}
}
fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5})

