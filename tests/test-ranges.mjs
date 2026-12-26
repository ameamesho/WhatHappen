import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { CdpBrowser } from '../cdp-client.mjs'
import { arrowOwners } from '../plugins/UMAD/mechanics/umad-p1.mjs'
import { collect, analyze } from '../plugins/UMAD/mechanics/dancing.mjs'

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'wh-ranges-'))
process.env.RAIDSCOPE_STATE=process.env.RAIDSCOPE_GAME=process.env.RAIDSCOPE_CONNECTOR_DIR=tmp
const { Source }=await import('../source.mjs')
const { review,recorded }=await import('../core.mjs')
const { clip,html }=await import('../replay.mjs')
const { reportFight,phaseReport }=await import('../adapters/fflogs-fight.mjs')
const expected={
  'C24B':6,'BAD6 BAD7 BAD8 BAD9':16, BAFF:8, BAF8:8, BAE4:8, BAFC:24, BB01:2, BB0D:16,
  BAF0:4, BB03:2, BB06:2,'BB18 BB19 BB1A BB1B':8, BB4F:4,'BB52 BB53 BB54 BB56':20,
  BB3F:8, BB38:4, BB39:4, C396:1, BB37:8, BAAC:8, BAAF:8, BABA:16,
  BB00:1, BAE3:8, BB13:1, 'BB16 BB17':4,
}
const skills=Object.keys(expected).join(' ').split(' ')
const rows = (r,k)=>r.aoes.filter(v=>k.split(' ').includes(v.skill) && v.style!=='abyss')

function synthetic(){
  const party=['1001','1002'].map((id,i)=>({id,job:'战',role:'T'+i,track:[],buffs:[]}))
  const p={start:0,end:30000,party,phases:[[0,1]],deaths:[],hits:[],casts:[],towers:[]}
  const hit=(key,n,t,x,y,who='1001')=>collect(p,'22',{2:'4001',4:key,44:n,6:who,30:x,31:y,40:100,41:100},t)
  hit('C24B',1,200,104,100)
  hit('C24B',1,200,105,100,'1002')
  collect(p,'264',{2:'4001',3:'C24B',4:1,10:'1002'},200)
  // Simultaneous placements can cross. Reject collateral hits and ambiguous owners.
  hit('BABA',6,300,98,100)
  hit('BABA',6,300,100,100,'1002')
  collect(p,'264',{2:'4001',3:'BABA',4:6,10:'1001'},300)
  hit('BABA',7,300,100,100,'1002')
  collect(p,'26',{2:'130D',4:1,7:'1001'},-700)
  collect(p,'26',{2:'130C',4:1,7:'1002'},-700)
  const tile={x:100,y:100,h:0,start:720}
  const owners=(...arrows)=>arrowOwners({...p.encounter,arrows})
  assert.equal(owners(tile).get(tile),'1001')
  assert.equal(owners(tile,{...tile}).size,0)
  assert.equal(owners({...tile,start:3800}).size,0)
  assert.equal(arrowOwners({...p.encounter,arrowDirections:[],arrows:[{...tile,x:99}]}).size,0)
  for (const state of ['2304','2048'])
    collect(p,'261',['261','','Add','4003','BNpcID','1EC023','PosX','100','PosY','100','Heading','0','ModelStatus',state],720)
  assert.equal(p.encounter.arrows.length,1)
  assert.equal(arrowOwners(p.encounter).get(p.encounter.arrows[0]),'1001')
  p.phases.push([1000,2])
  hit('C3F7',2,1000,100,100)
  p.phases.push([1300,3])
  collect(p,'263',{2:'4001',3:'BB0D',4:95,5:94},1500)
  hit('BB0D',3,4500,0,0,'E0000000')
  hit('BAFC',4,6000,102,102)
  hit('BAFC',4,6000,106,106,'1002')
  collect(p,'264',{2:'4001',3:'BAFC',4:4,9:Math.PI/4},6000)
  hit('BB06',5,7000,0,0,'E0000000')
  collect(p,'271',{2:'4001',6:99,7:101},6910)
  collect(p,'263',{2:'4002',3:'BB0D',4:97,5:96},8000)
  const r=analyze(p,party,null)
  assert.equal(rows(r,'C24B').length,1)
  assert.equal(rows(r,'C24B')[0].x,105)
  assert.equal(rows(r,'C3F7').length,0)
  assert.deepEqual(rows(r,'BB0D').map(a=>[a.start,a.hit,a.x,a.y]),[[1500,4500,95,94]])
  assert.deepEqual(rows(r,'BAFC').map(a=>[a.w,a.len,a.angle]),[[6,125,Math.PI/4]])
  assert.equal(rows(r,'BB06')[0].y,101)
  assert.deepEqual(analyze(p,party,null).aoes,r.aoes)
}

function check(r,complete){
  const c=clip(r,true)
  assert.equal(c.mod,'umad')
  assert.ok(!c.aoes.some(a=>a.kind==='raidwide'))
  const arrows=c.aoes.filter(a=>a.kind==='arrow')
  for (const a of arrows) {
    assert.ok(!('owner' in a || 'id' in a))
    if(a.ownerJob) assert.ok(c.party.some(p=>p.job===a.ownerJob) && a.ownerJob.length===1)
  }
  assert.equal(rows(c,'C3F7').length,0)
  for(const a of c.aoes.filter(v=>skills.includes(v.skill))){
    assert.ok(Number.isFinite(a.x+a.y+a.start+a.hit+a.end) && a.start<=a.hit && a.hit<a.end,a.skill)
    if(['rect','cone'].includes(a.kind)) assert.ok(Number.isFinite(a.angle))
    assert.ok(!['id','src','targets','main','actor'].some(k=>k in a))
  }
  if (!complete) return
  assert.deepEqual(arrows.map(a=>a.ownerJob).sort(),c.party.flatMap(a=>[a.job,a.job]).sort())
  for(const [key,n] of Object.entries(expected))assert.equal(rows(c,key).length,n,key+' #'+r.no)
  assert.equal(c.aoes.filter(v=>v.style==='abyss').length,8)
  assert.deepEqual(rows(c,'BAE3').map(a=>a.step),[1,2,3,4,5,6,7,8])
  for(const skill of ['BAE3','BAE4']){
    const origins=rows(c,skill).map(a=>[Math.round(a.x),Math.round(a.y)].join(','))
    assert.equal(new Set(origins).size,8,skill+' origins')
  }
  for(const a of rows(c,'BB0D BB00 BAF0 BB37 BB38 BB01 C396'))assert.ok(a.start<a.hit,a.skill)
  assert.equal(rows(c,'C396')[0].w,2)
  assert.ok(rows(c,'BAFC BAE4').every(a=>a.w===6 && a.start===a.hit))
  for (const a of rows(c,'BB18 BB19 BB1A BB1B'))assert.equal(a.r,8)
  for (const a of rows(c,'BB06'))assert.ok(Math.hypot(a.x-100,a.y-100)<6,'old tower position')
}

async function frames(r){
  const b=new CdpBrowser()
  try{
    const file=path.join(tmp,'ranges.html')
    fs.writeFileSync(file,html(r,true))
    await b.launch()
    await b.navigate(pathToFileURL(file).href)
    await b.waitFor("typeof data!=='undefined' && data && el('status').textContent.includes('–')",15000)
    const result=await b.evaluate(`(()=>{
      const all=data.aoes, errors=[]
      const frame=(t,shapes)=>{data.aoes=shapes;draw(t);return cv.toDataURL()}
      for(const key of ${JSON.stringify(Object.keys(expected))}){
        const a=all.find(v=>key.split(' ').includes(v.skill)&&v.style!=='abyss')
        if(!a) {errors.push(key);continue}
        const without=all.filter(v=>v.skill!==a.skill)
        for(const t of [a.start-1,a.hit+30,a.end+1]){
          const active=all.some(v=>v.skill===a.skill && v.start<=t && t<v.end)
          if((frame(t,all)!==frame(t,without))!==active)errors.push([key,t-a.hit])
        }
      }
      if(el('umad-raidwide'))errors.push('raidwide button')
      data.aoes=all
      const calls=[]
      const fill=g.fillText.bind(g)
      g.fillText=(str,x,y,...args)=>{calls.push({str,x,y});fill(str,x,y,...args)}
      const arrows=all.filter(a=>a.kind==='arrow')
      draw(Math.max(...arrows.map(a=>a.start))+1000)
      const left=calls.filter(a=>a.x>32&&a.x<720)
      for(const a of arrows) {
        const x=377+(a.x-100)*15.4,y=423+(a.y-100)*15.4
        if(!left.some(v=>v.str===a.ownerJob&&Math.abs(Math.hypot(v.x-x,v.y-y)-40)<3))
          errors.push(['arrow',a.ownerJob])
      }
      const timers=data.badges.filter(v=>v.timer)
      if(!timers.length)errors.push('missing P4')
      for(const t of new Set(timers.map(v=>v.start+100))) {
        calls.length=0
        draw(t)
        const right=calls.filter(v=>v.x>=860&&v.x<1196)
        for(const b of timers.filter(v=>v.start<=t&&t<v.end)){
          const i=right.findIndex(v=>v.str==='【'+b.label+'】')
          if(i<0||!/^\\d+s$/.test(right[i+1]?.str))errors.push(['timer',b.label])
          else right.splice(i,2)
        }
      }
      return errors
    })()`,{timeoutMs:60000})
    assert.deepEqual(result,[])
    console.log('PASS offline frames, arrow jobs and party timers')
  }finally{await b.close()}
}

try{
  synthetic()
  let arrows=0,labeled=0,pulls=0,clears=0,packets=0,drawn=0,files=0
  const browser=process.argv.includes('--browser')
  const rendered=new Set()
  for(const file of process.argv.slice(2).filter(s=>s!=='--browser')){
    const ff=file.endsWith('.json')
    let fights=[]
    if(ff){
      const d=JSON.parse(fs.readFileSync(file))
      const phase=Number(file.match(/-p([34])\.json$/)?.[1])
      if(phase){check(phaseReport(d,phase),false);continue}
      fights=[reportFight(d)]
    }else{
      const src=new Source(file)
      src.read()
      fights=src.engine.history.filter(p=>p.mod==='umad')
    }
    files++
    for(const p of fights){
      const r=review(p,true,'test')
      const clear=p.outcome==='完成'
      check(r,clear)
      for(const a of r.aoes)if(a.kind==='arrow'){arrows++;if(a.ownerJob)labeled++}
      pulls++
      if(clear)clears++
      if(!ff && p.phases.length>=2){
        const ids=new Set(recorded(p).filter(v=>/^2[12]\|[^|]+\|4[^|]+\|[^|]*\|BAE0\|/.test(v)).map(v=>v.split('|')[44]))
        const circles=rows(r,'BAE0')
        packets+=ids.size
        drawn+=circles.length
        assert.equal(circles.length,ids.size,'BAE0 #'+p.no)
        if(ids.size===21)assert.equal(new Set(circles.map(a=>a.x+','+a.y)).size,21)
      }
      if(clear && browser && !rendered.has(ff)){await frames(r);rendered.add(ff)}
    }
    console.log('checked',files,'pulls',pulls,'clears',clears,'BAE0',drawn,'/',packets)
  }
  console.log('PASS UMAD ranges, arrow jobs',labeled,'/',arrows)
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
