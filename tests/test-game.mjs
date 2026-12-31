import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { jobs } from '../core.mjs'
import { decodeBC1 } from '../game-icons.mjs'

// The offline renderer uses tightly packed RGBA. The icon path reserves a filter byte per row.
{
  const texture=Buffer.alloc(88)
  texture.writeUInt32LE(0x3420,4)
  texture.writeUInt16LE(4,8)
  texture.writeUInt16LE(4,10)
  texture.writeUInt32LE(80,28)
  texture.writeUInt16LE(0xf800,80)
  texture.writeUInt16LE(0x001f,82)
  texture.fill(0xe4,84)
  const rgba=Buffer.alloc(64), png=Buffer.alloc(68)
  decodeBC1(texture,rgba)
  decodeBC1(texture,png,1)
  for (let i=0;i<4;i++) {
    const row=rgba.subarray(i*16,i*16+16)
    assert.deepEqual([...row],[255,0,0,255,0,0,255,255,170,0,85,255,85,0,170,255])
    assert.equal(png[i*17],0)
    assert.deepEqual(png.subarray(i*17+1,i*17+17),row)
  }
  assert.throws(()=>decodeBC1(texture.subarray(0,-1),rgba),/BC1/)
}
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'wh-game-'))
process.env.RAIDSCOPE_STATE = state
delete process.env.RAIDSCOPE_RESOURCES
const input = process.argv[2]
const sample = {
  zone: { id: '553', name: '妖星乱舞绝境战' },
  mod: 'umad',
  phases: [[0, 1]],
  arenas: [[0, 'P2_1']],
  party: jobs.slice(1, 43).map((job) => ({
    job,
    buffs: [
      [0, 1000, '', '1-0'],
      [0, 1000, '', '5B-0'],
    ],
  })),
  signs: Array.from({ length: 18 }, (_, n) => ({ n })),
  moves: [{ skill: '3' }],
}
try {
  process.env.RAIDSCOPE_GAME = state
  const r = await import('../resources.mjs')
  const empty = r.assets(sample)
  assert.ok(empty.maps.P2_1.startsWith('data:image/'))
  assert.deepEqual(empty.jobIcons, {})
  delete process.env.RAIDSCOPE_GAME
  assert.throws(() => r.configureGame(state, false), /未找到/)
  if (input) {
    r.configureGame('"' + path.resolve(input) + '"', false)
    const data = r.assets(sample)
    assert.equal(Object.keys(data.jobIcons).length, 42)
    assert.equal(Object.keys(data.signIcons).length, 18)
    assert.equal(Object.keys(data.images).length, 2)
    assert.ok(data.actionIcons['3'].startsWith('data:image/png;base64,iVBOR'))
    assert.throws(() => r.configureGame(state, false))
    const next = await import('../resources.mjs?restart')
    assert.deepEqual(next.assets(sample).jobIcons, data.jobIcons)
    assert.equal(next.gameInfo().kind, '手动指定')
    console.log('PASS 职业、状态、技能、头标、手动目录保存与重启')
  }
  console.log('PASS 无游戏目录时保留地图和文字')
} finally {
  fs.rmSync(state, { recursive: true, force: true })
}
