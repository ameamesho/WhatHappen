import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
import {collect} from '../plugins/UMAD/mechanics/dancing.mjs'

const p={phases:[[0,3]],party:[],hits:[],casts:[]}
const send=(type,fields,t)=>collect(p,type,fields,t)
const spawn=(id,y,t)=>send('03',{2:id,3:'黑洞',10:'19512',17:'100',18:String(y)},t)
spawn('4001',117,0)
spawn('4002',83,0)
send('261',['261','','Remove','4001'],9208)
send('04',{2:'4001'},9300)
assert.equal(p.encounter.holes[0].end,9208)
assert.equal(p.encounter.holes[1].end,undefined)
send('04',{2:'4002'},16000)
assert.equal(p.encounter.holes[1].end,16000)

let view
const strokes=[]
const g={save(){},restore(){},beginPath(){},moveTo(x,y){this.y=y},lineTo(){},translate(){},arc(){},
  stroke(){if (this.lineWidth===2.6) strokes.push([this.y,this.strokeStyle])}}
vm.runInNewContext(fs.readFileSync(new URL('../plugins/UMAD/view.js',import.meta.url),'utf8'),{
  registerView:(_,v)=>view=v,g,box(){},text(){},last:(rows,t)=>rows.findLast(([s])=>s<=t)
})
const south={x:100,y:117,round:4,start:0,end:23000,links:[[2000,'D2']],impacts:[[7000,'D2']]}
const north={x:100,y:83,round:4,start:0,end:16000,links:[[7000,'H2'],[9250,'D2']],impacts:[[14000,'D2']]}
const events=[south,north].map(h=>({t:h.impacts[0][0],lines:[{x:h.x,y:h.y,actualRole:'D2',extra:[]}]}))
const draw=(t,holes=[south,north])=>{
  strokes.length=0
  return view.overlay({p:{holes,events,party:[{role:'D2'},{role:'H2'}]},t,T:{},X:x=>x,Y:y=>y,
    points:[[t,99,99],[t,105,101]]})
}
draw(6900)
assert.deepEqual(strokes,[[117,'#d8b4fe']])
draw(7100)
assert.deepEqual(strokes,[[117,'#fde047'],[83,'#d8b4fe']])
draw(8500)
assert.deepEqual(strokes,[[83,'#d8b4fe']])
draw(14000)
assert.deepEqual(strokes,[[83,'#fde047']])
draw(6900)
assert.deepEqual(strokes,[[117,'#d8b4fe']])
for (const round of [2,3]) {
  draw(9500,[{...south,round,impacts:[[7000,'D2'],[12000,'D2']]}])
  assert.deepEqual(strokes,[[117,'#d8b4fe']])
}
assert.equal(draw(9208,[{...south,end:9208}]).holes.length,0)
console.log('PASS 261 / 04 removal, missing despawn, impact, rewind, repeated tethers')
