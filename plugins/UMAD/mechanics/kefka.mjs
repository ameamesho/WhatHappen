// Giant Kefka. Only the center slap and BAEE have ground omens.
// Keep the actual packets separate from the boss's animation casts (BAE6/7/C/D).
export const slapLabels = {
  BAEA: '左耳光 · 单扇形点名 1H',
  BAEB: '右耳光 · 三扇形点名 1T、1H、1D',
}

export function collectKefka(m, k, x, t) {
  const skill = x[k === '263' || k === '264' ? 3 : 4]
  if (!/^(BAE[89ABE])$/.test(skill)) return
  if ((k === '20' || k === '263') && (skill === 'BAE9' || skill === 'BAEE')) {
    const casts = m.kefkaCasts ??= []
    const h = x[k === '263' ? 7 : 12]
    casts.push({skill,t,h:h === '' ? NaN : +h})
    return
  }
  if (!['21','22','264'].includes(k)) return
  const meta = k === '264'
  const seq = x[meta ? 4 : 44]
  const key = [skill,x[2],seq || t].join(':')
  const packets = m.kefkaHits ??= new Map()
  if (!packets.has(key)) packets.set(key,{skill,angles:[]})
  const row = packets.get(key)
  if (meta) {
    if (x[9] !== '' && Number.isFinite(+x[9])) row.h = +x[9]
    return
  }
  row.t ??= t
  if (skill === 'BAE8' && Math.hypot(x[40]-100,x[41]-100) <= 16) {
    row.x = +x[40]
    row.y = +x[41]
  }
  if (skill === 'BAEE' && x[43] !== '') row.facing = +x[43]
  if ((skill === 'BAEA' || skill === 'BAEB') && Math.hypot(x[30]-100,x[31]-100) <= 22 &&
      Math.hypot(x[30]-100,x[31]-100) > 0.1)
    row.angles.push(Math.atan2(x[31]-100,x[30]-100))
}

function impactAngle(row) {
  // ACT 264 contains the actual cone direction. FFLogs often retains a previous
  // helper facing. Estimate its axis only from recipients of this one packet.
  if (Number.isFinite(row.h)) return Math.PI/2 - row.h
  if (!row.angles.length) return
  const ref = row.angles[0]
  const offsets = row.angles.map(a => Math.atan2(Math.sin(a-ref),Math.cos(a-ref)))
  const lo = Math.min(...offsets), hi = Math.max(...offsets)
  if (hi-lo <= Math.PI/3 + 0.05) return ref + (lo+hi)/2
}

export function kefkaAoes(m, aoes) {
  if (!m?.kefkaHits) return
  for (const row of m.kefkaHits.values()) {
    const {skill,t:hit} = row
    if (hit == null) continue
    const base = {skill,start:hit,hit,end:hit+520,x:100,y:100}
    if (skill === 'BAE8') {
      if (row.x != null) aoes.push({...base,kind:'circle',r:13,x:row.x,y:row.y})
    } else if (skill === 'BAEA' || skill === 'BAEB') {
      const angle = impactAngle(row)
      if (angle != null) aoes.push({...base,kind:'cone',r:100,spread:Math.PI/3,angle,
        ...(!Number.isFinite(row.h) && {estimated:true})})
    } else {
      const duration = skill === 'BAE9' ? 1500 : 5000
      // One helper per mechanic. FFLogs can change the instance between start and end.
      const cast = m.kefkaCasts?.findLast(c => c.skill === skill && Math.abs(hit-c.t-duration) < 650)
      // The ground indicators appear only towards the end of the cast.
      // Anchor to the resolution even when the cast start is missing.
      base.start = hit - (skill === 'BAE9' ? 1000 : 800)
      if (skill === 'BAE9') aoes.push({...base,kind:'circle',r:6})
      else {
        const h = [cast?.h,row.h,row.facing].find(Number.isFinite)
        if (h == null) continue
        const angle = Math.PI/2 - Math.round(h*4/Math.PI)*Math.PI/4
        aoes.push({...base,kind:'rect',w:16,len:100,centered:true,angle})
      }
    }
  }
}
