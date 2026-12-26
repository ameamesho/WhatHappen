import { collectRange, addRanges } from './ranges.mjs'
import { kefkaAoes } from './kefka.mjs'
// All times are ACT timestamps. Keep marker assignments distinct from actual hit recipients.
import { collectFields, fieldAoes } from './element-fields.mjs'
import { collectCross, checkCross } from './grandcross.mjs'
import { defaults } from '../solutions/defaults.mjs'
import { assessLines } from '../solutions/blackholes.mjs'
import { checkP1, collectP1, waveTowers, arrowOwners } from './umad-p1.mjs'
import { checkP2, collectP2, triangleHits } from './umad-p2.mjs'
import { p3Impacts } from './p3-impacts.mjs'
import { checkP3, collectP3 } from './umad-p3.mjs'
import { checkMagic, collectMagic } from './umad-p4.mjs'
import { checkP5, collectP5 } from './umad-p5.mjs'
const marks = ['0150', '0151', '0152', '0153', '01B5', '01B6', '01B7', '01B8']
const effects = {
  '15A7': '嚎',
  '15A8': '雷',
  '15A9': '水',
  '15AA': '炸弹',
  '15AB': '火',
  '15AC': '水圈',
  '15A5': '生伤',
  '15A6': '死伤',
  '154C': '未触发死超',
  '154D': '已触发死超',
  BBC: '一麻',
  BBD: '二麻',
  BBE: '三麻',
}
export function collect(p, k, x, t) {
  if (!p.encounter)
    Object.defineProperty(p, 'encounter', {
      value: {
        anchors: [],
        holes: [],
        numbers: [],
        signals: [],
        states: [],
        endpoints: [],
        p2aoe: [],
        p1aoe: [],
        pools: [],
        arrows: [],
      },
    })
  const a = p.encounter
  if (k === '261' && x[2] === 'Add' && x[x.indexOf('BNpcID') + 1] === '4C37') a.finalId = x[3]
  if (
    k === '261' &&
    x[3] === a.finalId &&
    x.includes('ModelStatus') &&
    x[x.indexOf('ModelStatus') + 1] === '0' &&
    p.phases.at(-1)[1] === 4
  ) {
    p.phases.push([t, 5])
    for (const boss of p.bosses) if (!boss.end && boss.id !== a.finalId) boss.end = t
  }
  const phase = p.phases.at(-1)[1]
  if (p.origin !== 'fflogs') collectRange(a,phase,k,x,t)
  collectFields(a, phase, k, x, t)
  if (phase === 1) collectP1(a, k, x, t)
  if (phase === 5) collectP5(a, k, x, t)
  // P1 & P4 shared ice cones (BA98/BA9B/BA9E), thunder lines (BA9F/BAA0/BAA1), and P1 cleave TB / statue / instant hits
  if (phase === 1 || phase === 4) {
    if (
      k === '20' &&
      x[2].startsWith('4') &&
      ['BA98', 'BA9B', 'BA9E', 'BA9F', 'BAA0', 'BAA1'].includes(x[4]) &&
      Number.isFinite(+x[9] + +x[10] + +x[12])
    ) {
      a.p1aoe.push({
        type: 'cast',
        t,
        skill: x[4],
        id: x[2],
        x: +x[9],
        y: +x[10],
        h: +x[12],
        dur: (+x[8] || 4.7) * 1000,
      })
    } else if (
      (k === '21' || k === '22') &&
      x[2].startsWith('4') &&
      [
        'BA98',
        'BA9B',
        'BA9E',
        'BA9F',
        'BAA0',
        'BAA1',
        'C403',
        'C4E1',
        'BAA8',
        'BAA7',
        'BAB6',
        'BAA2',
        'BAA3',
        'BAB0',
        'BAB1',
        'BAB2',
        'BAB3',
        'BAB4',
      ].includes(x[4])
    ) {
      a.p1aoe.push({
        type: 'hit',
        t,
        skill: x[4],
        id: x[2],
        sx: +x[40],
        sy: +x[41],
        h: +x[43],
        tx: +x[30],
        ty: +x[31],
        tgt: x[6],
      })
    } else if (
      phase === 1 &&
      k === '264' &&
      x[2]?.startsWith('4') &&
      ['BAA8', 'BAA7', 'BAB6', 'BAA2', 'BAA3', 'BAB0'].includes(x[3])
    ) {
      a.p1aoe.push({
        type: 'meta',
        t,
        skill: x[3],
        id: x[2],
        h: +x[9],
        tgt: x[10],
      })
    }
  }
  // P1 persistent ground objects: Gravity fields (1EC022) & Teleport arrows (1EC023)
  if (phase === 1 && k === '261' && x[3]?.startsWith('4')) {
    if (x[2] === 'Add') {
      const bidIdx = x.indexOf('BNpcID')
      const bid = bidIdx >= 0 ? x[bidIdx + 1] : ''
      if (bid === '1EC022' || bid === '1EC023') {
        const pxIdx = x.indexOf('PosX'),
          pyIdx = x.indexOf('PosY'),
          hIdx = x.indexOf('Heading')
        const px = pxIdx >= 0 ? +x[pxIdx + 1] : NaN,
          py = pyIdx >= 0 ? +x[pyIdx + 1] : NaN,
          h = hIdx >= 0 ? +x[hIdx + 1] : 0
        if (Number.isFinite(px + py)) {
          if (bid === '1EC022') a.pools.push({ id: x[3], x: px, y: py, start: t, end: null })
          // The same tile may have two Add lines at the same timestamp as ModelStatus changes.
          else if (!a.arrows.some(ar => ar.id === x[3] && ar.start === t))
            a.arrows.push({ id: x[3], x: px, y: py, h: Number.isFinite(h) ? h : 0, start: t, end: null })
        }
      }
    } else if (x[2] === 'Remove') {
      const pool = a.pools.findLast((q) => q.id === x[3] && !q.end)
      if (pool) pool.end = t
      const arrow = a.arrows.findLast((q) => q.id === x[3] && !q.end)
      if (arrow) arrow.end = t
    }
  }
  if (phase === 2) {
    collectP2(a, k, x, t)
    if (k === '20' && ['BACD', 'BACE'].includes(x[4]) && Number.isFinite(+x[9] + +x[10] + +x[12])) {
      a.p2aoe.push({
        type: 'cast',
        t,
        skill: x[4],
        id: x[2],
        x: +x[9],
        y: +x[10],
        h: +x[12],
        dur: (+x[8] || 3.7) * 1000,
      })
    } else if (
      (k === '21' || k === '22') &&
      x[2].startsWith('4') &&
      ['BACD', 'BACE', 'BADC', 'BADD', 'BAC0', 'BAC1', 'BAC2', 'BACF', 'C24C'].includes(x[4])
    ) {
      // Helpers are recycled. ACT 21/22 can still carry the previous tower's coordinates.
      const move = x[4] === 'BAC2' && a.p2Positions?.get(x[2])
      const origin = move && t >= move.t && t - move.t <= 500 && Number.isFinite(move.h)
        ? [move.sx, move.sy, move.h] : undefined
      a.p2aoe.push({
        type: 'hit',
        t,
        skill: x[4],
        id: x[2],
        origin,
        sx: +x[40],
        sy: +x[41],
        h: +x[43],
        tx: +x[30],
        ty: +x[31],
        tgt: x[6],
      })
    }
  }
  if (phase === 4) {
    collectCross(a, k, x, t)
    collectMagic(a, k, x, t)
  }
  if (phase === 3) {
    collectP3(a,k,x,t)
    // Giant Kefka faces the center. Reverse the heading to locate the rim octant.
    if (
      k === '20' &&
      ['BAE6', 'BAE7', 'BAEC', 'BAED'].includes(x[4]) &&
      x[12] &&
      Number.isFinite(+x[12])
    ) {
      const heading = (Math.round((+x[12] * 4) / Math.PI) * Math.PI) / 4
      // Allow precision loss in ACT 20 (two decimals), skip unrelated bearings.
      if (Math.abs(+x[12] - heading) > Math.PI / 180) return
      const prev = a.anchors.at(-1)
      if (prev) prev.end = Math.min(prev.end, t)
      a.anchors.push({ start: t, end: t + 38000, heading, id: x[2] })
    }
    const anchor = a.anchors.at(-1)
    if (
      anchor &&
      k === '261' &&
      x[3] === anchor.id &&
      x.includes('ModelStatus') &&
      +x[x.indexOf('ModelStatus') + 1] & 16384
    )
      anchor.end = Math.min(anchor.end, t)
    if (anchor && k === '20' && x[4] === 'BAEF') anchor.end = Math.min(anchor.end, t)
    if (k === '03' && (x[10] === '19512' || /^(黑洞|Black Hole)$/i.test(x[3]))) {
      a.holes.push({ id: x[2], x: +x[17], y: +x[18], start: t, links: [], hits: [] })
    }
    // ACT may emit only 261 Remove. Unlike 04 its actor ID is in field 3.
    const removed = k === '261' && x[2] === 'Remove'
    if (removed || k === '04' || k === '35' || ((k === '21' || k === '22') && x[4] === 'BAFC')) {
      const actor = removed ? x[3] : x[2]
      const h = a.holes.findLast((b) => b.id === actor && !b.end && b.start <= t)
      if (h) {
        if (removed || k === '04') h.end = t
        else if (k === '35' && x[8] === '0054') h.links.push([t, x[4]])
        else if (x[4] === 'BAFC') h.hits.push([t, x[6]])
      }
    }
    if (k === '27' && marks.includes(x[6]))
      a.numbers.push({ t, id: x[2], number: marks.indexOf(x[6]) + 1 })
  }
  if (k === '26' && (effects[x[2]] || (phase === 1 && ['503', '131E'].includes(x[2]))))
    a.states.push({ t, id: x[7], key: x[2], sec: +x[4] })
  if (k === '27' && phase === 4 && /^02A[3-6]$/.test(x[6])) a.signals.push([t, x[6]])
  if ((k === '21' || k === '22') && ['BB50', 'BB51'].includes(x[4])) a.endpoints.push([t, x[4]])
}
const labels = {
  C403: '毁荡',
  C4E1: '毁荡',
  BAA7: '连环环陷阱',
  BAAC: '重力弹',
  BABA: '传送',
  C572: '地震',
  BB03: '轰击',
  BAF0: '跺脚',
  BB11: '冰封',
  C394: '生者暗黑光',
  C395: '死者暗黑光',
  BB1A: '死亡波纹',
  BB1B: '死亡波纹',
  BB18: '死亡落雷',
  BB19: '死亡落雷',
  BB17: '死亡尖叫',
  BB16: '死亡尖叫',
  BB46: '星尘爆炎',
  BB47: '星尘冰封',
  BB48: '星尘暴雷',
  BB54: '神圣',
  BB35: '遗弃末世',
  BB36: '遗弃末世',
  BB39: '遗弃末狱',
  BB52: '核爆',
  BB53: '混沌核爆',
  BB55: '核爆扩散',
  BB56: '混沌神圣',
}
function group(rows, gap = 180) {
  const waves = []
  for (const row of rows.slice().sort((a, b) => a[0] - b[0])) {
    if (!waves.length || row[0] - waves.at(-1)[0][0] > gap) waves.push([])
    waves.at(-1).push(row)
  }
  return waves
}
const chinese = ['一', '二', '三', '四', '五', '六', '七', '八']
export function analyze(p, party, rules = defaults) {
  const a = p.encounter
  const events = [],
    holes = [],
    badges = []
  if (!a) return { events, holes, badges }
  const find = (id) => party.find((b) => b.id === id)
  const defense = /铁壁|死斗|神圣领域|行尸走肉|死而不僵|复生|超火流星|极致防御|暗影卫|弃明投暗|至黑之夜|献奉|干预|圣盾阵|血气|战栗|戮罪|星云|刚玉|勇猛|壁垒/
  const shield = (id,t) => [...new Set((find(id)?.buffs || [])
    .filter(([s,u,n])=>s<=t && t<u && defense.test(n)).map(b=>b[2]))].join('、')
  const job = (id) => find(id)?.job || '？'
  const list = (ids) => ids.map(job).join('、')
  const target = (row) => p.party[row[4]]?.id
  const hits = (...keys) => p.hits.filter((row) => keys.includes(row[1]))
  const entry = (t, title, detail = '', extra = {}) => events.push({ t, title, detail, ...extra })
  const badge = (id, start, end, label, timer = false, route = '') => {
    const role = find(id)?.role
    if (role) badges.push({ role, start, end, label, ...(timer ? { timer: true } : {}), ...(route ? {route} : {}) })
  }
  for (const [t, phase] of p.phases)
    entry(t, 'P' + phase, ['', '凯夫卡', '遗弃', '双目标', '大十字', '最终阶段'][phase], { phase })
  if (rules) checkP1(p, party, entry, badge)
  else for (const [t, skill, id] of a.p1Damage ?? [])
    if (find(id)) entry(t, skill + ' · 命中', job(id))
  checkP2(p, party, entry, badges, rules)
  for (const [id, name] of Object.entries(labels)) {
    const waves = group(hits(id))
    waves.forEach((rows, i) => {
      const ids = rows.map(target)
      entry(
        rows[0][0],
        name + (waves.length > 1 ? ' ' + (i + 1) : ''),
        ids.length > 4 ? ids.length + ' 次命中' : list(ids),
      )
    })
  }
  const sleep = a.states.filter((b) => ['503', '131E'].includes(b.key))
  for (const wave of group(
    sleep.map((b) => [b.t, b]),
    5000,
  )) {
    for (const [, b] of wave) badge(b.id, b.t, b.t + b.sec * 1000, b.key === '503' ? '混乱' : '睡眠')
    entry(
      wave[0][0],
      '传送 · 状态',
      '睡眠 ' +
        list(wave.filter((x) => x[1].key === '131E').map((x) => x[1].id)) +
        ' / 混乱 ' +
        list(wave.filter((x) => x[1].key === '503').map((x) => x[1].id)),
    )
  }
  const sets = group(
    a.holes.map((h) => [h.start, h]),
    1800,
  )
  checkP3(p, party, entry, badge, group, sets, rules)
  sets.forEach((set, i) => {
    const start = set[0][0],
      round = i + 1
    if (p.origin === 'fflogs')
      entry(
        Math.min(...set.map(([, h]) => h.visible)),
        '黑洞 ' + round + ' · 连线',
        set.length + ' 个有记录的来源',
      )
    else entry(set.at(-1)[0], '黑洞 ' + round + ' · 生成', set.length + ' 个实体')
    for (const [, h] of set) {
      const links = h.links.map(([t, id]) => [t, find(id)?.role]).filter((row) => row[1])
      const impacts = h.hits.map(([t, id]) => [t, find(id)?.role]).filter((row) => row[1])
      holes.push({
        x: h.x,
        y: h.y,
        start: h.visible ?? h.start,
        end: h.end ?? Math.min(p.end, h.start + 23000),
        links,
        impacts,
        round,
      })
    }
    const flashes = group(
      set.flatMap(([, h]) => h.hits.map(([t, id]) => [t, id, h.id])),
      p.origin === 'fflogs' ? 900 : 180,
    )
    flashes.forEach((wave, j) => {
      const t = wave[0][0]
      const counts = new Map()
      for (const [, id, hole] of wave) {
        if (!counts.has(id)) counts.set(id, new Set())
        counts.get(id).add(hole)
      }
      const actual = wave.map(([tt, id]) => {
        const state = a.states.find(b => b.id === id && ['154C', '154D'].includes(b.key) && Math.abs(b.t - tt) < 700)
        return job(id) + (state ? '·' + effects[state.key] : '')
      }).join('  ')
      const assessment = rules && assessLines({
        p, party, set, wave, round, step: j + 1, overrides: rules.holes, counts, job, actual,
      })
      entry(wave.at(-1)[0], '黑洞 ' + round + ' · 第' + (j + 1) + '次',
        assessment?.summary ?? actual, { since: start, ...assessment?.fields })
      for (const [id, sources] of counts)
        badge(id, t, t + 1050, sources.size > 1 ? '命中×' + sources.size : '命中')
    })
  })
  for (const b of a.states) {
    if (!['BBC', 'BBD', 'BBE', '154C', '154D'].includes(b.key)) continue
    const status = find(b.id)?.buffs.find((v) => v[0] === b.t && v[3].split('-')[0] === b.key)
    if (status) badge(b.id, b.t, Math.min(status[1], b.t + 155000), effects[b.key])
  }
  checkCross(p, party, entry, badge, rules)
  group(hits('BB14')).forEach((wave, i) => {
    const t = wave[0][0]
    const applied = badges.filter((b) => b.timer && Math.abs(b.start - t) < 1800)
    const detail = [...new Set(applied.map((b) => b.role))].map(
      (role) =>
        role +
        ' ' +
        applied
          .filter((b) => b.role === role)
          .map((b) => b.label)
          .join('、'),
    )
    entry(
      t,
      '大十字 ' + (i + 1),
      detail.length ? '新状态 ' + detail.length + ' 人 · 见队员标记' : wave.length + ' 次命中',
      { notes: detail.join('  ') },
    )
  })
  for (const wave of group(a.signals)) {
    const t = wave[0][0],
      spells = [
        ...new Set(
          p.casts.filter((v) => Math.abs(v[0] - t) < 1200 && /冰封|暴雷/.test(v[2])).map((v) => v[2]),
        ),
      ]
    if (spells.length) entry(t, '魔法读条', spells.join('、'))
  }
  group(a.endpoints, 5000).forEach((wave, i) => {
    const t = wave[0][0]
    entry(t, '癫狂交响曲 ' + (i + 1), '开始结算')
    for (const row of hits('BB56').filter((row) => row[0] >= t && row[0] < t + 11000)) {
      const id = target(row)
      entry(row[0], '交响曲 ' + (i + 1) + ' · 混沌神圣', job(id) + ' ' + shield(id, row[0]))
    }
  })
  group(hits('C653', 'C654', 'C655')).forEach((wave, i) => {
    const tanks = wave.filter((a) => a[1] === 'C653').map(target)
    entry(
      wave[0][0],
      '魔击 ' + (i + 1),
      tanks.map((id) => job(id) + ' ' + shield(id, wave[0][0])).join(' / ') || wave.length + ' 次命中',
    )
  })
  for (const [t, , name] of p.casts)
    if (
      ['三星', '遗弃末地', '混沌末世', '遗弃末点', '生死之境', '无之泛滥', '魔法储存', '魔法放出'].includes(name) &&
      !events.some((e) => e.title === name && Math.abs(e.t - t) < 3000)
    )
      entry(t, name, '开始读条')
  if (p.outcome === '完成') entry(p.end, '通关', p.deaths.length + ' 次阵亡', { clear: true })
  // Build UMAD arena background timeline: [time, key, fadeMs]
  const arenas = []
  const pushArena = (t, key, fade = 0) => {
    if (arenas.length && arenas.at(-1)[1] === key) return
    arenas.push([t, key, fade])
  }
  const phaseAt = (n) => p.phases.find((x) => x[1] === n)?.[0]
  const firstPhase = p.phases[0]?.[1] ?? 1
  if (firstPhase <= 1) {
    pushArena(p.start, 'P1_1', 0)
    const p2Start = phaseAt(2) ?? Infinity
    const p1Lights = group(hits('C622').filter((row) => row[0] < p2Start))
    if (p1Lights.length >= 2) pushArena(p1Lights[1][0][0], 'P1_2', 0)
  } else if (firstPhase === 2) {
    pushArena(p.start, 'P2_1', 0)
  } else if (firstPhase === 3 || firstPhase === 4) {
    pushArena(p.start, 'P3P4', 0)
  } else {
    pushArena(p.start, 'P5', 0)
  }
  const tP2 = phaseAt(2),
    tP3 = phaseAt(3),
    tP5 = phaseAt(5)
  if (tP2 != null) {
    if (tP2 > p.start) pushArena(tP2, 'P2_1', 1200)
    const p2End = tP3 ?? Infinity
    const p2Forsakens = group(hits('BABC').filter((row) => row[0] >= tP2 && row[0] < p2End))
    if (p2Forsakens.length >= 1) pushArena(p2Forsakens[0][0][0], 'P2_2', 0)
    const p2Return =
      p2Forsakens[1]?.[0]?.[0] ??
      group(hits('BABD').filter((row) => row[0] >= (p2Forsakens[0]?.[0]?.[0] ?? tP2) && row[0] < p2End))[0]?.[0]?.[0]
    if (p2Return != null) pushArena(p2Return, 'P2_1', 0)
  }
  if (tP3 != null && tP3 > p.start) pushArena(tP3, 'P3P4', 1200)
  if (tP5 != null && tP5 > p.start) pushArena(tP5, 'P5', 1200)
  arenas.sort((x, y) => x[0] - y[0])

  // UMAD P1/P4 shared & P2 AoE geometry (verified against sqpack CastType/Range & Fight 1-12 player safe spots)
  const aoes = fieldAoes(p)
  p3Impacts(p, aoes)
  kefkaAoes(a.p3, aoes)
  checkMagic(p, entry, group, aoes, rules)
  checkP5(p, party, entry, badges, group, aoes, rules)
  addRanges(p,aoes,group)
  const actToCanvas = (h) => Math.atan2(Math.cos(h), Math.sin(h))
  const p2raw = [...(a.p2aoe || []), ...triangleHits(a)]
  const p1raw = a.p1aoe || []
  const p2Hits = (skill) => p2raw.filter((r) => r.type === 'hit' && r.skill === skill)
  const p1Meta = (skill, id, t) =>
    p1raw.find((r) => r.type === 'meta' && r.skill === skill && r.id === id && Math.abs(r.t - t) <= 250)
  const round2 = (v) => Math.round(v * 100) / 100
  const partyPosAt = (member, t) => {
    const tr = member?.track
    if (!tr?.length) return null
    let i = 0,
      j = tr.length
    while (i < j) {
      const m = (i + j) >> 1
      if (tr[m][0] <= t) i = m + 1
      else j = m
    }
    const v = tr[i - 1] || tr[0]
    return v ? [v[1], v[2]] : null
  }

  // P1.1 重力弹黑泥重力场 (BNpcID=1EC022, 半径 5m 持续黑泥)
  for (const g of a.pools || []) {
    const end = g.end ?? Math.min(p.end, g.start + 45000)
    aoes.push({
      kind: 'circle',
      style: 'pool',
      start: g.start,
      hit: end,
      end,
      x: round2(g.x),
      y: round2(g.y),
      r: 5,
    })
  }

  // P1.2 唰啦啦传送地面箭头 (BNpcID=1EC023, 半径 2m 方向箭头)
  const owners = arrowOwners(a)
  for (const ar of a.arrows || []) {
    const ownerJob = find(owners.get(ar))?.job
    const end = ar.end ?? Math.min(p.end, ar.start + 22000)
    aoes.push({
      kind: 'arrow',
      ...(/^[\u4e00-\u9fff]$/.test(ownerJob) && { ownerJob }),
      start: ar.start,
      hit: end,
      end,
      x: round2(ar.x),
      y: round2(ar.y),
      r: 2,
      angle: round2(actToCanvas(ar.h)),
    })
  }

  // P1 & P4 共用：冰属性扇形 (扩大大冰封 BA98真 / BA9B假预兆 / BA9E假实击) & 雷属性直条 (劈啪啪暴雷 BA9F真 / BAA0假预兆 / BAA1假实击)
  // 优先采用匹配到的 21/22 命中坐标与朝向，避免 20 读条瞬间隐形助手残留上一轮旧坐标/旧朝向
  const p1HitsUsed = new Set()
  const p1HitList = p1raw.filter((r) => r.type === 'hit')
  for (const c of p1raw.filter((r) => r.type === 'cast')) {
    const hitIdx = p1HitList.findIndex(
      (r, idx) =>
        !p1HitsUsed.has(idx) &&
        r.skill === c.skill &&
        r.id === c.id &&
        r.t >= c.t &&
        r.t <= c.t + c.dur + 1500,
    )
    const hitRow = hitIdx >= 0 ? p1HitList[hitIdx] : null
    if (hitIdx >= 0) p1HitsUsed.add(hitIdx)
    const hit = hitRow?.t ?? c.t + c.dur
    const x = Number.isFinite(hitRow?.sx) ? hitRow.sx : c.x
    const y = Number.isFinite(hitRow?.sy) ? hitRow.sy : c.y
    const h = Number.isFinite(hitRow?.h) ? hitRow.h : c.h
    if (c.skill === 'BA98' || c.skill === 'BA9B' || c.skill === 'BA9E') {
      const base = {
        kind: 'cone',
        x: round2(x),
        y: round2(y),
        r: 40,
        spread: Math.PI / 2,
        angle: round2(actToCanvas(h)),
        color: '125, 211, 252',
        stroke: '232, 248, 255',
        flash: '186, 230, 253',
      }
      if (c.skill === 'BA98') aoes.push({ ...base, start: c.t, hit, end: hit + 460 })
      else if (c.skill === 'BA9B') aoes.push({ ...base, start: c.t, hit, end: hit, fake: 'warn' })
      else aoes.push({ ...base, start: hit, hit, end: hit + 480 })
    } else if (c.skill === 'BA9F' || c.skill === 'BAA0' || c.skill === 'BAA1') {
      const base = {
        kind: 'rect',
        x: round2(x),
        y: round2(y),
        len: 40,
        w: 10,
        centered: false,
        angle: round2(actToCanvas(h)),
        color: '168, 85, 247',
        stroke: '233, 213, 255',
        flash: '192, 132, 252',
      }
      if (c.skill === 'BA9F') aoes.push({ ...base, start: c.t, hit, end: hit + 460 })
      else if (c.skill === 'BAA0') aoes.push({ ...base, start: c.t, hit, end: hit, fake: 'warn' })
      else aoes.push({ ...base, start: hit, hit, end: hit + 480 })
    }
  }

  // P1.3 恶狠狠毁荡 (C403 一段 / C4E1 二段): 无预兆，仅命中时播放 120° 扇形死刑斩击特效
  for (const skill of ['C403', 'C4E1']) {
    for (const wave of group(
      p1raw.filter((r) => r.type === 'hit' && r.skill === skill).map((r) => [r.t, r]),
      300,
    )) {
      const r = wave[0][1]
      if (!Number.isFinite(r.sx + r.sy + r.h)) continue
      aoes.push({
        kind: 'cone',
        style: 'slash',
        start: r.t,
        hit: r.t,
        end: r.t + 580,
        x: round2(r.sx),
        y: round2(r.sy),
        r: 45,
        spread: (Math.PI * 2) / 3,
        angle: round2(actToCanvas(r.h)),
        color: '239, 68, 68',
        flash: '248, 113, 113',
      })
    }
  }

  // P1.4 波动炮 (BAA8): 从北侧场外 (100,65) 射来的 4 条 6m 宽直线激光，无预兆仅命中闪
  for (const wave of group(
    p1raw.filter((r) => r.type === 'hit' && r.skill === 'BAA8').map((r) => [r.t, r]),
    300,
  )) {
    const seen = new Set()
    for (const [, r] of wave) {
      if (seen.has(r.id)) continue
      seen.add(r.id)
      const meta = p1Meta('BAA8', r.id, r.t)
      const ang =
        meta && Number.isFinite(meta.h)
          ? actToCanvas(meta.h)
          : Number.isFinite(r.tx + r.ty)
            ? Math.atan2(r.ty - 65, r.tx - 100)
            : null
      if (ang == null) continue
      aoes.push({
        kind: 'rect',
        start: r.t,
        hit: r.t,
        end: r.t + 620,
        x: 100,
        y: 65,
        len: 100,
        w: 6,
        centered: false,
        angle: round2(ang),
        flash: '239, 68, 68',
        stroke: '254, 202, 202',
      })
    }
  }

  // P1.5 无预兆玩家为中心圆形判定（连环环陷阱 BAA7 6m / 睡魔的神气 BAB6 5m / 呼啦啦爆炎 BAA2 5m & BAA3 6m / 岩石弹 BAB0 5m）
  for (const [skill, rad, flash, stroke] of [
    ['BAA7', 6, '249, 115, 22', '254, 215, 170'],
    ['BAB6', 5, '167, 139, 250', '233, 213, 255'],
    ['BAA3', 6, '249, 115, 22', '254, 215, 170'],
    ['BAA2', 5, '239, 68, 68', '254, 202, 202'],
    ['BAB0', 5, '239, 68, 68', '254, 202, 202'],
  ]) {
    for (const wave of group(
      p1raw.filter((r) => r.type === 'hit' && r.skill === skill).map((r) => [r.t, r]),
      300,
    )) {
      const bySrc = new Map()
      for (const [, r] of wave) {
        if (!bySrc.has(r.id)) bySrc.set(r.id, [])
        bySrc.get(r.id).push(r)
      }
      for (const [srcId, rows] of bySrc) {
        const tHit = rows[0].t
        const meta = p1Meta(skill, srcId, tHit)
        let center = meta?.tgt ? partyPosAt(find(meta.tgt), tHit) : null
        if (!center && skill === 'BAA7') {
          // Fallback: find 13D6 buff holder nearest to hit centroid
          const valid = rows.filter((r) => Number.isFinite(r.tx + r.ty) && (r.tx || r.ty))
          const mx = valid.length ? valid.reduce((s, r) => s + r.tx, 0) / valid.length : NaN
          const my = valid.length ? valid.reduce((s, r) => s + r.ty, 0) / valid.length : NaN
          let bestD = Infinity
          for (const m of party) {
            if (!m.buffs.some((b) => b[3].split('-')[0] === '13D6' && b[0] <= tHit - 100 && tHit - 100 < b[1]))
              continue
            const pos = partyPosAt(m, tHit)
            if (!pos) continue
            const d = Number.isFinite(mx + my) ? Math.hypot(pos[0] - mx, pos[1] - my) : 0
            if (d < bestD) {
              bestD = d
              center = pos
            }
          }
        }
        if (!center) {
          const valid = rows.filter((r) => Number.isFinite(r.tx + r.ty) && (r.tx || r.ty))
          if (!valid.length) continue
          center = [
            valid.reduce((s, r) => s + r.tx, 0) / valid.length,
            valid.reduce((s, r) => s + r.ty, 0) / valid.length,
          ]
        }
        aoes.push({
          kind: 'circle',
          start: tHit,
          hit: tHit,
          end: tHit + 620,
          x: round2(center[0]),
          y: round2(center[1]),
          r: rad,
          flash,
          stroke,
        })
      }
    }
  }

  // Either swing can go to either side. Prefer the caster's horizontal heading, then the skill.
  for (const [skill, ang] of [
    ['BAB1', Math.PI],
    ['BAB2', 0],
  ]) {
    for (const wave of group(
      p1raw.filter((r) => r.type === 'hit' && r.skill === skill).map((r) => [r.t, r]),
      400,
    )) {
      const tHit = wave[0][0]
      const side = wave.find(([, r]) => Math.abs(Math.sin(r.h)) > 0.95)?.[1]
      aoes.push({
        kind: 'cone',
        start: tHit,
        hit: tHit,
        end: tHit + 620,
        x: 100,
        y: 100,
        r: 45,
        spread: Math.PI,
        angle: round2(side ? (Math.sin(side.h) < 0 ? Math.PI : 0) : ang),
        flash: '239, 68, 68',
        stroke: '254, 202, 202',
      })
    }
  }

  // P1.7 北侧神像面对/背对眼睛 (BAB3 圣母颂=金色带❓面对 / BAB4 懒惰的神气=紫色背对)，绘制在北侧场边
  for (const [skill, variant] of [
    ['BAB3', 'gold_q'],
    ['BAB4', 'purple'],
  ]) {
    for (const wave of group(
      p1raw.filter((r) => r.type === 'hit' && r.skill === skill).map((r) => [r.t, r]),
      500,
    )) {
      const tHit = wave[0][0]
      aoes.push({
        kind: 'eye',
        variant,
        start: tHit - 9900,
        hit: tHit,
        end: tHit + 620,
        x: 100,
        y: 82.4,
      })
    }
  }

  // 1. 破坏之翼 左/右半场刀 (BACD=左半场, BACE=右半场)
  for (const c of p2raw.filter((r) => r.type === 'cast' && (r.skill === 'BACD' || r.skill === 'BACE'))) {
    const hitRow = p2raw.find(
      (r) => r.type === 'hit' && r.skill === c.skill && r.id === c.id && r.t >= c.t && r.t <= c.t + c.dur + 1200,
    )
    const hit = hitRow?.t ?? c.t + c.dur
    const h = Number.isFinite(hitRow?.h) ? hitRow.h : c.h
    aoes.push({
      kind: 'cone',
      start: c.t,
      hit,
      x: round2(c.x),
      y: round2(c.y),
      r: 45,
      spread: Math.PI,
      angle: round2(actToCanvas(h) + (c.skill === 'BACE' ? Math.PI / 2 : -Math.PI / 2)),
    })
  }

  // 2. 消灭之脚 前/后半场刀 — 分别绘制本体与全部 3 个分身各自的准确位置(◇)与偏转角度
  for (const skill of ['BADC', 'BADD']) {
    for (const wave of group(
      p2Hits(skill).map((r) => [r.t, r]),
      500,
    )) {
      const seenCaster = new Set()
      const casters = []
      for (const [, r] of wave) {
        if (seenCaster.has(r.id) || !Number.isFinite(r.sx + r.sy + r.h)) continue
        seenCaster.add(r.id)
        casters.push(r)
      }
      const alpha = casters.length > 1 ? 0.36 : 1
      for (const r of casters) {
        aoes.push({
          kind: 'cone',
          start: r.t - 4700,
          hit: r.t,
          x: round2(r.sx),
          y: round2(r.sy),
          r: 45,
          spread: Math.PI,
          angle: round2(actToCanvas(r.h) + (skill === 'BADD' ? Math.PI : 0)),
          color: '239, 68, 68',
          alpha,
          marker: 'diamond',
        })
      }
    }
  }

  // 3. 咏唱危机·波动 (BAC2): 从持有扇形状态(13DE)的玩家身上发出，面朝最近其他玩家的 90° 扇形
  const hasConeBuff = (member, t) =>
    member.buffs.some((b) => b[3].split('-')[0] === '13DE' && b[0] <= t && t < b[1])
  for (const wave of group(
    p2Hits('BAC2').map((r) => [r.t, r]),
    350,
  )) {
    const emitted = new Set()
    const sources = new Set()
    for (const [, r] of wave) {
      if (sources.has(r.id)) continue
      if (r.origin) {
        const [x, y, h] = r.origin
        aoes.push({ kind: 'cone', skill: 'BAC2', start: r.t - 1200, hit: r.t,
          x: round2(x), y: round2(y), r: 40, spread: Math.PI / 2, angle: actToCanvas(h) })
        sources.add(r.id)
        continue
      }
      if (!Number.isFinite(r.tx + r.ty)) continue
      const tCheck = r.t - 150
      const coneHolders = party
        .map((m) => ({ m, pos: partyPosAt(m, r.t) }))
        .filter((x) => x.pos && hasConeBuff(x.m, tCheck))
      // Match emitter: prefer a 13DE holder right at r.sx,r.sy (waves 2+), else nearest 13DE holder to hit target (wave 1)
      let emitter = null
      if (Number.isFinite(r.sx + r.sy)) {
        const distance = x => Math.hypot(x.pos[0] - r.sx, x.pos[1] - r.sy)
        emitter = coneHolders.filter(x => !emitted.has(x.m.id) && distance(x) < 1.8)
          .sort((a,b) => distance(a) - distance(b))[0]
      }
      if (!emitter) {
        let bestD = Infinity
        for (const x of coneHolders) {
          if (x.m.id === r.tgt || emitted.has(x.m.id)) continue
          const d = Math.hypot(x.pos[0] - r.tx, x.pos[1] - r.ty)
          if (d < bestD) {
            bestD = d
            emitter = x
          }
        }
      }
      if (!emitter || emitted.has(emitter.m.id)) continue
      // Aim toward the nearest other player from the emitter at resolution time
      let nearest = null,
        nearD = Infinity
      for (const other of party) {
        if (other.id === emitter.m.id) continue
        const opos = partyPosAt(other, r.t)
        if (!opos) continue
        const d = Math.hypot(opos[0] - emitter.pos[0], opos[1] - emitter.pos[1])
        if (d < nearD) {
          nearD = d
          nearest = opos
        }
      }
      const aimX = nearest ? nearest[0] : r.tx,
        aimY = nearest ? nearest[1] : r.ty
      if (Math.hypot(aimX - emitter.pos[0], aimY - emitter.pos[1]) < 0.05) continue
      emitted.add(emitter.m.id)
      sources.add(r.id)
      aoes.push({
        kind: 'cone', skill: 'BAC2',
        start: r.t - 1200,
        hit: r.t,
        x: round2(emitter.pos[0]),
        y: round2(emitter.pos[1]),
        r: 40,
        spread: Math.PI / 2,
        angle: round2(Math.atan2(aimY - emitter.pos[1], aimX - emitter.pos[0])),
      })
    }
  }

  // 4. 咏唱危机·散碎 (BAC1, 5m 分散圆) & 破坏之翼双翼点名 (BACF, 7m 圆)
  for (const [skill, rad, lead] of [
    ['BAC1', 5, 1200],
    ['BACF', 7, 1600],
  ]) {
    for (const r of p2Hits(skill)) {
      if (skill === 'BACF' && a.wingTargets?.has(r.id) && a.wingTargets.get(r.id).id !== r.tgt) continue
      if (!Number.isFinite(r.tx + r.ty) || (r.tx === 0 && r.ty === 0)) continue
      aoes.push({
        kind: 'circle',
        start: r.t - lead,
        hit: r.t,
        x: round2(r.tx),
        y: round2(r.ty),
        r: rad,
      })
    }
  }

  // 5. 咏唱危机·驱动 (BAC0, 5m 分摊圆) & 终末双腕 (C24C, 5m 死刑圆)
  for (const [skill, rad, lead] of [
    ['BAC0', 5, 1200],
    ['C24C', 5, 2000],
  ]) {
    for (const wave of group(
      p2Hits(skill).map((r) => [r.t, r]),
      300,
    )) {
      const bySrc = new Map()
      for (const [, r] of wave) {
        if (!Number.isFinite(r.tx + r.ty) || (r.tx === 0 && r.ty === 0)) continue
        if (!bySrc.has(r.id)) bySrc.set(r.id, [])
        bySrc.get(r.id).push(r)
      }
      for (const rows of bySrc.values()) {
        const cx = rows.reduce((s, r) => s + r.tx, 0) / rows.length
        const cy = rows.reduce((s, r) => s + r.ty, 0) / rows.length
        aoes.push({
          kind: 'circle',
          start: rows[0].t - lead,
          hit: rows[0].t,
          x: round2(cx),
          y: round2(cy),
          r: rad,
        })
      }
    }
  }

  // 6. 异三角 (BAE0, 6m 圆形连爆)
  for (const wave of group(
    p2Hits('BAE0').map((r) => [r.t, r]),
    300,
  )) {
    const placed = []
    for (const [, r] of wave) {
      if (!Number.isFinite(r.sx + r.sy)) continue
      if (placed.some((q) => Math.hypot(q.x - r.sx, q.y - r.sy) < 0.8)) continue
      placed.push({ x: r.sx, y: r.sy })
      aoes.push({
        kind: 'circle',
        skill: 'BAE0',
        start: r.t - 2800,
        hit: r.t,
        x: round2(r.sx),
        y: round2(r.sy),
        r: 6,
      })
    }
  }
  aoes.sort((x, y) => x.start - y.start)

  return {
    events,
    holes,
    badges,
    arenas,
    aoes,
    towers: [...waveTowers(a, party, group), ...(p.towers ?? [])],
    anchors: a.anchors.map(({ start, end, heading }) => ({
      start,
      end: Math.min(end, p.phases.find((x) => x[1] === 4)?.[0] ?? p.end),
      heading,
    })),
  }
}
