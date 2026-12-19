import { assignments, permutation } from '../roles.mjs'
import { rememberWave } from '../plugins/UMAD/mechanics/umad-roles.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raidscope-roles-'))
process.env.RAIDSCOPE_STATE = dir
try {
  const party = Array.from('战骑白学忍舞黑召', (job, i) => ({ id: 'member' + i, job }))
  const p = { start: 100, party }
  const old = {
    start: 80,
    party: party.map((v, i) => (i < 6 ? v : { ...v, job: i === 6 ? '武' : '侍' })),
  }
  const migrated = {
    ...old,
    party: old.party.map((v, i) => (i < 6 ? v : { ...v, job: i === 6 ? '僧' : '盘' })),
  }
  const saved = assignments(old, 'legacy')
  assignments(old, 'legacy', { key: saved.key, code: '12345687' })
  const updated = assignments(migrated, 'legacy')
  assert.equal(updated.code, '12345687')
  assert.match(updated.description, /武僧 → D4/)
  assert.match(updated.description, /武士 → D3/)
  const first = assignments(p, 'A')
  assert.deepEqual(permutation('12345786'), [0, 1, 2, 3, 4, 7, 5, 6])
  assert.throws(() => permutation('12345777'))
  const a = assignments(p, 'A', { key: first.key, code: '12345786' })
  assert.equal(a.party.map((a) => a.job).join(''), '战骑白学忍召舞黑')
  assert.equal(assignments(p, 'B').code, '12345786')
  const auto = (jobs) => assignments({
    start: 300, party: [...jobs].map((job, id) => ({ job, id })),
  }, 'auto')
  for (const [input, expected] of [
    ['战骑贤白机召僧镰', '战骑白贤僧镰机召'],
    ['战骑贤学忍镰舞召', '战骑贤学忍镰舞召'],
    ['战骑学贤忍镰舞召', '战骑贤学忍镰舞召'],
    ['暗骑学白召诗蝰镰', '暗骑白学蝰镰诗召'],
    ['战骑贤星黑舞召忍', '战骑星贤忍召舞黑'],
    ['骑绝白白机舞僧僧', '骑绝白白僧僧机舞'],
  ]) {
    const result = auto(input)
    assert.equal(result.party.map(a => a.job).join(''), expected)
    assert.deepEqual(permutation(result.code), result.party.map(a => a.number - 1))
  }
  assert.equal(auto('贤舞').party.map(a => a.role).join(), 'H2,D3')
  const pair = { start: 310, party: [...'战骑贤学忍镰舞召'].map((job, id) => ({ job, id })) }
  const key = assignments(pair, 'pair').key
  assignments(pair, 'pair', { key, code: '12435678' })
  const replacement = pair.party.map(a => a.id === 7 ? { ...a, id: 9, job: '黑' } : a)
  assert.equal(assignments({ start: 320, party: replacement }, 'pair').code, '12435678')
  const custom = assignments(p, 'manual', { key: first.key, code: '21436587' })
  assert.equal(custom.code, '21436587')
  assert.equal(assignments({ ...p, start: 101, party: party.slice().reverse() }, 'manual').party.map(a => a.id).join(), custom.party.map(a => a.id).join())
  const next = { start: 200, party: [...party.slice(0, 7), { id: 'member99', job: '镰' }] }
  assert.throws(() => assignments(next, 'A', { key: a.key, code: a.code }))
  assert.equal(assignments(next, 'A').party[5].job, '镰')
  assert.equal(assignments(p, 'A').party[5].job, '召')
  const makeWave = (n, xs = [93, 98, 83, 88, 107, 117, 102, 112]) => {
    const start = n * 100000
    return {
      mod: 'umad', start, end: start + 60000, phases: [[start, 1]],
      hits: [[start + 36000, 'BAA9'], [start + 43600, 'BAA8']],
      party: party.map((a, i) => ({...a, track: [[start + 43000, xs[i], 100]]})),
    }
  }
  const wave = makeWave(1)
  const inferred = assignments(wave, 'wave')
  assert.equal(inferred.party.map(a => a.job).join(''), '骑战学白黑忍召舞')
  assert.equal(inferred.source, 'P1 波动炮站位')
  assert.equal(assignments({...wave, mod: 'generic'}, 'wave').source, '职业默认')
  assert.equal(assignments({...wave, hits: wave.hits.slice(0, 1)}, 'wave').source, '职业默认')
  const stale = makeWave(2)
  stale.party[0].track[0][0] -= 3000
  assert.equal(assignments(stale, 'wave').source, '职业默认')
  const stacked = makeWave(2)
  stacked.party[0].track[0][1] = 98
  assert.equal(assignments(stacked, 'wave').source, '职业默认')
  const hist = []
  for (const n of [1, 2, 3, 4]) {
    const row = makeWave(n)
    if (n > 2) {
      row.party[0].track[0][1] = 98
      row.party[1].track[0][1] = 93
    }
    rememberWave(row, hist)
    hist.push(row)
    assert.equal(assignments(row, 'wave').party[0].job, n === 4 ? '战' : '骑')
  }
  assert.equal(assignments(wave, 'wave', {key: inferred.key, code: '12345678'}).code, '12345678')
  assert.equal(assignments(makeWave(5), 'wave').source, '手动分配')
  console.log('PASS 12345786, bad input, stale roster, replacement, room isolation')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
