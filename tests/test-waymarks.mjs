import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getWaymarks, saveWaymarks } from '../waymarks.mjs'
import { Engine } from '../core.mjs'
import vm from 'node:vm'
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-waymarks-'))
process.env.RAIDSCOPE_STATE = temp
try {
  const context = vm.createContext({ document: { querySelector: () => ({ getContext: () => ({}) }) } })
  vm.runInContext(fs.readFileSync(new URL('../view.js', import.meta.url), 'utf8'), context)
  const e = new Engine()
  e.reset({ name: '妖星乱舞绝境战', id: '553' })
  e.begin(1000)
  const p = e.active
  p.waymarks = getWaymarks(p)
  const at = (t) => context.waymarksAt(p, t)
  assert.equal(at(1000).count, 8)
  assert.equal(at(1000).marks[5][0], 112)
  e.line('28|2026-01-01T00:00:00Z|Add|0|id|name|101|88|0')
  const t = Date.parse('2026-01-01T00:00:00Z')
  assert.equal(at(t).count, 8)
  assert.equal(at(t).marks[0][0], 101)
  e.line('28|2026-01-01T00:00:01Z|Delete|0|id|name|0|0|0')
  assert.equal(at(t + 1000).count, 7)
  assert.equal(at(t + 1000).marks[0], undefined)
  const points = [[99, 89], ...Array(7).fill(null)]
  p.waymarks = saveWaymarks(p, { mode: 'only', name: '内部组名', points, selected: 0 })
  assert.equal(at(t).count, 1)
  assert.equal(at(t).marks[0][0], 99)
  assert.ok(!JSON.stringify(getWaymarks(p, true)).includes('内部组名'))
  assert.equal(getWaymarks(p, true).groups[1].points[0][0], 99)
  assert.equal(getWaymarks({ mod: 'generic', zone: { id: '999' } }).groups.length, 0)
  assert.throws(() => saveWaymarks(p, { mode: 'only', points: [[99]], name: '坏数据' }))
  assert.throws(() => saveWaymarks(p, { mode: 'auto', selected: 0, remove: true }))
  p.waymarks = saveWaymarks(p, { mode: 'log', selected: 0 })
  assert.equal(at(t).count, 1)
  assert.equal(at(t + 1000).count, 0)
  console.log('PASS 预设、日志优先、撤标、仅自定义、匿名、按副本隔离、非法输入')
} finally {
  fs.rmSync(temp, { recursive: true, force: true })
}
