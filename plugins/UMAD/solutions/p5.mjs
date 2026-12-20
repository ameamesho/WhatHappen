export function assessHazards({p, m, byId, name, event, hazards, hits, group, uniq, skip, bossOffset}) {
  const reported = new Set()
  for (const [t, id] of m.forsaken ?? []) {
    if (!byId(id) || reported.has(id)) continue
    const trigger = m.pitTriggers?.find(([at, target]) => target === id && t - at >= -200 && t - at <= 1500)
    if (!trigger) continue
    reported.add(id)
    const at = trigger[0]
    const move = (p.moves ?? []).filter(m => m.self && m.id === id && m.t <= at && at - m.t <= 1000)
      .sort((a, b) => b.t - a.t)[0]
    const hint = move ? ' · ' + ((at - move.t) / 1000).toFixed(2) + ' 秒前使用「' + move.name + '」' : ''
    const offset = bossOffset(p, at)
    const message = name(id) + ' 掉入黑洞，获得「遗弃」' + hint
    event(at, '遗弃末世', message + (offset ? ' · ' + offset : ''), true, { pitFall: true, pitSummary: message, bossOffset: offset })
  }
  for (const [key, label] of Object.entries({ ...hazards, BB3F: '混沌涡旋' })) {
    for (const wave of group(
      hits.filter((h) => h[1] === key),
      500,
    )) {
      const t = wave[0][0]
      const ids = uniq(wave.map((h) => h[2])).filter(
        (id) => key !== 'BB3F' || uniq(wave.filter((h) => h[2] === id).map((h) => h[3])).length > 1,
      )
      if (!ids.length) continue
      const suppressed = skip && ['BB4A', 'BB4B'].includes(key)
      event(
        t,
        label,
        ids.map(name).join('、') +
          (key === 'BB3F' ? ' 重叠命中' : ' 命中') +
          (suppressed ? ' · 跳过三星判错' : ''),
        !suppressed,
      )
    }
  }
}

export function assessStars({ towers, tag, issues, swaps, party, current, valid, initial, duplicate,
  left, elements, badges, since, t, round, index, name, idleTower }) {
  for (const b of towers)
    if (b.ids.length !== 2)
      issues.push(tag(b) + '塔 ' + b.ids.length + '/2 ' + b.ids.map(name).join('、'))
  for (const [i, a] of party.entries()) {
    const actual = towers.filter((b) => b.ids.includes(a.id))
    const immune = current(i, t - 100)
    const idle = valid && !initial[i].length
    let expected
    if (valid) {
      if (idle) expected = idleTower === 'left' ? left : duplicate
      else if (!index) {
        const el = elements[(elements.indexOf(initial[i][0]) + 1) % 3]
        expected = el === duplicate?.element && idleTower === 'left' ? duplicate : towers.find((b) => b.element === el)
      } else if (immune.length === 2) {
        expected = towers.find((b) => !immune.includes(b.element))
        if (left && expected === left && idleTower === 'left') expected = duplicate
      }
    }
    const label = idle ? '闲人' : immune.length ? immune.join('') + '易伤' : ''
    const planned = expected ? tag(expected) : ''
    const resolved = actual.map(tag).join('、') || '未踩'
    if (label || expected)
      badges.push({
        role: a.role,
        start: since,
        end: t + 800,
        label,
        planned,
        resolved,
        hit: t,
        p5: true,
        round,
      })
    if (!actual.length)
      issues.push(name(a.id) + ' 未踩塔' + (expected ? '，应踩' + tag(expected) : ''))
    else if (actual.length > 1) issues.push(name(a.id) + ' 多踩 ' + actual.map(tag).join('、'))
    else if (immune.includes(actual[0].element))
      issues.push(name(a.id) + ' 带' + actual[0].element + '易伤踩' + tag(actual[0]) + '塔')
    else if (expected && expected !== actual[0])
      swaps.push(name(a.id) + ' ' + tag(expected) + '→' + tag(actual[0]))
  }
}
