// The visual layer also needs dodged packets and fake telegraphs. Keep them out of damage checks.
const skills = new Set(
  'C403 C4E1 C24B BA98 BA9E BA9F BAA1 BAA2 BAA3 BAA8 BAAA BAAB BAAC BAB3 BAB4'.split(' '),
)
export function collectP1(a, k, x, t) {
  // 20 may still carry a previous spell's helper position. 263 has the fixed tower center.
  if (k === '263' && x[3] === 'BAAA')
    (a.waveTowers ??= []).push({ t, actor:x[2], x:+x[4], y:+x[5], cast:true })
  if ((k === '21' || k === '22') && x[4] === 'BAAA')
    (a.waveTowers ??= []).push({ t, actor:x[2], x:+x[40], y:+x[41], count:/^[0-8]$/.test(x[46]) ? +x[46] : undefined })
  if (k === 'ff-hit') {
    if (skills.has(x.key)) (a.p1Damage ??= []).push([t, x.key, x.target, x.packet])
    return
  }
  if (k === 'ff-laser') (a.laserTargets ??= []).push([t, x.source, x.target])
  if (k === '25') (a.down ??= []).push([t, x[2]])
  if (k === '264' && x[3] === 'BAA8' && x[10]?.startsWith('1'))
    (a.laserTargets ??= []).push([t, x[2], x[10]])
  if (!['21', '22'].includes(k) || !skills.has(x[4]) || !x[2]?.startsWith('4')) return
  // 01 is a miss. 03 and 05 include damage reduced to zero by mitigation.
  if (![3, 5, 6].includes(parseInt(x[8], 16) & 255)) return
  ;(a.p1Damage ??= []).push([t, x[4], x[6], x[44] || x[2]])
}
export { checkP1 } from '../solutions/p1.mjs'

// Keep these visual records out of p.towers, the input to the P2 assignment solver.
export function waveTowers(a, party, group) {
  const result = []
  const raw = a.p1aoe ?? []
  const lasers = raw.filter(r => r.skill === 'BAA8' && r.type === 'hit')
  const valid = v => Math.hypot(v.x - 100, v.y - 100) <= 22
  for (const wave of group(lasers.map(r => [r.t,r]), 300)) {
    const start = wave[0][0]
    const points = new Map()
    for (const v of a.waveTowers ?? []) {
      const dt = v.t - start
      if (v.cast ? dt < 0 || dt > 1500 : dt < 2200 || dt > 5000) continue
      const b = points.get(v.actor) ?? {}
      if (valid(v) && (v.cast || b.x == null)) Object.assign(b,{x:v.x,y:v.y})
      if (!v.cast) Object.assign(b,{end:v.t,count:v.count})
      points.set(v.actor,b)
    }
    const placed = [...points.values()].filter(valid)
    // A direct target can restore a missing tower. Collateral damage cannot.
    const used = new Set()
    for (const [,r] of wave) {
      const id = raw.find(v => v.type === 'meta' && v.skill === 'BAA8' &&
        v.id === r.id && Math.abs(v.t-r.t) <= 300)?.tgt
      if (!id || used.has(id) || !party.some(v => v.id === id)) continue
      const hit = wave.find(([,v]) => v.id === r.id && v.tgt === id)?.[1]
      const pos = { x:hit?.tx, y:hit?.ty }
      if (!valid(pos)) {
        const sample = party.find(v => v.id === id)?.track?.findLast(v => v[0] <= start && start-v[0] < 400)
        if (sample) Object.assign(pos,{x:sample[1],y:sample[2]})
      }
      if (!valid(pos)) continue
      used.add(id)
      if (placed.length < 4 && !placed.some(b => Math.hypot(b.x-pos.x,b.y-pos.y) < 0.8))
        placed.push(pos)
    }
    for (const {x,y,end,count} of placed) result.push({
      skill:'BAAA', start, end:end ?? start+3600, x, y, radius:4, required:1,
      ...(count != null && { count }),
    })
  }
  return result
}
