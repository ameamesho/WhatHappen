import assert from 'node:assert/strict'
import { Source } from '../source.mjs'
import { review } from '../core.mjs'
import { collectFields, fieldAoes } from '../plugins/UMAD/mechanics/element-fields.mjs'

const encounter = {}
const p = {
  encounter,
  phases: [
    [0, 3],
    [2000, 4],
    [3000, 5],
  ],
  end: 16000,
}
const log = (t, k, ...data) => collectFields(encounter, t < 2000 ? 3 : 5, k, [k, t, ...data], t)
for (const [i, id] of ['1EC03A', '1EC03B', '1EC03C'].entries())
  log(100, '261', 'Add', 'a' + i, 'BNpcID', id, 'PosX', 90, 'PosY', 90)
log(600, '261', 'Remove', 'a1')
log(1000, '261', 'Remove', 'a0')
assert.deepEqual(
  fieldAoes(p).map((a) => [a.element, a.end]),
  [
    ['fire', 1000],
    ['water', 600],
    ['wind', 2000],
  ],
)
log(4000, '263', '400', 'BB3C', 85, 80, 0, 0.785)
const incomplete = fieldAoes({ ...p, end: 5000 }).filter((a) => a.style === 'exaflare')
assert.equal(incomplete.length, 7)
assert.ok(incomplete.every((a) => a.end < a.hit))
log(8000, '21', '400', '', 'BB3C')
log(8000, '264', '400', 'BB3C')
log(8510, '271', '401', 0, 0, 0, 90, 85)
log(8600, '22', '401', '', 'BB3D')
log(8600, '264', '401', 'BB3D')
const tiles = fieldAoes(p).filter((a) => a.style === 'exaflare')
assert.equal(tiles.length, 7)
assert.equal(tiles.filter((a) => a.hit <= a.end).length, 2)
assert.ok(tiles.every((a) => a.wave === 1 && a.lane === 0 && a.firstHit === 8000))
const remaining = (t) => tiles.filter((a) => a.start <= t && a.hit > t).length
assert.deepEqual([3999, 4000, 8000, 8600, 4000].map(remaining), [0, 7, 6, 5, 7])
log(9000, '263', '402', 'C183', 89.372, 82.292, 0, 0.785)
log(10473, '264', '402', 'C183')
log(15000, '264', '403', 'C269')
const lanes = fieldAoes(p).filter((a) => a.style === 'flood')
assert.equal(lanes.length, 2)
assert.equal(lanes[1].x, lanes[0].x)
assert.ok(Math.abs(lanes[0].x - 103.535) < 0.05)
assert.equal(lanes[0].end, 10472)
assert.equal(lanes[1].hit, 15000)
console.log('PASS crystal lifetimes, partial logs, seek, deduplication and flood fallback')
const floor = { encounter: {}, phases: [[0, 5]], end: 20000 }
const send = (t, k, ...args) => collectFields(floor.encounter, 5, k, [k, t, ...args], t)
const pits = () => fieldAoes(floor).filter((a) => a.style === 'abyss')
send(1000, '263', '401', 'BB37', 86.473, 113.481)
send(1000, '263', '402', 'BB37', 99.992, 99.992)
send(1000, '263', '403', 'BB38', 92.973, 106.737)
send(2922, '257', '800375D2', '00200010', '1D')
assert.equal(pits().length, 0)
send(5960, '264', '401', 'BB37')
send(5960, '21', '401', '', 'BB37')
send(5960, '264', '402', 'BB37')
assert.deepEqual(
  pits().map((a) => a.start),
  [6540, 6540],
)
send(6543, '257', '800375D2', '00200010', '14')
send(6543, '257', '800375D2', '00200010', '1C')
send(9100, '263', '401', 'BB37', 86.473, 86.473)
assert.deepEqual(
  pits().map((a) => [a.x, a.y, a.start, a.end]),
  [
    [86.5, 113.5, 6543, 20000],
    [100, 100, 6543, 20000],
  ],
)
send(14060, '264', '401', 'BB37')
assert.equal(pits().length, 3)
send(15800, 'ff-field', '4:1:2', 'BB37')
collectFields(
  floor.encounter,
  5,
  'ff-field',
  { 2: '4:1:3', 3: 'BB37', cast: false, x: 113.5, y: 100 },
  16100,
)
assert.equal(pits().length, 4)
assert.ok(pits().every(a => a.r === 8 && a.innerRadius === 6))
console.log('PASS BB37 opening, interrupted cast, bait exclusion, helper reuse and FFLogs fallback')
for (const file of process.argv.slice(2)) {
  const source = new Source(file)
  source.read()
  const counts = { crystals: 0, lanes: 0, tiles: 0, pits: 0 }
  for (const pull of source.engine.history.filter((p) => p.phases.length >= 3)) {
    const { aoes } = review(pull, true, 'test')
    const openings = aoes.filter((a) => a.style === 'abyss')
    counts.pits += openings.length
    assert.equal(new Set(openings.map((a) => a.x + ',' + a.y)).size, openings.length)
    for (const a of openings) assert.ok(a.start <= a.end && a.end === pull.end)
    if (pull.encounter.pitChanges?.length === 8) {
      assert.equal(openings.length, 8)
      for (const a of openings) assert.ok(pull.encounter.pitChanges.includes(a.start))
    }
    const crystals = aoes.filter((a) => a.kind === 'crystal')
    const floods = aoes.filter((a) => a.skill === 'C269')
    const fire = aoes.filter((a) => a.style === 'exaflare')
    for (const c of crystals) assert.ok(c.start < c.end && c.end <= pull.end)
    for (const f of floods) {
      assert.ok(
        aoes.some(
          (a) =>
            a.skill === 'C183' &&
            Math.abs(f.hit - a.start - 6000) < 350 &&
            Math.hypot(f.x - a.x, f.y - a.y) < 0.1 &&
            Math.cos(a.angle - f.angle) > 0.99,
        ),
      )
    }
    for (const t of fire) {
      assert.ok(t.end >= t.hit || t.hit > pull.end)
      assert.equal(t.r, 6)
      assert.ok(t.start < t.hit)
    }
    counts.crystals += crystals.length
    counts.lanes += floods.length
    counts.tiles += fire.length
  }
  assert.ok(counts.crystals && counts.lanes)
  console.log('PASS ACT', counts)
}
