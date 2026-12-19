import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { collectImpact, p3Impacts } from '../plugins/UMAD/mechanics/p3-impacts.mjs'
import { Source } from '../source.mjs'
import { review } from '../core.mjs'
import { phaseReport, reportFight } from '../adapters/fflogs-fight.mjs'
import { clip, html } from '../replay.mjs'
import { CdpBrowser } from '../cdp-client.mjs'

const m = {}
const party = [{id:'a',track:[[100,98,102]]},{id:'b',track:[[100,103,109]]}]
const out = []
const add = (k,x) => collectImpact(m,k,x,100)
add('20',{4:'BB12'})
add('21',{4:'BB09',40:100,41:100})
add('21',{2:'npc',4:'BAF4',6:'E0000000',44:'1',40:90.1,41:109.9})
add('264',{2:'npc',3:'BAF4',4:'1',10:'a'})
for (const [id,x] of [['a',98],['b',103]])
  add('22',{2:'npc',4:'BB0C',6:id,30:x,31:104,44:'2',40:90.1,41:109.9})
add('264',{2:'npc',3:'BB0C',4:'2',10:'b'})
add('21',{2:'boss',4:'BB12',44:'3',40:109,41:91})
p3Impacts({party,encounter:{p3:m}},out)
assert.deepEqual(out.map(a=>[a.skill,a.x,a.y,a.r,a.rIn]),[
  ['BAF4',98,102,10,5],['BB0C',103,104,5,undefined],['BB12',109,91,11,undefined]
])
assert.ok(out.every(a=>a.start===a.hit && a.end>a.hit))
console.log('PASS empty donut, primary target, multi-target deduplication and no forecast')

const expected = {BAF3:2,BAF4:2,BAF5:2,BAF6:2,BB12:1,BB0C:10}
function check(r) {
  const rows = clip(r,true).aoes.filter(a=>Object.hasOwn(expected,a.skill))
  for (const [skill,count] of Object.entries(expected))
    assert.equal(rows.filter(a=>a.skill===skill).length,count,skill)
  for (const a of rows) {
    const ring=['BAF4','BAF6'].includes(a.skill)
    assert.equal(a.start,a.hit)
    assert.equal(a.end-a.hit,520)
    assert.equal(a.kind,ring?'donut':'circle')
    assert.equal(a.r,ring?10:a.skill==='BB12'?11:5)
    if(ring) assert.equal(a.rIn,5)
    assert.ok(Math.hypot(a.x-100,a.y-100)<=23)
    assert.ok(!('id' in a || 'targets' in a))
  }
  const hits=rows.filter(a=>a.skill==='BB0C').map(a=>a.hit)
  assert.deepEqual(hits,r.events.filter(e=>/^暴雷 .*段$/.test(e.title)).map(e=>e.t))
}

async function frames(r) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wh-p3-'))
  const file=path.join(dir,'replay.html')
  const browser=new CdpBrowser()
  try {
    fs.writeFileSync(file,html(r,true))
    await browser.launch()
    await browser.navigate(pathToFileURL(file).href)
    await browser.waitFor("typeof data!=='undefined' && data && el('status').textContent.includes('–')",15000)
    const result=await browser.evaluate(`(()=>{
      const all=data.aoes, changes=[]
      for (const skill of ['BAF3','BAF4','BAF5','BAF6','BB12','BB0C']) {
        const a=all.find(v=>v.skill===skill)
        for(const t of [a.hit-1,a.hit+50,a.end+1]){
          data.aoes=all
          draw(t)
          const before=cv.toDataURL()
          data.aoes=all.filter(v=>v.skill!==skill)
          draw(t)
          changes.push(before!==cv.toDataURL())
        }
      }
      data.aoes=all
      return changes
    })()`)
    assert.deepEqual(result,Array(6).fill([false,true,false]).flat())
    console.log('PASS offline canvas before / during / after all six effects')
  } finally {
    await browser.close()
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
for(const file of process.argv.slice(2).filter(s=>s!=='--browser')) {
  const pulls=[]
  if(file.endsWith('.log')){
    const s=new Source(file)
    s.read()
    for(const p of s.engine.history.filter(v=>v.phases.at(-1)[1]>=4 && v.mod==='umad'))
      pulls.push(review(p,true))
  } else {
    const d=JSON.parse(fs.readFileSync(file,'utf8'))
    pulls.push(d.start===d.fight.startTime?review(reportFight(d),true):phaseReport(d,3))
  }
  assert.ok(pulls.length)
  for(const r of pulls) check(r)
  console.log('PASS',pulls.length,'complete P3 sequences, 19 effects each')
  if(process.argv.includes('--browser')) await frames(pulls.at(-1))
}
