// Supplemental geometry. Keep raw targets and sources here, never in exported layers.
import { rotation } from './umad-p3.mjs'

const radii = {
  C24B:5, BAAC:5, BAAF:5, BABA:2,
  BAD6:5, BAD7:5, BAD8:5, BAD9:5,
  BAF8:6, BB0D:6, BAF0:5, BB03:6, BB06:6,
  BB18:8, BB19:8, BB1A:8, BB1B:8,
  BB4F:6, BB52:5, BB53:5, BB54:5, BB56:6, BB3F:5, BB37:8, BB38:8, BB39:6,
}
const shapes = new Set('BAFF BAE3 BAE4 BAFC BB01 BB00 BB13 BB16 BB17 C396'.split(' '))
const placement = new Set('BB0D BAF0 BB01 BB00 BB13 C396 BB37 BB38'.split(' '))
const stack = new Set('BAAC BB03 BB19 BB1A BB4F BB53 BB56 BB39'.split(' '))
const valid = pos => pos && Math.hypot(pos.x-100,pos.y-100) <= 23
const point = (x,y,h) => ({x:parseFloat(x),y:parseFloat(y),h:parseFloat(h)})
const known = skill => Object.hasOwn(radii, skill) || shapes.has(skill)
const state = a => a.rangeData ??= {shots:new Map(),casts:[],moves:new Map()}
function packet(m,skill,src,seq,t) {
  const key = [skill,src,seq || t].join(':')
  if (!m.shots.has(key)) m.shots.set(key,{skill,src,targets:new Map()})
  return m.shots.get(key)
}

export function collectRange(a,phase,k,x,t) {
  if (phase === 3 && (k === '271' || (k === '261' && x[2] === 'Change'))) {
    const id = x[k==='271'?2:3]
    if (!id?.startsWith('4')) return
    const i = k==='271'?6:x.indexOf('PosX')+1, j = k==='271'?7:x.indexOf('PosY')+1
    if (!i || !j) return
    const pos = point(x[i],x[j])
    if (!valid(pos)) return
    const moves = state(a).moves
    if (!moves.has(id)) moves.set(id,[])
    moves.get(id).push({...pos,t})
    return
  }
  if (!['20','21','22','263','264'].includes(k) || !x[2]?.startsWith('4')) return
  const skill = x[k==='263'||k==='264'?3:4]
  if (!known(skill)) return
  const m = state(a), src = x[2]
  if (k==='263' || k==='20') {
    if (placement.has(skill)) m.casts.push({skill,src,t,exact:k==='263',
      pos:k==='263'?point(x[4],x[5],x[7]):point(x[9],x[10],x[12])})
    return
  }
  const meta = k==='264'
  const shot = packet(m,skill,src,x[meta?4:44],t)
  if (meta) {
    shot.h = parseFloat(x[9])
    if (x[10]?.startsWith('1')) shot.main = x[10]
    if (skill==='BB00') shot.landing = point(x[6],x[7])
    return
  }
  shot.t ??= t
  shot.source ??= point(x[40],x[41],x[43])
  if (x[6]?.startsWith('1')) shot.targets.set(x[6],point(x[30],x[31]))
}

// FFLogs cast may have no target even for a stack. Keep its recipients on the
// same packet. Do not interpret delayed damage as another resolution.
export function ffRange(a,e,skill,target,heading,completion) {
  if (!known(skill) || !['begincast','cast','calculateddamage'].includes(e.type)) return
  const m = state(a), src = v => v.sourceID+':'+(v.sourceInstance??0)
  const pos = r => point(r?.x/100,r?.y/100,Number.isFinite(r?.facing)?heading(r.facing):NaN)
  const t = e.timestamp
  if (e.type==='begincast') {
    if (placement.has(skill)) m.casts.push({skill,src:src(completion??e),t})
    return
  }
  if (e.type==='calculateddamage' && (!target || e.packetID==null)) return
  const b = packet(m,skill,src(e),e.packetID,t)
  if (e.type==='cast') {
    b.t=t
    b.source=pos(e.sourceResources)
    if (target) b.main=target.id
  } else b.damageTime ??= t
  if (target && valid(pos(e.targetResources))) b.targets.set(target.id,pos(e.targetResources))
}

function position(player,t,limit=1200) {
  const track = player?.track
  if (!track?.length) return
  let lo=0, hi=track.length
  while(lo<hi) {
    const mid=(lo+hi)>>1
    if (track[mid][0]<t) lo=mid+1
    else hi=mid
  }
  const v=[track[lo-1],track[lo]].filter(Boolean).sort((a,b)=>Math.abs(a[0]-t)-Math.abs(b[0]-t))[0]
  if (Math.abs(v[0]-t)<=limit) return point(v[1],v[2])
}
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
function moveAt(m,b) {
  return m.moves.get(b.src)?.filter(v=>v.t<=b.t && b.t-v.t<=800)
    .sort((a,b)=>b.t-a.t)[0]
}
function matchingCast(m,b) {
  const list = m.casts.filter(c=>c.skill===b.skill && c.t<=b.t && b.t-c.t<7000)
  const same = list.filter(c=>c.src===b.src)
  return same.findLast(c=>c.exact) ?? same.at(-1) ?? list.at(-1)
}
const rim = n => ({x:100+20*Math.sin(n*Math.PI/4),y:100-20*Math.cos(n*Math.PI/4)})
const canvas = h => Math.PI/2-h
const aim = (from,to) => Math.atan2(to.y-from.y,to.x-from.x)
const within = (t,start,ms) => Math.abs(t-start)<ms

// Assign each observed player once per wave. Keep simultaneous overlapping
// circles separate and never manufacture packets from the expected party size.
function assignPositions(p,rows,when) {
  const players = p.party.map(a=>({id:a.id,pos:position(a,when,1500)})).filter(a=>valid(a.pos))
  const used=new Set()
  for(const b of rows) if(b.main) used.add(b.main)
  for(const b of rows) {
    if (b.main) continue
    const one=players.find(a=>!used.has(a.id) && (!b.targets.size || b.targets.has(a.id)))
    if (one) {
      used.add(one.id)
      b.inferred = b.targets.get(one.id) ?? one.pos
    }
  }
}

function playerCenter(p,b) {
  if (b.main) return b.targets.get(b.main) ?? position(p.party.find(a=>a.id===b.main),b.t)
  if (b.inferred) return b.inferred
  const status = {BB19:'15A8',BB1A:'15A9',BB18:'15A8',BB1B:'15A9'}[b.skill]
  if (status) {
    const holder = p.encounter.states?.find(v=>v.key===status && b.targets.has(v.id) &&
      within(v.t+v.sec*1000,b.t,950))
    if (holder) return b.targets.get(holder.id)
  }
  const pts = [...b.targets.values()].filter(valid)
  if (!pts.length) return
  // Use a recorded position within range of the group, never the boss center.
  return pts.find(v=>pts.every(q=>dist(v,q)<=radii[b.skill]+0.3)) ?? pts[0]
}

function pointFor(p,m,b,shape) {
  const {skill,source,cast,t} = b
  const ff = p.origin==='fflogs'
  const exact = cast?.exact && valid(cast.pos) ? cast.pos : undefined
  if (skill==='BB00') {
    if (valid(b.landing)) return b.landing
    if (exact) return exact
    if (!cast || !valid(source)) return
    const players = p.party.map(a=>position(a,cast.t)).filter(valid)
    shape.estimated = true
    return players.sort((u,v)=>dist(v,source)-dist(u,source))[0]
  }
  if (skill==='BB0D') {
    if (exact) return exact
    shape.estimated = true
    return b.inferred
  }
  if (placement.has(skill)) return exact ?? source
  if (skill==='BB06') {
    const pos=moveAt(m,b)
    if (pos) return pos
    shape.estimated = true
    return b.inferred ?? source
  }
  if (skill==='BAAF') return source
  if (skill==='BB16' || skill==='BB17') {
    if (b.inferred) shape.estimated = true
    return moveAt(m,b) ?? b.inferred ?? source
  }
  if (skill==='BAAC' && ff && b.pool) {
    shape.estimated = true
    return b.pool
  }
  if (!b.main) shape.estimated = true
  return playerCenter(p,b)
}

function prepareFF(p,groups) {
  for (const wave of groups) {
    const b = wave[0]
    if (b.skill==='BB0D' && b.cast) assignPositions(p,wave,b.cast.t)
    if (b.skill==='BAF8') assignPositions(p,wave,b.t)
    if (b.skill==='BB16' || b.skill==='BB17') {
      // On FFLogs the helper sometimes still reports the previous mechanic.
      // Only recover its location when the number of expired gazes agrees.
      const ends=p.encounter.cross?.eyeEnds?.filter(v=>within(v.t,b.t,350)) ?? []
      const pts=ends.map(v=>position(p.party.find(a=>a.id===v.id),b.t)).filter(valid)
      if (pts.length===wave.length) {
        const unmatched=[]
        for (const shot of wave) {
          const i=pts.findIndex(v=>valid(shot.source) && dist(v,shot.source)<0.5)
          if (i<0) unmatched.push(shot)
          else pts.splice(i,1)
        }
        for (const shot of unmatched) shot.inferred=pts.shift()
      }
    }
    if (b.skill==='BB06') {
      // The two eruptions revisit Knock Down. Reused helpers can still be at
      // the preceding tower. Pair plausible positions with distinct stacks.
      const stacks=groups.flat().filter(v=>v.skill==='BB03' && v.t<b.t && b.t-v.t<13000)
      for (const shot of wave) {
        if (!valid(shot.source)) continue
        const i=stacks.findIndex(v=>[...v.targets.values()].some(q=>dist(q,shot.source)<1))
        if (i>=0) {
          shot.inferred=shot.source
          stacks.splice(i,1)
        }
      }
      for (const shot of wave) if (!shot.inferred && stacks.length) shot.inferred=playerCenter(p,stacks.shift())
    }
    if (b.skill==='BAAC') {
      const pools=(p.encounter.pools??[]).filter(v=>within(v.start,b.t,450))
      for (const shot of wave) {
        const i=pools.findIndex(v=>[...shot.targets.values()].some(q=>dist(v,q)<1))
        if (i>=0) shot.pool=pools.splice(i,1)[0]
      }
    }
  }
}

function drawBeams(p,m,shots,out,rot,first) {
  const ff=p.origin==='fflogs'
  const slashes=shots.filter(b=>b.skill==='BAFF')
  const lasers=shots.filter(b=>b.skill==='BAE4')
  for(const b of shots) {
    const {skill,source,t,cast}=b
    if (!['BAFF','BAE4','BAFC','BB01','C396','BAE3'].includes(skill)) continue
    const base={skill,start:cast?.t??t,hit:t,end:t+500}
    const move=moveAt(m,b)
    let pos=source
    let h=Number.isFinite(b.h)?b.h:source?.h
    if (skill==='BAE3') {
      const n=Math.round((t-first)/2000)
      if (!ff && Number.isFinite(b.h)) pos=rim(Math.round(-b.h*4/Math.PI))
      else if (rot) {
        pos=rim(rot.start+n*rot.dir)
        if (!valid(source) || dist(pos,source)>1) base.estimated=true
      } else pos=move??source
      if (valid(pos) && Math.abs(Math.hypot(pos.x-100,pos.y-100)-20)<1)
        out.push({...base,kind:'wave',x:pos.x,y:pos.y,step:n+1,end:t+1100})
      continue
    }
    if (skill==='C396' || skill==='BB01') {
      if (cast?.exact && valid(cast.pos)) {
        pos=cast.pos
        h=pos.h
      }
      if (skill==='C396') {
        const side=out.find(a=>a.side==='生侧' && within(t,a.hit,500))
        if (side) {
          out.push({...base,kind:'rect',x:100,y:100,angle:side.angle+Math.PI/2,
            w:2,len:48,centered:true,color:'239, 68, 68',stroke:'255, 208, 165'})
          continue
        }
      }
      Object.assign(base,{kind:'rect',w:skill==='C396'?2:80,len:skill==='C396'?48:60})
    } else if (skill==='BAFF') {
      pos=move??source
      // A recycled helper can retain the first pair's facing on FFLogs.
      const prev=slashes.find(a=>t-a.t>1500 && t-a.t<3500)
      if (ff && prev && Math.abs(Math.cos(h-prev.source?.h))>0.96) {
        h+=Math.PI/2
        base.estimated=true
      }
      Object.assign(base,{kind:'cone',spread:Math.PI/2,r:40})
    } else {
      const hole=skill==='BAFC'
      if (hole) {
        const obj=p.encounter.holes?.findLast(a=>a.id===b.src && a.start<=t && (!a.end || a.end>=t))
        if (valid(obj)) pos=obj
      } else {
        pos=move??source
        if (rot && lasers.length===8 && t-lasers[0].t<2500) {
          const expected=rim(rot.start-lasers.indexOf(b)*rot.dir)
          if (!move && (!valid(pos) || dist(pos,expected)>1)) {
            pos=expected
            base.estimated=true
          }
        }
      }
      if (!valid(pos)) continue
      const main=b.main && b.targets.get(b.main)
      if (ff && valid(main)) h=canvas(aim(pos,main))
      else if (!Number.isFinite(b.h) && !ff) base.estimated=true
      Object.assign(base,{kind:'rect',w:6,len:hole?125:100,
        flash:hole?'184, 87, 255':'255, 157, 46',end:t+(hole?620:330)})
    }
    if (valid(pos) && Number.isFinite(h))
      out.push({...base,x:pos.x,y:pos.y,angle:canvas(h)})
  }
}

export function addRanges(p,out,group) {
  const m=p.encounter?.rangeData
  if (!m) return
  // Local copies keep rewinds, live review and changing strategy side-effect free.
  const shots=[...m.shots.values()].map(b=>({...b,t:b.t??b.damageTime}))
    .filter(b=>b.t!=null).sort((a,b)=>a.t-b.t)
  for(const b of shots) if (placement.has(b.skill)) b.cast=matchingCast(m,b)
  const first=shots.find(b=>b.skill==='BAE3')?.t
  const rot=first==null?undefined:rotation(p.encounter.p3?.waves??[],first)
  drawBeams(p,m,shots,out,rot,first)
  const groups=[]
  for(const [skill,list] of Map.groupBy(shots,b=>b.skill)) {
    if (!Object.hasOwn(radii,skill) && !['BB00','BB13','BB16','BB17'].includes(skill)) continue
    for(const wave of group(list.map(b=>[b.t,b]),160)) groups.push(wave.map(v=>v[1]))
  }
  if (p.origin==='fflogs') prepareFF(p,groups)
  for(const wave of groups) {
    const skill=wave[0].skill
    for(const b of wave) {
      const hit=b.t
      const a={skill,start:b.cast?.t??hit,hit,end:hit+520}
      const pos=pointFor(p,m,b,a)
      if (!valid(pos)) continue
      a.x=pos.x
      a.y=pos.y
      if (skill==='BB00' || skill==='BB13') {
        a.kind=skill==='BB00'?'proximity':'repel'
        a.end=hit+780
      } else if (skill==='BB16' || skill==='BB17') {
        a.kind='eye'
        a.variant=skill==='BB16'?'purple':'gold_q'
        a.end=hit+780
      } else {
        a.kind='circle'
        a.r=radii[skill]
        if (stack.has(skill)) a.flash='67, 208, 255'
        if (skill==='BAF0') {
          a.color='61, 146, 255'
          a.stroke='164, 219, 255'
          a.flash='83, 192, 255'
          a.style='stomp'
          a.count=b.targets.size
        }
        if (skill==='BB0D') {
          a.color='80, 174, 255'
          a.stroke='181, 232, 255'
          a.flash='125, 218, 255'
        }
        if (skill==='BB37') a.style='opening'
        if (skill==='BAF8') a.flash='67, 226, 171'
        if (skill==='BABA') a.layer='marker'
        if (wave.length>=3) a.alpha=0.54
      }
      out.push(a)
    }
  }
}
