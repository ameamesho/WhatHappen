import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { Engine, review } from '../core.mjs'
import { forReport, modules } from '../plugins.mjs'
import { reportFight } from '../adapters/fflogs-fight.mjs'
import { html, clip } from '../replay.mjs'
import { assets } from '../resources.mjs'
import { CdpBrowser } from '../cdp-client.mjs'

const base = process.env.WH_BASE_ONLY === '1'
const expected = base ? 'generic' : 'umad'
const engine = new Engine()
engine.reset({id: '553', name: '妖星乱舞绝境战'})
assert.equal(engine.mod.id, expected)
assert.equal(forReport(1085).id, expected)
assert.equal(forReport(9999).id, 'generic')
assert.equal(modules.at(-1).id, 'generic')
engine.ids = ['10000001']
engine.begin(1000)
engine.line('260|2026-01-01T00:00:03.000+09:00|0|1|0|0|hash')
assert.equal(Boolean(engine.active), !base)
const players = ['Paladin','Warrior','Scholar','Sage','Ninja','Monk','Bard','Summoner']
const rows = players.map((subType,i) => ({id:i+1, type:'Player', subType}))
const phases = [1,2,3,4,5].map((id,i) => ({id, startTime:i*20000+1000}))
const pos = {x:10000,y:9800,facing:42,hitPoints:90,maxHitPoints:100}
const d = {
  code:'ExampleReport001', start:1000, end:101000,
  fight:{id:2,startTime:1000,encounterID:1085,phaseTransitions:phases,friendlyPlayers:rows.map(a=>a.id)},
  actors:[...rows,{id:20,gameID:19504,type:'NPC'}],
  events:[
    ...rows.map(a=>({timestamp:1100,type:'cast',sourceID:a.id,sourceResources:pos})),
    {timestamp:1200,type:'applybuff',sourceID:1,targetID:1,abilityGameID:1000091,duration:3000},
    {timestamp:1400,type:'removebuff',sourceID:1,targetID:1,abilityGameID:1000091},
    ...phases.map(({startTime})=>({timestamp:startTime+2000,type:'calculateddamage',
      sourceID:20,targetID:1,targetResources:pos,abilityGameID:123})),
    {timestamp:98000,type:'death',targetID:1}
  ]
}
const generic = reportFight({...d,fight:{...d.fight,encounterID:9999}})
assert.equal(generic.mod,'generic')
assert.equal(generic.party[0].buffs[0][1],1400)
assert.equal(generic.deaths.length,1)
const p = reportFight(d)
assert.equal(p.mod,expected)
const r = review(p,true)
assert.equal(r.mod,expected)
assert.equal(r.phases.length,5)
assert.equal(r.waymarks.groups.length,base?0:1)
assert.equal(r.center?.[0],base?undefined:100)
r.at=95000
if (!base) {
  r.badges = [{role:'MT',label:'1',start:41000,end:60000,route:'北'},
    {role:'MT',label:'无',p2:true,round:2,start:21000,end:40000}]
  r.anchors = [{start:41000,end:60000,heading:0}]
  r.aoes = [{kind:'stars',start:81000,hit:96000,end:97000,points:[{x:105,y:105,label:'火',count:2}],inactive:[]}]
  assert.ok(assets(clip(r,true)).signIcons.mj1.startsWith('data:image/webp'))
  assert.equal(assets(clip(r)).signIcons.mj1,undefined)
}
const files = [false,true].map(full => html(r,full))
for (const doc of files) {
  assert.equal(doc.includes("registerView('umad'"), !base)
  assert.ok(!doc.includes('<script src='))
}
if (process.argv.includes('--browser')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'wh-offline-'))
  const browser = new CdpBrowser()
  try {
    await browser.launch()
    for (const [i,doc] of files.entries()) {
      const file = path.join(dir,i+'.html')
      fs.writeFileSync(file,doc)
      await browser.navigate(pathToFileURL(file).href)
      await browser.waitFor("typeof data !== 'undefined' && data && el('status').textContent.includes('FFLogs')",10000)
      assert.equal(await browser.evaluate('data.mod'),expected)
      assert.ok(await browser.evaluate(`(()=>{
        for (const t of [95000,45000,25000,5000,97000]) if (t >= data.from) seek(t)
        return cv.toDataURL().length>10000 && now===97000
      })()`))
    }
  } finally {
    await browser.close()
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
console.log('PASS',expected,'ACT / FFLogs / standalone',process.argv.includes('--browser')?'browser':'HTML')
if (!base) {
  const child = spawnSync(process.execPath,process.argv.slice(1),{
    env:{...process.env,WH_BASE_ONLY:'1'},stdio:'inherit',windowsHide:true
  })
  assert.equal(child.status,0)
}
