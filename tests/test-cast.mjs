import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import { Engine } from '../core.mjs'

const context = vm.createContext({ document: { querySelector: () => ({ getContext: () => ({}) }) } })
vm.runInContext(fs.readFileSync(new URL('../view.js', import.meta.url), 'utf8'), context)
const engine = new Engine()
engine.reset({ name: '妖星乱舞绝境战', id: '553' })
const start = Date.parse('2026-01-01T00:00:00Z')
engine.begin(start)
engine.active.bosses.push({ id: '40000001', track: [] })
const line = (k, ms, value) => engine.line(k + '|' + new Date(start + ms).toISOString() + '|' + value)
const at = ms => context.bossCastAt(engine.active.casts, start + ms)
line('20', 0, '40000001|凯夫卡|100|连环环陷阱|0||2.7')
line('20', 200, '40000002|凯夫卡|101|爆炸|0||4')
assert.equal(at(-1), null)
assert.equal(at(0).remaining, '2.7s')
assert.equal(at(1350).progress, 0.5)
assert.equal(at(1350).label, '凯夫卡 · 连环环陷阱')
assert.equal(at(2699).remaining, '0.1s')
assert.equal(at(2700), null)
line('23', 1600, '40000001|凯夫卡|100|连环环陷阱|Cancelled')
assert.equal(at(1600), null)
assert.equal(at(1500).remaining, '1.2s')
assert.equal(context.bossCastAt([[0, '13', 'Graven Image', 3]], 800).label, 'Graven Image')
console.log('PASS boss casts, helper filtering, countdown, cancellation and seeking')
