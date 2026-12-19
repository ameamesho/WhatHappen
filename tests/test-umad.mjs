import assert from 'node:assert/strict'
import { Source } from '../source.mjs'
import { review, recorded, jobs } from '../core.mjs'
import { clip } from '../replay.mjs'
if (!process.argv[2]) throw Error('请指定 12 把绝妖星基准日志')
const source = new Source(process.argv[2])
source.read()
const history = source.engine.history
assert.equal(history.length, 12)
assert.ok(history.slice(0, -1).every((p) => p.outcome === '团灭'))
const wipe = review(history[2], true)
assert.ok(wipe.events.some((e) => e.t === wipe.at && e.warn && e.detail.includes('重复命中 僧 ×2')))
assert.equal(jobs[0x14], '僧')
assert.equal(jobs[0x22], '盘')
assert.match(wipe.text, /僧 阵亡/)
const second = wipe.events.find((e) => e.title === '黑洞 2 · 第2次')
assert.ok(second.lines[0].mismatch)
assert.equal(second.lines[0].direction, '北')
assert.match(second.lines[0].got, /骑（无头标，推断为锁链3）/)
assert.deepEqual(second.lines[0].extra, ['僧'])
const west = wipe.events.find((e) => e.t === wipe.at && e.lines).lines[2]
assert.ok(west.mismatch && west.inferred && west.confirmed)
assert.equal(west.direction, '西')
assert.equal(west.got, '锁链1·僧')
assert.ok(clip(wipe).from < second.since)
// Real P4 records plus deliberately altered copies for misposition and missing evidence.
for (const no of [1, 4, 5, 12]) {
  const cross = review(history[no - 1], true).events.filter((e) => e.cross)
  assert.equal(cross.length, 3)
  assert.ok(cross.every((e) => !e.warn && e.checks.length === 8 && !e.checks.some((q) => q.wrong)))
  assert.ok(cross.slice(1).every((e) => e.detail.includes('1/1/3/3') && e.checks.every((v) => v.known)))
}
for (const [no, pattern] of [
  [6, /僧 静剑应停/],
  [7, /骑 月环应留中.*命中×8/],
]) {
  const q = review(history[no - 1], true)
  assert.match(q.text, pattern)
  assert.equal(q.events.filter((e) => e.cross && e.warn).length, 1)
  assert.ok(
    q.events.some(
      (e) => e.title === '石化' && e.afterDeath && !e.warn && e.detail.includes('同期眼点名'),
    ),
  )
}
const clear = history.at(-1)
const bars = clear.bossHealth
assert.deepEqual(bars.map(b => b.phase), [1, 2, 3, 3, 4, 5])
assert.deepEqual(bars.filter(b => b.phase === 3).sort((a, b) => a.order - b.order).map(b => b.name),
  ['艾克斯迪司', '卡奥斯'])
assert.equal(bars.at(-1).track.at(-1)[1], 0)
const short = clip(review(clear, true))
assert.ok(short.bossHealth.some(b => b.phase === 5 && b.track[0][0] <= short.from))
assert.equal(review(clear, true).party.map(a => a.job).join(''), '暗骑白学镰蝰诗召')
const timers = review(clear, true).badges.filter((b) => b.timer)
assert.equal(timers.length, 28)
const st = timers.filter((b) => b.role === 'ST').sort((a, b) => a.start - b.start)
assert.deepEqual(
  st.map((b) => b.label),
  ['假水·长', '真眼·长', '静剑·长', '蓝'],
)
const at = st[3].end
assert.equal(timers.filter((b) => b.start <= at && b.end > at).length, 20)
assert.equal(timers.filter((b) => b.start < at && b.end >= at).length, 28)
assert.equal(timers.filter((b) => b.start <= at + 11000 && b.end > at + 11000).length, 12)
const sixth = review(history[5], true)
const monk = sixth.party.find((a) => a.job === '僧')
const early = sixth.badges.find(
  (b) => b.timer && b.role === monk.role && b.label.includes('眼'),
)
assert.ok(early.end - early.start < 55000)
const simulate = (change) => {
  const encounter = structuredClone(clear.encounter)
  change(encounter.cross)
  return review({ ...clear, encounter }, true).events.filter((e) => e.cross && e.warn)
}
assert.match(
  simulate((c) => {
    const h = c.hits.find((x) => x.key === 'BB1B' && x.x > 105)
    h.x = 89
    h.y = 100
  })[0].detail,
  /假水·静 应去B分散，实际D/,
)
assert.match(
  simulate((c) => {
    c.hits.find((h) => h.key === 'C394').key = 'C395'
  })[0].detail,
  /应去生侧，实际死侧/,
)
assert.deepEqual(
  simulate((c) => {
    c.masks = []
    const h = c.hits.find((x) => x.key === 'BB1B' && x.x > 105)
    h.x = 89
  }),
  [],
)
const third = history[2]
const twoMissing = review(
  { ...third, encounter: third.encounter, signs: third.signs.filter((s) => s.n !== 0) },
  true,
)
const missingLine = twoMissing.events.find((e) => e.title === '黑洞 3 · 第1次').lines[2]
assert.ok(
  missingLine.unknown && !missingLine.inferred && !missingLine.expectedRole && !missingLine.mismatch,
)
assert.ok(!twoMissing.events.some((e) => e.lines?.some((l) => l.summary.includes('推断为'))))
for (const no of [1, 4, 5, 6, 7, 12]) {
  const ticks = review(history[no - 1], true).events.filter((e) => e.lines)
  assert.equal(ticks.length, 10)
  assert.equal(ticks.flatMap((e) => e.lines).length, 24)
  assert.ok(ticks.every((e) => !e.warn && !e.reason && e.lines.every((l) => !l.unknown)))
}
const bearings = Array(8).fill(0)
for (const pull of history) {
  const latest = new Map()
  for (const line of recorded(pull)) {
    const x = line.split('|')
    if (x[0] === '261' && x.includes('Heading')) latest.set(x[3], +x[x.indexOf('Heading') + 1])
    if (x[0] !== '20' || !['BAE6', 'BAE7', 'BAEC', 'BAED'].includes(x[4])) continue
    const octant = Math.round((+x[12] * 4) / Math.PI)
    for (const angle of [+x[12], latest.get(x[2])]) {
      const diff = angle - (octant * Math.PI) / 4
      assert.ok(Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) < 0.005)
    }
    bearings[(8 - octant) % 8]++
  }
}
assert.deepEqual(bearings, [4, 4, 5, 5, 3, 3, 4, 5])
const fight = history.at(-1)
const r = review(fight, true)
assert.equal(r.outcome, '完成')
assert.equal(r.deaths.length, 0)
assert.equal(r.end - r.start, 1104365)
assert.deepEqual(
  r.phases.map((x) => x[1]),
  [1, 2, 3, 4, 5],
)
assert.equal(r.signs.length, 42)
assert.deepEqual(
  r.anchors.map((a) => Math.round((a.heading * 4) / Math.PI)),
  [2, 1, -2, -1, -1],
)
assert.equal(clip(wipe).anchors.find((a) => a.start <= wipe.at && a.end > wipe.at).heading, 0)
assert.deepEqual(
  clip(wipe)
    .signs.filter((s) => s.start <= wipe.at && s.end > wipe.at)
    .map((s) => s.n)
    .sort(),
  // Pull 3 has no Add for Bind 3. Never synthesize the missing marker.
  [0, 1, 2, 5, 6, 8, 9],
)
const count = (pattern) => r.events.filter((e) => pattern.test(e.title)).length
assert.equal(count(/^暴雷 .*段$/), 10)
assert.equal(count(/^麻将 .*究极冲击波/), 8)
assert.equal(count(/^大十字 /), 3)
assert.equal(count(/^癫狂交响曲 /), 2)
assert.equal(count(/^魔击 /), 10)
assert.equal(r.holes.length, 44)
assert.equal(r.holes.flatMap((h) => h.links).length, 30)
assert.equal(r.holes.flatMap((h) => h.impacts).length, 24)
for (const e of r.events.filter((e) => /^黑洞 .*生成/.test(e.title))) {
  assert.equal(r.holes.filter((h) => h.start <= e.t && e.t <= h.end).length, 11)
}
for (const pull of history) {
  const v = review(pull, true)
  const full = clip(v, true)
  assert.equal(full.from, pull.start)
  assert.ok(clip(v).from <= v.at)
  const data = JSON.stringify(full)
  for (const a of pull.party) {
    assert.ok(!data.includes('"' + a.name + '"') && !data.includes(a.id), '匿名数据异常 #' + pull.no)
  }
}
console.log('PASS 12 把分段、5 阶段、麻将、暴雷、黑洞、大十字、魔击、交响曲及匿名数据')
