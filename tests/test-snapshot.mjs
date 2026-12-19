import assert from 'node:assert/strict'
import { selectSnapshot, review } from '../core.mjs'
import umad from '../plugins/UMAD/mechanics/umad.mjs'
import { Source } from '../source.mjs'
import { clip } from '../replay.mjs'

const wipe = {
  outcome: '团灭',
  start: 0,
  end: 60000,
  phases: [[0, 2]],
  deaths: [1000, 32000, 32000, 33000, 41000, 42000, 42000, 58000].map((t) => ({
    t,
    detail: '环境伤害',
  })),
}
const events = [29000, 39000].map((t) => ({ t, towerWave: true, warn: true }))
const { focus, death } = selectSnapshot(wipe, events)
assert.equal(death.t, 32000)
assert.equal(focus.t, 29000)
const p = { start: 0, casts: [], phases: [[0, 2]], towers: [], hits: [], end: 30000 }
const send = (k, x, t) => umad.event(p, k, x, t)
send('257', { 3: '00020001', 4: '01' }, 1000)
send('257', { 3: '00020001', 4: '01' }, 1000)
send('21', { 2: '4001', 4: 'BABE', 40: 100, 41: 92 }, 11150)
send('21', { 2: '4002', 4: 'BABE', 40: 108, 41: 100 }, 11151)
send('22', { 2: '4002', 4: 'BABF', 40: 108, 41: 100 }, 12221)
assert.equal(p.towers.length, 2)
assert.equal(p.towers[1].burst, true)
assert.equal(umad.review(p).find((e) => e.towerWave).t, 11151)
assert.equal(umad.chapters(p, umad.review(p), [], [])[0].label, '第1轮塔')
console.log('PASS 连续阵亡、同轮错帧、缺塔补位、空塔跳转')

{
  const party = ['MT', 'ST', 'D1', 'D2'].map((role, i) => ({ role, id: '1' + i, job: '战骑忍舞'[i] }))
  const badges = party.map((a) => ({
    p2: true,
    start: 0,
    end: 12000,
    role: a.role,
    action: '踩塔',
    group: 'A',
    round: 3,
  }))
  p.party = party
  for (const x of [100, 108]) {
    const n = x === 100 ? 3 : 1
    for (let i = 0; i < n; i++)
      send(
        '22',
        {
          2: '4001',
          4: 'BABE',
          6: party[x === 100 ? i : 3].id,
          40: x,
          41: x === 100 ? 92 : 100,
          46: String(n),
        },
        11150,
      )
  }
  const wave = () => umad.review(p, party, badges).find((e) => e.towerWave)
  assert.ok(!wave().actual.includes('多踩'))
  send('22', { 2: '4001', 4: 'BABF', 40: 100, 41: 92 }, 12220)
  assert.match(wave().actual, /北塔 多踩3\/2 MT·战、ST·骑、D1·忍.*东塔 少踩1\/2 D2·舞/)
  assert.equal(wave().title, '第3轮塔')
  assert.ok(wave().plan.startsWith('A组'))
  console.log('PASS 双塔逐塔统计和参考分组')
}

{
  const party = ['ST', 'H2', 'D1', 'D3'].map((role, i) => ({
    role,
    id: '1' + i,
    job: '骑学忍舞'[i],
    track: [[1000, i === 0 ? 108 : 104, i === 0 ? 97 : 91]],
  }))
  const tower = (x, y, end, members, burst = false) => ({
    x,
    y,
    end,
    start: end - 10000,
    members,
    count: members.length,
    resolved: true,
    burst,
  })
  const north = tower(100, 92, 11000, [0, 2, 3], true)
  const east = tower(108, 100, 11000, [1], true)
  const prior = tower(105.66, 94.34, 1000, [0, 3])
  const fight = {
    party,
    hits: [],
    end: 25000,
    towers: [
      prior,
      tower(105.66, 105.66, 1000, [1, 2]),
      north,
      east,
      tower(100, 92, 22000, [], true),
      tower(108, 100, 22000, [], true),
    ],
  }
  const tags = (round, start, labels) =>
    party.map((a, i) => ({
      p2: true,
      role: a.role,
      group: 'A',
      action: '踩塔',
      start,
      end: start + 8000,
      round,
      label: labels[i],
    }))
  const odd = ['分摊', '扇形', '分散', '分摊']
  const badges = [...tags(2, 0, ['分散', '扇形', '扇形', '分散']), ...tags(3, 9000, odd)]
  const waves = () => umad.review(fight, party, badges).filter((e) => e.towerWave)
  assert.equal(waves()[1].correction, 'ST·骑 踩了北塔，应去东塔')
  assert.ok(waves()[2].afterBurst && !waves()[2].warn)
  north.burst = east.burst = false
  assert.equal(waves()[1].correction, '')
  north.burst = east.burst = true
  party[0].track = []
  assert.equal(waves()[1].correction, '')
  prior.members = [0, 1]
  fight.towers[1].members = [2, 3]
  assert.equal(waves()[1].correction, 'D3·舞 踩了北塔，应去东塔')
  fight.towers = [north, east]
  assert.equal(umad.review(fight, party, tags(1, 9000, odd))[0].correction, 'ST·骑 踩了北塔，应去东塔')
  console.log('PASS 首轮搭档、同塔与异塔左右、记录缺失、正常换位、首次炸塔后跳过')
}

if (process.argv[2]) {
  const s = new Source(process.argv[2])
  s.read()
  let cones = 0,
    towers = 0,
    waves = 0
  for (const fight of s.engine.history.filter((p) => p.mod === 'umad' && p.towers.length)) {
    const r = review(fight, true, 'snapshot-test')
    const full = clip(r, true)
    const hits = fight.encounter.p2aoe.filter((a) => a.skill === 'BAC2')
    const drawn = full.aoes.filter((a) => a.skill === 'BAC2')
    for (const h of hits.filter((h) => h.origin)) {
      const [x, y, heading] = h.origin
      assert.ok(
        drawn.some(
          (a) =>
            Math.abs(a.hit - h.t) < 350 &&
            Math.hypot(x - a.x, y - a.y) < 0.02 &&
            Math.abs(a.angle - Math.atan2(Math.cos(heading), Math.sin(heading))) < 0.001,
        ),
      )
    }
    assert.equal(drawn.length, new Set(hits.map((h) => h.id + '-' + h.t)).size)
    const resolved = full.towers.filter((b) => b.resolved)
    const rounds = full.events.filter((e) => e.towerWave)
    assert.equal(full.chapters.filter((c) => c.phase === 2).length, rounds.length)
    for (const b of resolved) assert.ok(rounds.some((e) => Math.abs(e.t - b.end) < 500))
    cones += drawn.length
    towers += resolved.length
    waves += rounds.length
  }
  console.log('PASS ACT → HTML', { cones, towers, waves })
}
