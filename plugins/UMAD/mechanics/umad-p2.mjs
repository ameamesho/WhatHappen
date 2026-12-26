const stored = { '13DC': '分摊', '13DD': '分散', '13DE': '扇形' }
import { defaults } from '../solutions/defaults.mjs'
import { checkWings, towerAssignments } from '../solutions/p2.mjs'

export function collectP2(a, k, x, t) {
  // Reused BAE0 helpers can still have the previous mechanic's position in 21/22.
  // The network move (271) and combatant change (261) describe the new landing.
  if (k === '271' || (k === '261' && x[2] === 'Change')) {
    const id = k === '271' ? x[2] : x[3]
    if (!id?.startsWith('4')) return
    const ix = k === '271' ? 6 : x.indexOf('PosX') + 1
    const iy = k === '271' ? 7 : x.indexOf('PosY') + 1
    if (!ix || !iy || !(+x[ix] > 0 && +x[iy] > 0)) return
    // File order can put the move after the action, even with an earlier timestamp.
    const history = a.triangleMoves ??= new Map()
    if (!history.has(id)) history.set(id,[])
    history.get(id).push({t,sx:+x[ix],sy:+x[iy]})
    const positions = (a.p2Positions ??= new Map())
    if (!(positions.get(id)?.t > t)) {
      const ih = k === '271' ? 3 : x.indexOf('Heading') + 1
      const prev = positions.get(id)
      const h = ih && x[ih] ? +x[ih] : prev && t - prev.t < 200 ? prev.h : NaN
      positions.set(id, { t, sx: +x[ix], sy: +x[iy], h })
    }
  }
  if (k === 'ff-triangle' || ((k === '21' || k === '22') && x[4] === 'BAE0')) {
    if (k === 'ff-triangle') a.p2aoe.push({ type:'hit', skill:'BAE0', t, id:x[2], sx:x.sx, sy:x.sy })
    else (a.trianglePackets ??= []).push({t,id:x[2]})
    return
  }
  // The two BACF helpers do not share Kefka's position.
  if (k === '20' && x[4] === 'C487' && +x[9] > 0 && +x[10] > 0) a.wingCenter = [+x[9], +x[10]]
  if (k === '264' && x[3] === 'BACF' && x[10]) (a.wingTargets ??= new Map()).set(x[2], { t, id: x[10] })
}

export function triangleHits(a) {
  const hits=[]
  for (const {t,id} of a.trianglePackets ?? []) {
    const pos=a.triangleMoves?.get(id)?.filter(v=>v.t<=t && t-v.t<=800)
      .sort((a,b)=>b.t-a.t)[0]
    if (pos) hits.push({type:'hit',skill:'BAE0',t,id,sx:pos.sx,sy:pos.sy})
  }
  return hits
}

function towers(p, party, badges, begin, end, rules) {
  const rows = party.map((a) => ({
    role: a.role,
    buffs: (a.buffs || [])
      .filter((b) => b[0] >= begin && b[0] < end)
      .map(([start, stop, , ref]) => ({ start, stop, label: stored[ref?.split('-')[0]] }))
      .filter((b) => b.label)
      .sort((a, b) => a.start - b.start),
  }))
  const first = Math.min(...rows.map((r) => r.buffs[0]?.start ?? Infinity))
  if (!Number.isFinite(first)) return
  const cast = p.hits.find((h) => h[1] === 'BABC' && h[0] >= begin)?.[0]
  const anchor = cast != null && Math.abs(first - cast) > 3500 ? cast + 1600 : first
  const assign = rules && towerAssignments(rows, first, cast, rules.pairs)
  // Align each resolution separately so a missed BABE cannot renumber the following waves.
  const hits = p.hits.filter((h) => h[1] === 'BABE').map((h) => h[0])
  const changes = rows.flatMap((r) => r.buffs.map((b) => b.stop)).sort((a, b) => a - b)
  const bounds = [11600, 21600, 32700, 42700, 53700, 63700, 74800, 84800].map((offset) => {
    const expected = anchor + offset
    const hit = hits.find((t) => Math.abs(t - expected) < 2000) ?? expected
    return changes.find((t) => t >= hit + 200 && t <= hit + 1000) ?? hit + 600
  })
  const until = Math.min(end, bounds[7] + 1800)
  for (const { role, buffs } of rows) {
    const times = [...new Set([first, ...bounds, ...buffs.flatMap((b) => [b.start, b.stop]), until])]
      .filter((t) => t >= first && t <= until)
      .sort((a, b) => a - b)
    for (let i = 0; i < times.length - 1; i++) {
      const start = times[i],
        b = buffs.findLast((b) => b.start <= start)
      if (!b) continue
      const round = bounds.findIndex((t) => t > start) + 1
      badges.push({
        p2: true,
        role,
        start,
        end: times[i + 1],
        round,
        ...assign?.(role, round),
        label: start < b.stop ? b.label : '无',
      })
    }
  }
}

export function checkP2(p, party, entry, badges, rules = defaults) {
  const begin = p.phases.find(([, n]) => n === 2)?.[0]
  if (begin == null) return
  towers(p, party, badges, begin, p.phases.find(([, n]) => n > 2)?.[0] ?? p.end + 1, rules)
  if (rules) checkWings(p, party, entry)
  else {
    const targets = [...(p.encounter.wingTargets?.values() ?? [])]
    const chosen = party.filter(a => targets.some(v => v.id === a.id))
    if (chosen.length) entry(Math.min(...targets.map(v => v.t)), '破坏之翼·点名', chosen.map(a => a.job).join('、'))
  }
}
