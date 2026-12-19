// The visual layer also needs dodged packets and fake telegraphs. Keep them out of damage checks.
const skills = new Set(
  'C403 C4E1 C24B BA98 BA9E BA9F BAA1 BAA2 BAA3 BAA8 BAAA BAAB BAAC BAB3 BAB4'.split(' '),
)
const isTank = (a) => ['战', '骑', '暗', '绝'].includes(a.job)
const unique = (xs) => [...new Set(xs)]

export function collectP1(a, k, x, t) {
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
export function checkP1(p, party, entry, badge) {
  const a = p.encounter
  if (!a?.p1Damage?.length || p.phases[0][1] !== 1) return
  const byId = new Map(party.map((m) => [m.id, m]))
  const players = party.map((m) => m.id)
  const name = (id) => {
    const m = byId.get(id)
    return party.some((q) => q.id !== id && q.job === m.job) ? m.job + '(' + m.role + ')' : m.job
  }
  const list = (ids) => unique(ids).map(name).join('、')
  const alive = (id, t) => {
    const death = a.down?.findLast(([s, v]) => s < t && v === id)
    if (!death) return true
    return byId.get(id).track.some((r) => r[0] > death[0] + 500 && r[0] < t && r[4] > 0)
  }
  const batches = (keys, gap = 350) => {
    const waves = []
    for (const h of a.p1Damage) {
      if (!keys.includes(h[1]) || !byId.has(h[2])) continue
      if (!waves.length || h[0] - waves.at(-1)[0][0] > gap) waves.push([])
      waves.at(-1).push(h)
    }
    return waves
  }
  const report = (t, title, detail, ids, label) => {
    entry(t, title, detail, { warn: true, p1: true })
    for (const id of unique(ids)) badge(id, t, t + 1700, typeof label === 'function' ? label(id) : label)
  }
  for (const [keys, title, gap] of [
    [['C403', 'C4E1'], '恶狠狠毁荡', 4500],
    [['C24B'], '超驱动', 5500],
  ]) {
    for (const [index, w] of batches(keys, gap).entries()) {
      const segments = []
      for (const h of w) {
        if (!segments.length || h[0] - segments.at(-1)[0][0] > 350) segments.push([])
        segments.at(-1).push(h)
      }
      const ids = unique(w.map((h) => h[2]))
      const bad = ids.filter((id) => !isTank(byId.get(id)))
      if (!bad.length && ids.length === 1) continue
      const detail = segments
        .map((s, j) => (s[0][1] === 'C4E1' ? 2 : j + 1) + '段 ' + list(s.map((h) => h[2])))
        .join(' / ')
      report(
        w.at(-1)[0],
        title + ' ' + (index + 1),
        (bad.length ? '非坦克命中 ' + list(bad) : '未由同一坦克承受') + ' · ' + detail,
        ids,
        '死刑命中',
      )
    }
  }
  for (const [keys, label] of [
    [['BA98', 'BA9E'], '冰扇'],
    [['BA9F', 'BAA1'], '雷条'],
    [['BAB3'], '圣母颂'],
    [['BAB4'], '懒惰的神气'],
  ]) {
    for (const w of batches(keys)) {
      const ids = w.map((h) => h[2])
      report(w[0][0], label, '命中 ' + list(ids), ids, label + '命中')
    }
  }
  for (const key of ['BAA2', 'BAA3', 'BAA8', 'BAAC']) {
    for (const [index, w] of batches([key]).entries()) {
      const t = w[0][0]
      const counts = new Map(
        players.map((id) => [id, new Set(w.filter((h) => h[2] === id).map((h) => h[3])).size]),
      )
      if (key === 'BAA2' || key === 'BAA8') {
        const ids = players.filter((id) => counts.get(id) > 1)
        const label = key === 'BAA2' ? '分散重叠' : '波动炮重复命中'
        if (ids.length)
          report(
            t,
            label,
            ids.map((id) => name(id) + ' ×' + counts.get(id)).join('、'),
            ids,
            (id) => '×' + counts.get(id) + ' ' + label,
          )
      } else if (players.length === 8) {
        const fire = key === 'BAA3',
          need = fire ? 1 : 2
        const ids = players.filter((id) => counts.get(id) < need && alive(id, t))
        if (ids.length)
          report(
            t,
            fire ? '呼啦啦爆炎' : '重力弹 ' + (index + 1),
            fire
              ? '没来分摊 ' + list(ids)
              : '少吃 ' + ids.map((id) => name(id) + ' ' + counts.get(id) + '/2').join('、'),
            ids,
            fire ? '没来分摊' : '重力弹不足',
          )
      }
    }
  }
  // Do not derive original marks from hit recipients, the first hit, or the direction of a beam.
  for (const w of batches(['BAA8'])) {
    const t = w[0][0]
    const marks = new Map()
    for (const [s, src, id] of a.laserTargets || []) {
      if (Math.abs(s - t) > 800 || !byId.has(id)) continue
      if (marks.has(src) && marks.get(src) !== id) return
      marks.set(src, id)
    }
    const marked = new Set(marks.values())
    if (players.length !== 8 || marks.size !== 4 || marked.size !== 4) continue
    const tower = a.p1Damage.filter(
      ([s, k]) => s > t + 1500 && s < t + 6500 && ['BAAA', 'BAAB'].includes(k),
    )
    if (!tower.some((h) => h[1] === 'BAAB')) continue
    const at = tower[0][0]
    const missing = players.filter(
      (id) => !marked.has(id) && alive(id, at) && !tower.some((h) => h[1] === 'BAAA' && h[2] === id),
    )
    if (missing.length) report(at, '波动炮后漏塔', '未踩塔 ' + list(missing), missing, '漏塔')
  }
}
