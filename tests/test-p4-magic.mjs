import assert from 'node:assert/strict'
import fs from 'node:fs'
import { Source } from '../source.mjs'
import { review } from '../core.mjs'
import { collectMagic, reportMagicHits } from '../plugins/UMAD/mechanics/umad-p4.mjs'
import { reportFight } from '../adapters/fflogs-fight.mjs'
const a = {}
const hit = (key, flags, t) => collectMagic(a, '22', { 2: '4001', 4: key, 6: '1001', 8: flags }, t)
collectMagic(a, '20', { 2: '4001', 4: 'BAA5', 8: 6.7 }, 0)
hit('BA9B', '1B', 100)
hit('BAA0', '250003', 150)
hit('BA9F', '1', 200)
hit('BAA1', '750003', 11500)
hit('BAA1', '750003', 11500)
hit('BA98', '750005', 11500)
const labels = []
reportMagicHits(
  a,
  new Map([['1001', {}]]),
  () => 'ST·骑',
  (t, title, detail) => labels.push(title + ' ' + detail),
  () => {},
)
assert.deepEqual(labels, ['储存魔法 · 劈啪啪暴雷 ST·骑 命中', '储存魔法 · 扩大大冰封 ST·骑 命中'])
const pulls = []
for (const file of process.argv.slice(2)) {
  if (file.endsWith('.json')) pulls.push(reportFight(JSON.parse(fs.readFileSync(file))))
  else {
    const s = new Source(file)
    s.read()
    pulls.push(...s.engine.history.filter((p) => p.phases.length >= 4))
  }
}
for (const p of pulls) {
  const r = review(p, true, 'magic-test')
  const pot = r.aoes.filter((a) => a.side)
  assert.deepEqual(
    pot.map((a) => a.side),
    ['生侧', '死侧'],
  )
  for (const h of p.encounter.cross.hits.filter(
    (h) => ['C394', 'C395'].includes(h.key) && p.party.some((a) => a.id === h.id),
  )) {
    const side = pot[h.key === 'C394' ? 0 : 1]
    assert.ok((h.x - 100) * Math.cos(side.angle) + (h.y - 100) * Math.sin(side.angle) > 0)
  }
  const labels = r.events.filter((e) => e.magicCast)
  assert.equal(labels.length, 2)
  for (const e of labels) {
    assert.match(e.title, /^[真假](海啸|烈焰)$/)
    const steel = ['真烈焰', '假海啸'].includes(e.title)
    assert.equal(e.detail, steel ? '后续钢铁' : '后续月环')
  }
  if (p.outcome === '完成') {
    const shapes = r.aoes.filter((a) => a.centers)
    assert.deepEqual(
      shapes.map((a) => a.skill),
      p.origin === 'fflogs' ? ['BB22', 'BB24'] : ['BB23', 'BB25'],
    )
    assert.ok(shapes.every((a) => a.centers.length === 8 && a.hit - a.start > 4500))
    assert.ok(
      r.events.some((e) => e.title === '魔法储存') && r.events.some((e) => e.title === '魔法放出'),
    )
    assert.ok(!r.events.some((e) => e.cross && e.warn))
    const clone = structuredClone(p.encounter)
    clone.cross.masks = clone.cross.masks.filter((b) => !['45F', '460'].includes(b.code))
    const other = review({ ...p, encounter: clone }, true, 'magic-test')
    assert.ok(other.events.filter((e) => e.magicCast).every((e) => e.detail === '真假未知'))
  }
  if (p.no === 7)
    assert.ok(
      r.events.some(
        (e) => e.title === '扩大大冰封' && e.detail.includes('僧') && e.afterDeath && !e.warn,
      ),
    )
}
console.log('PASS P4 冰雷、假预兆、储存魔法、真假与形状、鸳鸯锅朝向', pulls.length, '把')
