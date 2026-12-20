import assert from 'node:assert/strict'
import fs from 'node:fs'
import { indexMechanics, restoreObjects, tower } from '../plugins/UMAD/fflogs-fields.mjs'
import { reportFight } from '../adapters/fflogs-fight.mjs'
import { fieldAoes } from '../plugins/UMAD/mechanics/element-fields.mjs'
import { review } from '../core.mjs'

const a = { type: 'begincast', sourceID: 1, abilityGameID: 0xc183, timestamp: 10, duration: 1200 }
const b = { ...a, sourceID: 2 }
const end = { ...b, type: 'cast', timestamp: 1480 }
const changed = { ...end, sourceID: 3 }
const late = { ...a, timestamp: 6500 }
const hit = { abilityGameID: 0xbabe, type: 'calculateddamage', targetID: 7, packetID: 11 }
const { completions, members } = indexMechanics([
  a,
  b,
  end,
  changed,
  late,
  hit,
  { ...hit, type: 'damage' },
])
assert.equal(completions.get(b), end)
assert.equal(completions.get(a), changed)
assert.ok(!completions.has(late))
const p = {
  origin: 'fflogs',
  phases: [[0, 2]],
  party: [{ id: '7' }],
  towers: [],
  encounter: {},
  bosses: [],
  end: 30000,
}
const e = { packetID: 11, sourceResources: { x: 10000, y: 9200 }, timestamp: 15000 }
tower(p, e, members, '4:1', 'BABE')
assert.deepEqual(p.towers[0].members, [0])
assert.equal(p.towers[0].count, 1)
tower(p, { ...e, packetID: null, timestamp: 25000 }, members, '4:1', 'BABE')
assert.equal(p.towers[1].count, undefined)
const gem = { skill: 'BAF4', x: 90.1, y: 90.1, t: 5000 }
restoreObjects(p, {
  teleports: [],
  pools: [],
  birth: 1000,
  gems: [gem, { ...gem, skill: 'BAF5' }, { ...gem, x: 100, skill: 'BAF8' }],
})
assert.equal(p.encounter.crystals.length, 1)
const lane = { actor: '4:2', x: 80, y: 90, h: Math.PI / 4, t: 1000, skill: 'BB3C' }
p.encounter.fieldEvents = [
  { ...lane, cast: true },
  { ...lane, t: 5000 },
  { ...lane, t: 5610, skill: 'BB3D' },
]
const tiles = fieldAoes(p).filter((v) => v.style === 'exaflare')
assert.equal(tiles.length, 7)
assert.deepEqual([tiles[1].x, tiles[1].y, tiles[1].hit], [85, 95, 5610])
assert.equal(tiles.filter((v) => v.hit <= v.end).length, 2)
console.log('PASS FFLogs 换源、重复受击、未知人数、水晶坐标冲突、地火旧坐标及中断')

// Optional full report exports, including both clean kills and early wipes.
for (const file of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'))
  const r = review(reportFight(d), true, 'test')
  const warnings = r.events.filter((e) => e.towerWave && e.warn)
  assert.ok(warnings.length <= 1)
  if (d.fight.kill) {
    assert.equal(r.chapters.length, 24)
    assert.equal(r.towers.filter(b => b.skill !== 'BAAA').length, 16)
    assert.equal(r.towers.filter(b => b.skill === 'BAAA' && b.required === 1).length, 4)
    assert.equal(r.events.filter((e) => e.towerWave && e.plan).length, 8)
    assert.equal(r.aoes.filter((e) => e.skill === 'BAC2').length, 12)
    for (const [key, n] of Object.entries({ arrow: 16, pool: 8, flood: 16, exaflare: 84 })) {
      const rows = r.aoes.filter((e) => (e.style || e.kind) === key)
      assert.equal(rows.length, n, key)
      assert.ok(rows.every((e) => Number.isFinite(e.x + e.y)))
      if (key === 'exaflare') {
        assert.equal(new Set(rows.map((e) => e.lane)).size, 12)
        assert.ok(rows.every((e) => e.hit < e.end))
      }
      if (key === 'flood') {
        const points = (k) =>
          rows
            .filter((e) => e.skill === k)
            .map((e) => [e.x, e.y])
            .sort()
        assert.equal(points('C183').length, 8)
        assert.deepEqual(points('C183'), points('C269'))
      }
    }
  }
  console.log(
    'PASS',
    d.fight.kill ? '通关' : '未通关',
    r.chapters.length,
    '节点',
    warnings.map((e) => e.correction),
  )
}
