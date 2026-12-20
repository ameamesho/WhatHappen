import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { CdpBrowser } from '../cdp-client.mjs'
import { collect, analyze } from '../plugins/UMAD/mechanics/dancing.mjs'

const dir = fs.mkdtempSync(path.join(os.tmpdir(),'wh-kefka-'))
process.env.RAIDSCOPE_STATE = process.env.RAIDSCOPE_GAME = process.env.RAIDSCOPE_CONNECTOR_DIR = dir
const { Source } = await import('../source.mjs')
const { review } = await import('../core.mjs')
const { clip, html } = await import('../replay.mjs')
const { phaseReport, reportFight } = await import('../adapters/fflogs-fight.mjs')
const party = ['1001','1002'].map((id,i)=>({id,role:'D'+i,job:'忍',track:[],buffs:[]}))
const p = {start:0,end:20000,party,phases:[[0,1]],deaths:[],casts:[],hits:[],towers:[]}
const send = (k,x,t) => collect(p,k,x,t)
const run = () => analyze(p,party,null)
for (const [i,id] of ['1001','1002'].entries())
  send('22',{2:'4001',4:'BAA8',6:id,30:90+i*6,31:100},1000)
assert.equal(run().towers.length,0)
send('264',{2:'4001',3:'BAA8',10:'1002'},1000)
assert.equal(run().towers[0].x,96)
send('263',{2:'4002',3:'BAAA',4:96.1,5:100},1600)
send('21',{2:'4002',4:'BAAA',40:96.1,41:100,46:'0'},4610)
assert.deepEqual(run().towers,[{skill:'BAAA',start:1000,end:4610,x:96.1,y:100,radius:4,required:1,count:0}])
assert.deepEqual(p.towers,[])
p.phases.push([5000,3])
send('20',{2:'4003',4:'BAE9'},6000)
send('21',{2:'4003',4:'BAE9',44:1},7490)
send('21',{2:'4003',4:'BAE8',44:2,40:110,41:90},6220)
for(const id of ['1001','1002']) send('22',{2:'4003',4:'BAEB',6:id,44:3,30:110,31:100},7580)
send('264',{2:'4003',3:'BAEB',4:3,9:0},7580)
send('263',{2:'4004',3:'BAEE',7:Math.PI/4},9000)
send('21',{2:'4004',4:'BAEE',43:0,44:4},13960)
const effects = run().aoes.filter(a=>a.start>=5000)
assert.deepEqual(effects.map(a=>[a.skill,a.start,a.hit]),[
  ['BAE8',6220,6220],['BAE9',6490,7490],['BAEB',7580,7580],['BAEE',13160,13960]])
assert.equal(effects[2].angle,Math.PI/2)
assert.equal(effects[3].angle,Math.PI/4)
p.hits.push([7580,'BAEB','','4003',0,3],[15000,'BAEA','','4004',1,4])
for (const r of [run(),analyze(p,party)]) {
  assert.ok(r.events.some(e=>e.title.includes('三扇形点名 1T、1H、1D')))
  assert.ok(r.events.some(e=>e.title.includes('单扇形点名 1H')))
}
send('21',{2:'4005',4:'BAEE',43:0,44:5},19500)
assert.equal(run().aoes.at(-1).start,18700)

function check(r) {
  const c = clip(r,true)
  if (c.phases[0][1] === 1) {
    const towers = c.towers.filter(b=>b.skill==='BAAA')
    assert.equal(towers.length,4)
    const start = r.hits.find(h=>h[1]==='BAA8')[0]
    for (const b of towers) {
      assert.ok(Math.abs(b.start-start)<100 && b.required===1 && b.radius===4)
      assert.ok(Math.abs(b.end-b.start-3600)<200 && !('actor' in b))
    }
  }
  const rows = skill => c.aoes.filter(a=>a.skill===skill)
  assert.equal(rows('BAE8').length,9)
  assert.equal(rows('BAE9').length,3)
  assert.equal(rows('BAEE').length,2)
  for (const a of rows('BAE8')) assert.ok(a.r===13 && a.start===a.hit)
  for (const a of rows('BAE9')) {
    assert.ok(a.r===6 && a.x===100 && a.y===100 && a.hit-a.start===1000)
    const cones = [...rows('BAEA'),...rows('BAEB')].filter(v=>v.hit>=a.hit && v.hit-a.hit<300)
    assert.equal(cones.length,cones[0]?.skill==='BAEA'?1:3)
    for (const v of cones) assert.ok(v.start===v.hit && v.spread===Math.PI/3 && Number.isFinite(v.angle))
  }
  for (const a of rows('BAEE')) assert.ok(a.centered && a.w===16 && a.hit-a.start===800)
}

async function frames(r) {
  const browser = new CdpBrowser()
  try {
    const file = path.join(dir,'replay.html')
    fs.writeFileSync(file,html(r,true))
    await browser.launch()
    await browser.navigate(pathToFileURL(file).href)
    await browser.waitFor("typeof data!=='undefined' && data && el('status').textContent.includes('–')",15000)
    const errors = await browser.evaluate(`(()=>{
      const errors=[]
      for (const key of ['towers','aoes']) {
        const all=data[key]
        for (const a of all.filter(v=>/^(BAAA|BAE[89ABE])$/.test(v.skill))) {
          const end = a.end + (key==='towers'?800:0)
          for (const t of [a.start-1,a.start+1,end+1]) {
            data[key]=all
            draw(t)
            const frame=cv.toDataURL()
            data[key]=all.filter(b=>b!==a)
            draw(t)
            if ((frame!==cv.toDataURL()) !== (t===a.start+1)) errors.push([a.skill,t-a.start])
          }
        }
        data[key]=all
      }
      return errors
    })()`)
    assert.deepEqual(errors,[])
  } finally { await browser.close() }
}
try {
  for (const file of process.argv.slice(2).filter(v=>v!=='--browser')) {
    let r
    if (file.endsWith('.log')) {
      const source = new Source(file)
      source.read()
      r = review(source.engine.history.findLast(v=>v.mod==='umad' && v.phases.length===5),true)
    } else {
      const d = JSON.parse(fs.readFileSync(file))
      r = file.endsWith('-p3.json') ? phaseReport(d,3) : review(reportFight(d),true)
    }
    check(r)
    if (process.argv.includes('--browser')) await frames(r)
  }
  console.log('PASS P1 wave towers, P3 slap, cones and line',process.argv.includes('--browser')?'and offline frames':'')
} finally { fs.rmSync(dir,{recursive:true,force:true}) }
