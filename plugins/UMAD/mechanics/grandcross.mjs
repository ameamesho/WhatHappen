import { assessCross } from '../solutions/cross.mjs'
import { reportMagicHits } from './umad-p4.mjs'
export function collectCross(a, k, x, t) {
  const c = (a.cross ??= { masks: [], hits: [], status: [], eyeEnds: [], timerEnds: [] })
  if (k === '30' && /^15A[789A]$/.test(x[2])) c.timerEnds.push({ t, id: x[7], key: x[2] })
  if (k === '30' && x[2] === '15A7') c.eyeEnds.push({ t, id: x[7] })
  if (k === '26') {
    if (x[2] === '808' && ['461', '462', '45F', '460'].includes(x[9]))
      c.masks.push({ t, id: x[7], code: x[9] })
    if (['1558', '566', '1C6', '1317', '1318', '15A5', '15A6', 'BBF'].includes(x[2]))
      c.status.push({ t, id: x[7], key: x[2] })
  }
  if (
    (k === '21' || k === '22') &&
    /^(BB1[456789AB]|BB2[2345]|C39[456])$/.test(x[4]) &&
    x[2].startsWith('4')
  ) {
    c.hits.push({ t, key: x[4], src: x[2], id: x[6], x: parseFloat(x[30]), y: parseFloat(x[31]) })
  }
}
const polarity = (v) => (v === undefined ? '真假未知' : v ? '真' : '假')
export function checkCross(p, party, entry, badge, rules) {
  const a = p.encounter,
    c = a.cross
  if (!c) return
  const players = new Map(party.map((v) => [v.id, v]))
  const name = (id) => {
    const v = players.get(id)
    return v.role + '·' + v.job
  }
  const hits = c.hits.filter((h) => players.has(h.id)).sort((a, b) => a.t - b.t)
  const casts = hits.filter((h) => h.key === 'BB14')
  if (!rules) {
    reportMagicHits(a, players, name, (t,title,detail) => entry(t,title,detail), badge)
    for (const h of hits) if (h.key !== 'BB14') entry(h.t, h.key + ' · 命中', name(h.id))
    if (!casts.length) return
  }
  if (!casts.length) {
    reportMagicHits(a, players, name, (t,title,detail) => entry(t,title,detail,{cross:true,warn:true,checks:[]}), badge)
    return
  }
  const states = a.states
    .filter((b) => players.has(b.id) && /^15A[789A]$/.test(b.key))
    .map((b) => {
      const cast = casts.find((h) => Math.abs(h.t - b.t) < 1600)
      const mask =
        cast &&
        c.masks.findLast(
          (m) =>
            m.id === cast.src && ['461', '462'].includes(m.code) && Math.abs(cast.t - m.t - 9000) < 1500,
        )
      return { ...b, due: b.t + b.sec * 1000, real: mask ? mask.code === '462' : undefined }
    })
  const pot = hits.filter((h) => ['C394', 'C395', 'C396'].includes(h.key))
  // The shorter and longer assignments share expiry windows, not initial durations.
  const names = { '15A7': '眼', '15A8': '雷', '15A9': '水', '15AA': '剑' }
  function timer(b, label, due) {
    const status = players.get(b.id).buffs.find((v) => v[0] === b.t && v[3].split('-')[0] === b.key)
    const removal = c.timerEnds.find(
      (e) => e.id === b.id && e.key === b.key && e.t >= b.t && e.t <= due + 500,
    )
    const end = removal?.t ?? Math.min(due, status?.[1] ?? Infinity)
    if (end > b.t) badge(b.id, b.t, end, label, true)
  }
  for (const b of states) {
    const long = b.due - casts[0].t > 70000
    const prefix =
      b.real === undefined ? '？' : b.key === '15AA' ? (b.real ? '静' : '动') : polarity(b.real)
    timer(b, prefix + names[b.key] + '·' + (long ? '长' : '短'), b.due)
  }
  // Wound icons have no duration. Stop at the actual split, ignoring post-split replacements.
  for (const b of c.status) {
    if (!players.has(b.id) || !['1317', '1318', '15A5', '15A6'].includes(b.key)) continue
    if (!casts.some((h) => Math.abs(h.t - b.t) < 1800)) continue
    const split = pot.find((h) => h.t > b.t)
    timer(b, ['1317', '15A5'].includes(b.key) ? '紫' : '蓝', split?.t ?? b.t + 11300)
  }
  const waves = []
  // Match expiry to actual casts. Death can trigger the remaining buffs several seconds early.
  for (const [i, sec] of [51, 76].entries()) {
    const due = casts[0].t + sec * 1000
    const candidates = hits.filter((h) => /^BB1[89AB]$/.test(h.key) && Math.abs(h.t - due) < 850)
    const wave = candidates.filter((h) => h.t - candidates[0].t < 180)
    if (!wave.length || p.deaths.some((d) => d.t >= casts[0].t && d.t < due - 850)) continue
    waves.push([i, wave])
    if (!rules) entry(wave[0].t, '水雷 ' + (i + 1), wave.length + ' 次命中')
  }
  if (rules) assessCross({ p, party, entry, badge, a, c, players, name, hits, casts, states, pot, polarity, waves, cross: rules.cross })
}
