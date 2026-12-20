import { reportMagicHits } from '../mechanics/umad-p4.mjs'
function direction({ x, y }) {
  const dx = x - 100,
    dy = y - 100
  if (!Number.isFinite(dx + dy) || Math.hypot(dx, dy) > 21) return ''
  if (Math.hypot(dx, dy) < 3) return '场中'
  if (Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.5) return ''
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'B' : 'D') : dy > 0 ? 'C' : 'A'
}
export function assessCross({ p, party, entry, badge, a, c, players, name, hits, casts, states, pot, polarity, waves, cross }) {
  const reports = []
  function report(t, title, detail, problem = false, checks = []) {
    reports.push({ t, title, detail, problem, checks })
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
  for (const [i, wave] of waves) {
    const t = wave[0].t
    const active = states.filter((b) => ['15A8', '15A9'].includes(b.key) && Math.abs(b.due - t) < 900)
    const checks = [],
      errors = []
    for (const { id, role, track } of party) {
      const b = active.find((b) => b.id === id)
      if ((b && b.real === undefined) || (!b && new Set(active.map((s) => s.id)).size !== 4)) continue
      const spread = b && (b.key === '15A8') === b.real
      const expected = cross[(role.startsWith('D') ? 2 : 0) + (spread ? 1 : 0)]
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
