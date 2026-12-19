// P4 CN strategy. Keep raw actor IDs private to the encounter.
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
function direction({ x, y }) {
  const dx = x - 100,
    dy = y - 100
  if (!Number.isFinite(dx + dy) || Math.hypot(dx, dy) > 21) return ''
  if (Math.hypot(dx, dy) < 3) return '场中'
  if (Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.5) return ''
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'B' : 'D') : dy > 0 ? 'C' : 'A'
}
const polarity = (v) => (v === undefined ? '真假未知' : v ? '真' : '假')
export function checkCross(p, party, entry, badge) {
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
  const reports = []
  function report(t, title, detail, problem = false, checks = []) {
    reports.push({ t, title, detail, problem, checks })
  }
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
  if (pot.length) {
    const t = pot[0].t,
      checks = [],
      errors = []
    for (const { id } of party) {
      const keys = c.status.filter((b) => b.id === id && b.t < t && b.t > t - 16000).map((b) => b.key)
      const purple = keys.includes('1558') || keys.includes('566'),
        yellow = keys.includes('1C6')
      const life = keys.includes('1317') || keys.includes('15A5'),
        dead = keys.includes('1318') || keys.includes('15A6')
      const hit = pot.find((h) => h.id === id)
      if (!hit || purple === yellow || life === dead) continue
      // Compare resolved half-plane IDs. The question-mark reversal is already in the hit.
      const expected = purple === life ? 'C394' : 'C395'
      const side = (k) => (k === 'C394' ? '生侧' : k === 'C395' ? '死侧' : '中线')
      const wrong = expected !== hit.key
      const label = (purple ? '超越死亡' : '亚拉戈领域') + '·' + (life ? '生伤' : '死伤')
      const text = name(id) + ' ' + label + ' 应去' + side(expected) + '，实际' + side(hit.key)
      checks.push({ text, wrong })
      if (wrong) errors.push(text)
      badge(id, t - 4800, t + 500, side(expected))
    }
    report(
      t,
      '鸳鸯锅',
      errors.join(' / ') || '暗黑光匹配 ' + checks.length + '/8',
      !!errors.length,
      checks,
    )
  }
  const problems = []
  for (const [codes, label] of [
    [['BB15'], '加速度炸弹'],
    [['BB22', 'BB23'], '混沌之炎'],
    [['BB24', 'BB25'], '混沌之水'],
  ]) {
    const rows = hits.filter((h) => codes.includes(h.key))
    for (const id of new Set(rows.map((h) => h.id))) {
      const hit = rows.find((h) => h.id === id)
      const count = new Set(
        rows.filter((h) => h.id === id && Math.abs(h.t - hit.t) < 400).map((h) => h.src),
      ).size
      const bomb = states.find((b) => b.key === '15AA' && b.id === id && Math.abs(b.due - hit.t) < 900)
      const action =
        label === '加速度炸弹'
          ? bomb?.real === undefined
            ? '死亡爆弹'
            : bomb.real
              ? '静剑应停'
              : '动剑应动'
          : ['BB23', 'BB24'].includes(hit.key)
            ? '月环应留中'
            : '钢铁应远离'
      const point = direction(hit)
      const detail =
        name(id) +
        ' ' +
        action +
        '，' +
        (point ? '在' + point + (point === '场中' ? '' : '方向') + ' ' : '') +
        '命中×' +
        count
      problems.push({ t: hit.t, label, detail, id })
    }
  }
  for (const { t, label, detail, id } of problems.sort((a, b) => a.t - b.t)) {
    report(t, label, detail, true)
    badge(id, t, t + 1700, '命中')
  }
  // Match expiry to actual casts. Death can trigger the remaining buffs several seconds early.
  for (const [i, sec] of [51, 76].entries()) {
    const due = casts[0].t + sec * 1000
    const candidates = hits.filter((h) => /^BB1[89AB]$/.test(h.key) && Math.abs(h.t - due) < 850)
    const wave = candidates.filter((h) => h.t - candidates[0].t < 180)
    if (!wave.length || p.deaths.some((d) => d.t >= casts[0].t && d.t < due - 850)) continue
    const t = wave[0].t
    const active = states.filter((b) => ['15A8', '15A9'].includes(b.key) && Math.abs(b.due - t) < 900)
    const checks = [],
      errors = []
    for (const { id, role, track } of party) {
      const b = active.find((b) => b.id === id)
      if ((b && b.real === undefined) || (!b && new Set(active.map((s) => s.id)).size !== 4)) continue
      const spread = b && (b.key === '15A8') === b.real
      const expected = role.startsWith('D') ? (spread ? 'D' : 'C') : spread ? 'B' : 'A'
      const label = b ? polarity(b.real) + (b.key === '15A8' ? '雷' : '水') : '随组'
      const bomb = states.find((s) => s.id === id && s.key === '15AA' && Math.abs(s.due - t) < 900)
      const action = bomb?.real === undefined ? '' : bomb.real ? '静' : '动'
      const received = wave.filter((h) => h.id === id)
      const loc =
        received.find((h) => Number.isFinite(h.x + h.y)) ??
        track.findLast((v) => v[0] <= t && t - v[0] < 450)
      const actual = loc ? direction(Array.isArray(loc) ? { x: loc[1], y: loc[2] } : loc) : ''
      const wrong = !!actual && expected !== actual
      const coords = loc
        ? (Array.isArray(loc) ? loc.slice(1, 3) : [loc.x, loc.y]).map((n) => n.toFixed(1)).join(', ')
        : ''
      const text =
        name(id) +
        ' ' +
        label +
        (action ? '·' + action : '') +
        ' 应去' +
        expected +
        (spread ? '分散' : '分摊') +
        '，实际' +
        (actual || '坐标不明') +
        (coords ? ' (' + coords + ')' : '')
      checks.push({ text, wrong, known: !!actual })
      if (wrong) errors.push(text)
      badge(id, t - 3500, t + 850, expected + (spread ? '散' : '摊') + action)
    }
    const counts = [...new Set(wave.map((h) => h.src))]
      .map((src) => new Set(wave.filter((h) => h.src === src).map((h) => h.id)).size)
      .sort()
    const abnormal = counts.length === 4 && counts.join('/') !== '1/1/3/3'
    const detail =
      errors.join(' / ') ||
      (abnormal ? '人数异常，需核对 ' : '命中人数 ') +
        counts.join('/') +
        ' · 可核对 ' +
        checks.filter((v) => v.known).length +
        '/8'
    report(t, '水雷 ' + (i + 1), detail, !!errors.length || abnormal, checks)
  }
  const stones = c.status.filter((b) => b.key === 'BBF' && players.has(b.id)).sort((a, b) => a.t - b.t)
  for (let i = 0; i < stones.length; ) {
    const t = stones[i].t,
      victims = new Set()
    while (i < stones.length && stones[i].t - t < 550) victims.add(stones[i++].id)
    const eyes = states.filter(
      (b) =>
        b.key === '15A7' &&
        c.eyeEnds.some(
          (e) =>
            e.id === b.id &&
            e.t >= t - 1150 &&
            e.t <= t - 200 &&
            hits.some((h) => ['BB16', 'BB17'].includes(h.key) && Math.abs(h.t - e.t) < 180),
        ),
    )
    const sources = eyes.map((b) => name(b.id) + '(' + polarity(b.real) + ')')
    report(
      t,
      '石化',
      Array.from(victims, name).join('、') +
        ' 中招 · ' +
        (sources.length ? '同期眼点名 ' + sources.join('、') : '眼来源不明'),
      true,
    )
  }
  reportMagicHits(a, players, name, report, badge)
  let lastFailure = -Infinity
  for (const { t, title, detail, problem, checks } of reports.sort((a, b) => a.t - b.t)) {
    const afterDeath =
      p.deaths.some((d) => d.t >= casts[0].t && d.t < t - 250) ||
      (t > lastFailure + 400 && t < lastFailure + 3000)
    entry(t, title, (afterDeath ? '后续记录 · ' : '') + detail, {
      cross: true,
      checks,
      afterDeath,
      warn: problem && !afterDeath,
      since: casts[0].t - 10500,
    })
    if (problem && !afterDeath) lastFailure = t
  }
}
