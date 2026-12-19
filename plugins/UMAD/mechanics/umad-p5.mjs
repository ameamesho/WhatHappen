const stars = { BB43: '火', BB44: '冰', BB45: '雷' }
const weak = { B56: '火', B57: '冰', BB6: '雷' }
const hazards = { C269: '洪水', C13F: '洪水', BB4A: '地震', BB4B: '龙卷', BB3D: '地火' }
const tracked = (k) => stars[k] || hazards[k] || k === 'BB3F'
const uniq = (xs) => [...new Set(xs)]
export const impactRadius = { BB55: 25, C653: 3, C654: 5, C655: 5 }
const choice = { C24E: 'BB4A', C24F: 'BB4B' }

// The damage helper can still report the last tower location. Use its fresh
// network move or the boss position at the end of the corresponding cast.
function collectChoice(m, k, x, t) {
  if (k === '271' && m.choices?.length && x[2]?.startsWith('4')) {
    const last = m.choices.at(-1)
    if (t >= last.start && t - last.start < 6500)
      (m.moves ??= new Map()).set(x[2], { t, x: +x[6], y: +x[7] })
    return
  }
  const skill = x[4]
  if (k === '20' && choice[skill]) {
    ;(m.choices ??= []).push({ start: t, skill: choice[skill], x: +x[9], y: +x[10] })
    return
  }
  if (k !== '21' && k !== '22' && k !== 'ff-choice') return
  if (!choice[skill] && skill !== 'BB4A' && skill !== 'BB4B') return
  const cast = m.choices?.findLast(
    (c) => c.skill === (choice[skill] || skill) && t >= c.start && t - c.start < 6500,
  )
  if (!cast || cast.hit) return
  if (choice[skill]) {
    if (Math.hypot(x[40] - 100, x[41] - 100) <= 20) {
      cast.x = +x[40]
      cast.y = +x[41]
    }
  } else {
    const pos = m.moves?.get(x[2])
    if (pos && Math.abs(t - pos.t) < 450 && Math.hypot(pos.x - 100, pos.y - 100) <= 20) {
      cast.x = pos.x
      cast.y = pos.y
    }
    cast.hit = t
  }
}

// One impact per action packet, not per recipient. Helpers themselves sit at center.
function collectImpact(m, k, x, t) {
  const ff = k === 'ff-impact'
  const meta = k === '264'
  const skill = ff ? x.skill : meta ? x[3] : x[4]
  if (!impactRadius[skill]) return
  const packet = ff ? x.packet : meta ? x[4] : x[44]
  const source = ff ? x.actor : x[2]
  const impacts = (m.impacts ??= new Map())
  const key = [skill, source, packet ?? t].join('/')
  if (!impacts.has(key)) impacts.set(key, { skill, t, points: [] })
  const shot = impacts.get(key)
  if (meta) {
    if (x[10]?.startsWith('1')) shot.target = x[10]
    return
  }
  const id = ff ? x.id : x[6]
  if (!id) return
  if (ff && x.direct) shot.target = id
  const px = ff ? x.x : parseFloat(x[30])
  const py = ff ? x.y : parseFloat(x[31])
  if (Math.hypot(px - 100, py - 100) <= 22)
    shot.points.push({ id, x: px, y: py, first: !ff && x[45] === '0' })
  if (!ff) shot.t = t
}

function drawImpacts(m, party, group, aoes) {
  if (!m.impacts) return
  const shots = [...m.impacts.values()]
  for (const wave of group(
    shots.map((s) => [s.t, s]),
    180,
  )) {
    const hit = wave[0][0]
    for (const [, shot] of wave) {
      const { skill, target, points } = shot
      const direct = target && points.find((v) => v.id === target)
      const center = direct || points.find((v) => v.first) || points[0]
      if (!center || !party.some((b) => b.id === center.id)) continue
      aoes.push({
        kind: 'circle',
        skill,
        x: center.x,
        y: center.y,
        r: impactRadius[skill],
        start: hit,
        hit,
        end: hit + 550,
        estimated: !direct,
      })
    }
  }
}
export function collectP5(a, k, x, t) {
  const m = (a.p5 ??= { towers: [], hits: [] })
  // C61A is a targeted event without a damage flag. Require Forsaken on the same player.
  if (k === '26' && x[2] === '1418') {
    ;(m.forsaken ??= []).push([t, x[7]])
    return
  }
  if ((k === '21' || k === '22') && x[4] === 'C61A') {
    ;(m.pitTriggers ??= []).push([t, x[6]])
    return
  }
  if (k === '264' && x[3] === 'C61A') {
    ;(m.pitTriggers ??= []).push([t, x[10]])
    return
  }
  collectChoice(m, k, x, t)
  if (k === 'ff-impact' || k === '264' || k === '21' || k === '22') collectImpact(m, k, x, t)
  if (k === 'ff-hit') {
    if (tracked(x.key)) m.hits.push([t, x.key, x.target, x.packet])
    return
  }
  if (k !== '21' && k !== '22' && k !== 'ff-tower') return
  const skill = x[4]
  if (!tracked(skill) || !x[2]?.startsWith('4')) return
  const packet = x[44] || x[2]
  if (stars[skill]) m.towers.push([t, packet, stars[skill], +x[40], +x[41]])
  if (x[6]?.startsWith('1') && [3, 5, 6].includes(parseInt(x[8], 16) & 255))
    m.hits.push([t, skill, x[6], packet])
}
const bearing = (x, y) => ((Math.atan2(x - 100, 100 - y) * 180) / Math.PI + 360) % 360
export function orderTowers(row) {
  const sorted = row.slice().sort((a, b) => a.angle - b.angle)
  // Start at a sector boundary, including when a pair straddles north.
  const i = sorted.findIndex(
    (b, i) => b.element !== sorted[(i + sorted.length - 1) % sorted.length].element,
  )
  return sorted.slice(i).concat(sorted.slice(0, i))
}
export function bossOffset(p, at) {
  const boss = p.bosses?.findLast(b => (b.phase === 5 || (b.id && b.id === p.encounter?.finalId)) &&
    (!b.end || b.end > at) && b.track[0]?.[0] <= at)
  const pos = boss?.track.findLast(v => v[0] <= at)
  if (!pos) return ''
  const dx = pos[1] - 100, dy = pos[2] - 100
  const distance = Math.hypot(dx, dy)
  if (!Number.isFinite(distance) || distance > 20) return ''
  if (distance < 0.03) return 'BOSS 位于场中'
  const ns = dy < 0 ? '北' : '南'
  const ew = dx < 0 ? '西' : '东'
  const angle = Math.round(Math.atan2(Math.abs(dx), Math.abs(dy)) * 180 / Math.PI)
  const direction = angle === 0 ? '正' + ns : angle === 90 ? '正' + ew :
    angle === 45 ? ew + ns : angle < 45 ? ns + '偏' + ew + ' ' + angle + '°' :
    ew + '偏' + ns + ' ' + (90 - angle) + '°'
  return 'BOSS 偏离场中 ' + distance.toFixed(2) + ' 米（' + direction + '）'
}

export function checkP5(p, party, entry, badges, group, aoes) {
  const m = p.encounter.p5
  if (!m) return
  const phase = p.phases.find((v) => v[1] === 5)?.[0]
  if (phase == null) return
  drawImpacts(m, party, group, aoes)
  for (const [i, cast] of (m.choices || []).entries()) {
    const { start, hit, x, y, skill } = cast
    const ring = skill === 'BB4B'
    const text = ring ? '龙卷 · 月环' : '地震 · 钢铁'
    entry(start, '二选一的灾祟 ' + (i + 1), text + (ring ? ' · 靠近首领' : ' · 远离首领'))
    if (!hit || !(Math.hypot(x - 100, y - 100) <= 20)) continue
    aoes.push({
      kind: ring ? 'donut' : 'circle',
      skill,
      start,
      hit,
      end: hit + 550,
      x,
      y,
      r: ring ? 40 : 10,
      rIn: ring ? 10 : 0,
    })
    entry(hit, '灾祟判定 ' + (i + 1), text)
  }
  const byId = (id) => party.find((a) => a.id === id)
  const name = (id) => {
    const a = byId(id)
    return a ? a.role + '·' + a.job : '未知'
  }
  const hits = m.hits.filter((h) => byId(h[2]))
  const waves = group(m.towers, 600)
  const first = waves[0]?.[0][0]
  const start = p.casts.find((c) => c[0] >= phase && c[2] === '三星')?.[0] ?? first - 14000
  const skip = p.deaths.some((e) => e.t >= phase && e.t < first)
  const event = (t, title, detail, issue = false, extra = {}) =>
    entry(t, title, detail, { p5: true, warn: issue, ...extra })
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
  if (!waves.length) return
  const effects = party.map((a) => a.buffs.filter((b) => b[0] >= start && weak[b[3].split('-')[0]]))
  const current = (i, t) =>
    uniq(effects[i].filter((b) => b[0] <= t && t < b[1]).map((b) => weak[b[3].split('-')[0]]))
  const initial = party.map((_, i) => current(i, first - 100))
  const valid =
    party.length === 8 &&
    initial.every((v) => v.length <= 1) &&
    Object.values(stars).every((el) => initial.filter((v) => v[0] === el).length === 2)
  const slots = new Map()
  for (const [, , element, x, y] of m.towers) {
    if (Math.abs(Math.hypot(x - 100, y - 100) - 10) < 0.5)
      slots.set(Math.round(bearing(x, y)), { x, y, element })
  }
  for (const [index, wave] of waves.entries()) {
    const t = wave[0][0],
      round = index + 1
    const since = index ? waves[index - 1][0][0] + 850 : first - 9000
    const towers = orderTowers([
      ...new Map(
        wave.map(([, packet, element, x, y]) => [
          packet,
          {
            element,
            x,
            y,
            angle: bearing(x, y),
            ids: uniq(
              hits
                .filter((h) => stars[h[1]] && h[3] === packet && Math.abs(h[0] - t) < 600)
                .map((h) => h[2]),
            ),
          },
        ]),
      ).values(),
    ])
    const elements = uniq(towers.map((b) => b.element))
    const complete =
      towers.length === 4 &&
      elements.length === 3 &&
      towers.every((b) => Math.abs(Math.hypot(b.x - 100, b.y - 100) - 10) < 0.5)
    const duplicate = towers.find((v, i) => i && v.element === towers[i - 1].element)
    const left = towers.find((b) => b.element === duplicate?.element)
    const tag = (b) => b.element + (b === duplicate ? '右' : b === left ? '左' : '')
    const issues = [],
      swaps = []
    const info = towers.map((b) => tag(b) + ' ' + b.ids.length + '/2').join('  ')
    if (complete) {
      const inactive = [...slots.values()].filter(
        (s) => !towers.some((b) => Math.hypot(s.x - b.x, s.y - b.y) < 0.5),
      )
      aoes.push({
        kind: 'stars',
        start: since,
        hit: t,
        end: t + 800,
        round,
        inactive,
        points: towers.map((b) => ({ x: b.x, y: b.y, label: tag(b), count: b.ids.length })),
      })
      if (!skip) {
        for (const b of towers)
          if (b.ids.length !== 2)
            issues.push(tag(b) + '塔 ' + b.ids.length + '/2 ' + b.ids.map(name).join('、'))
        for (const [i, a] of party.entries()) {
          const actual = towers.filter((b) => b.ids.includes(a.id))
          const immune = current(i, t - 100)
          const idle = valid && !initial[i].length
          let expected
          if (valid) {
            if (idle) expected = duplicate
            else if (!index) {
              const el = elements[(elements.indexOf(initial[i][0]) + 1) % 3]
              expected = towers.find((b) => b.element === el)
            } else if (immune.length === 2) expected = towers.find((b) => !immune.includes(b.element))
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
    }
    const notes = towers.map((b) => tag(b) + '塔 ' + (b.ids.map(name).join('、') || '空塔')).join(' / ')
    const detail = !complete
      ? '塔位记录不全 · ' + info
      : skip
        ? '三星前有阵亡，跳过判错 · ' + info
        : issues.length
          ? issues.join(' / ') + (swaps.length ? ' / 换位 ' + swaps.join('、') : '')
          : swaps.length
            ? '换位 ' + swaps.join('、')
            : info
    event(t, '三星塔 ' + round, detail, !!issues.length, { notes, since })
  }
}
