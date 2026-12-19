import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Source } from '../source.mjs'
import { review } from '../core.mjs'
import { reportFight } from '../adapters/fflogs-fight.mjs'
import { bossOffset, collectP5, orderTowers } from '../plugins/UMAD/mechanics/umad-p5.mjs'
const kefka = { encounter: { finalId: '401' }, bosses: [
  { id: '401', track: [[10, 99.9923, 99.9923], [20, 100.1754, 99.443], [30, 99, 101]] },
  { id: '402', track: [[10, 100, 100]] },
] }
assert.equal(bossOffset(kefka, 9), '')
assert.equal(bossOffset(kefka, 19), 'BOSS 位于场中')
assert.equal(bossOffset(kefka, 20), 'BOSS 偏离场中 0.58 米（北偏东 17°）')
assert.equal(bossOffset(kefka, 31), 'BOSS 偏离场中 1.41 米（西南）')
assert.equal(bossOffset({}, 20), '')
assert.deepEqual(
  orderTowers([20, 140, 180, 340].map((angle, i) => ({ angle, element: '雷冰火雷'[i] })))
    .filter((a) => a.element === '雷')
    .map((a) => a.angle),
  [340, 20],
)
const a = {}
for (const flags of ['1', '1B', '0', '550003', '750005'])
  collectP5(a, '21', { 2: '400', 4: 'BB3D', 6: '100', 8: flags }, 100)
assert.equal(a.p5.hits.length, 2)
for (const file of process.argv.slice(2)) {
  const ff = file.endsWith('.json')
  let fights
  if (ff) fights = [reportFight(JSON.parse(fs.readFileSync(file)))]
  else {
    const s = new Source(file)
    s.read()
    fights = s.engine.history.filter((p) => p.phases.length === 5)
  }
  for (const p of fights) {
    const run = (encounter = p.encounter) => review({ ...p, encounter }, true, 'test-p5')
    const r = run()
    if (!ff && p.no === 12) {
      const sample = structuredClone(p.encounter)
      const fall = () => run(sample).events.filter(e => e.pitFall)
      const t = p.end - 15000
      const id = p.party[0].id
      assert.equal(fall().length, 0)
      collectP5(sample, '21', {4:'C61A',6:id}, t)
      collectP5(sample, '264', {3:'C61A',10:id}, t)
      collectP5(sample, '26', {2:'1418',7:p.party[1].id}, t+178)
      collectP5(sample, '26', {2:'1418',7:id}, t+3000)
      assert.equal(fall().length, 0)
      collectP5(sample, '26', {2:'1418',7:id}, t+178)
      collectP5(sample, '26', {2:'1418',7:id}, t+179)
      assert.equal(fall().length, 1)
      assert.ok(fall()[0].warn && fall()[0].t === t)
      const hint = (delay, actor = id, self = true) => {
        const moves = [{ id: actor, self, skill: '64EB', name: '深红旋风', t: t - delay }]
        return review({ ...p, moves, encounter: sample }, true, 'test-p5').text
      }
      assert.match(hint(711), /0\.71 秒前使用「深红旋风」/)
      assert.match(hint(1000), /1\.00 秒前/)
      assert.doesNotMatch(hint(1001), /深红旋风/)
      assert.doesNotMatch(hint(-1), /深红旋风/)
      assert.doesNotMatch(hint(300, p.party[1].id), /深红旋风/)
      assert.doesNotMatch(hint(300, id, false), /深红旋风/)
      const rows = [
        [t - 80, 107, 108, 0, 100, 100, 0, 1],
        [t, 108.62, 107.9, 0, 100, 100, 0, 4],
        [t, 107, 108, 0, 50, 100, 0, 1],
        [t + 80, 107, 108, 0, 50, 100, 0, 1],
      ]
      const party = p.party.map(a => a.id === id ? { ...a, track: rows } : a)
      const replay = review({ ...p, party, encounter: sample }, true, 'test-p5')
      const hit = replay.party.find(a => a.id === id).track.findLast(v => v[0] === t)
      assert.deepEqual(hit.slice(1, 3), [108.62, 107.9])
      assert.equal(hit[4], 50)
      assert.equal(rows[2][1], 107)
    }
    const choices = r.aoes.filter((a) => /^BB4[AB]$/.test(a.skill))
    assert.equal(choices.length, 2)
    assert.deepEqual(
      choices.map((a) => a.kind),
      ff ? ['donut', 'circle'] : p.no === 5 ? ['circle', 'circle'] : ['donut', 'donut'],
    )
    for (const a of choices) {
      assert.ok(a.hit - a.start > 4900 && a.hit - a.start < 5300 && a.end === a.hit + 550)
      assert.equal(a.kind === 'circle' ? a.r : a.rIn, 10)
      for (const b of r.party) {
        const v = b.track.findLast((v) => v[0] <= a.hit)
        if (!v?.[4]) continue
        const dist = Math.hypot(v[1] - a.x, v[2] - a.y)
        const hit = p.hits.some(
          (h) => h[1] === a.skill && p.party[h[4]].id === b.id && Math.abs(h[0] - a.hit) < 200,
        )
        assert.equal(dist <= a.r && dist >= a.rIn, hit, p.no + ' ' + b.role + ' ' + a.skill + ' ' + dist)
      }
    }
    const impacts = r.aoes.filter((a) => /^(BB55|C65[345])$/.test(a.skill))
    assert.ok(impacts.every((a) => a.start === a.hit && a.end === a.hit + 550))
    if (!ff) assert.ok(impacts.every((a) => !a.estimated))
    for (const e of r.events.filter((e) => /^(核爆扩散|魔击 )/.test(e.title))) {
      const radii = impacts
        .filter((a) => a.hit === e.t)
        .map((a) => a.r)
        .sort()
      assert.deepEqual(radii, e.title.startsWith('核爆扩散') ? [25] : [3, 5, 5])
    }
    if (p.outcome === '完成') {
      assert.equal(impacts.length, 32)
      assert.equal(impacts.filter((a) => a.skill === 'BB55').length, 2)
      for (const a of impacts)
        for (const member of r.party) {
          const v = member.track.reduce((prev, row) =>
            Math.abs(row[0] - a.hit) < Math.abs(prev[0] - a.hit) ? row : prev,
          )
          const received = p.hits.some(
            (h) => h[1] === a.skill && Math.abs(h[0] - a.hit) < 180 && p.party[h[4]].id === member.id,
          )
          assert.equal(Math.hypot(v[1] - a.x, v[2] - a.y) <= a.r, received)
        }
    }
    const stars = r.aoes.filter((a) => a.kind === 'stars')
    assert.equal(stars.length, 3)
    assert.ok(stars.every((a) => a.points.length === 4 && a.inactive.length === 5))
    assert.ok(!r.events.some((e) => e.warn && e.p5))
    assert.ok(!r.events.some((e) => /连续究极|混沌洪水|混沌涡旋/.test(e.title)))
    const tags = r.badges.filter((b) => b.p5)
    if (!ff && p.no === 1) {
      assert.ok(!tags.length && stars[1].points.every((b) => !b.count))
      assert.equal(r.events.filter((e) => e.p5 && e.detail.includes('跳过')).length, 5)
      continue
    }
    assert.equal(tags.length, 24)
    assert.ok(tags.every((b) => b.planned && b.planned === b.resolved))
    assert.equal(tags.filter((b) => b.label === '闲人' && b.planned.endsWith('右')).length, 6)
    if (p.outcome !== '完成') continue
    const first = stars[0].hit
    function changed(fn) {
      const encounter = structuredClone(p.encounter)
      const m = encounter.p5
      const twin = m.hits.filter((h) => h[1] === 'BB45' && Math.abs(h[0] - first) < 500)
      assert.equal(twin.length, 4)
      fn(m, twin)
      return run(encounter).events.filter((e) => e.p5)
    }
    const swap = changed((m, twin) => {
      const other = twin.find((v) => v[3] !== twin[0][3])
      ;[other[2], twin[0][2]] = [twin[0][2], other[2]]
    })
    assert.ok(swap.some((e) => !e.warn && e.detail.includes('换位')))
    const miss = changed((m, twin) => m.hits.splice(m.hits.indexOf(twin[0]), 1))
    assert.ok(miss.some((e) => e.warn && e.detail.includes('未踩塔')))
    const bad = changed((m, twin) => {
      const other = m.hits.find((h) => h[1] === (ff ? 'BB44' : 'BB43') && Math.abs(h[0] - first) < 500)
      const next = twin.find(
        (v) =>
          tags.find((b) => b.round === 1 && b.role === r.party.find((a) => a.id === v[2]).role).label ===
          (ff ? '冰易伤' : '火易伤'),
      )
      ;[next[2], other[2]] = [other[2], next[2]]
    })
    assert.ok(bad.some((e) => e.warn && e.detail.includes(ff ? '冰易伤踩冰塔' : '火易伤踩火塔')))
    const issues = changed((m) => {
      for (const k of ['BB4A', 'BB4B', 'C269', 'BB3D', 'BB3F', 'BB3F'])
        m.hits.push([first, k, p.party[0].id, m.hits.length])
    })
    for (const name of ['地震', '龙卷', '洪水', '地火', '混沌涡旋'])
      assert.ok(issues.some((e) => e.title === name && e.warn))
  }
  console.log(
    'PASS',
    ff ? 'FFLogs' : 'ACT',
    fights.length,
    '把 P5，三星分组、跳过、换位、缺人、同属性、涡旋与地火',
  )
}
