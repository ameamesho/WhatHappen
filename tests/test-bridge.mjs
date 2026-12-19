import assert from 'node:assert/strict'
import { connector } from '../adapters/connector.mjs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'raid-bridge-'))
const cfg = path.join(temp, 'config.json')
const log = path.join(temp, 'Network_1.log')
const row = (k, t, s) => k + '|2026-01-01T00:00:0' + t + '.0000000+09:00|' + s + '|hash\n'
fs.writeFileSync(
  log,
  row('01', 1, 'FF|测试') +
    row('11', 2, '1|10000001') +
    row('03', 2, '10000001|测试|15|64|0|0||0|0|300|400|500|10000|||99|101|0|0') +
    row('260', 3, '1|0|1|0') +
    row('33', 8, '1|8000000D|00') +
    row('260', 8, '0|0|1|0'),
)
fs.writeFileSync(
  cfg,
  JSON.stringify({ rooms: ['a', 'b'].map((room) => ({ platform: 'mock', room, admins: ['1'] })) }),
)
const child = spawn(process.execPath, ['bridge.mjs', cfg], {
  cwd: path.dirname(import.meta.dirname),
  windowsHide: true,
  env: { ...process.env, RAIDSCOPE_LOGS: log, RAIDSCOPE_STATE: temp },
})
child.stderr.pipe(process.stderr)
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
const read = async () => JSON.parse((await lines.next()).value)
const send = (id, op, extra = {}) =>
  child.stdin.write(
    JSON.stringify({ v: 1, platform: 'mock', room: 'a', user: '1', id, op, source: 'local', ...extra }) +
      '\n',
  )
try {
  for (const [id, extra, code] of [
    ['a', { user: '2' }, 'denied'],
    ['b', { room: 'c' }, 'denied'],
    ['c', { source: 'fflogs', url: 'file:///tmp/demo' }, 'invalid_source'],
  ]) {
    send(id, 'render', extra)
    assert.equal((await read()).code, code)
  }
  send(
    'd',
    'render',
    process.argv.includes('--online') ? { source: 'fflogs', url: 'ExampleReport001', fight: 2 } : {},
  )
  const events = [await read(), await read()]
  assert.deepEqual(events.map((e) => e.type).sort(), ['image', 'text'])
  assert.equal((await read()).type, 'done')
  assert.ok(events.every((e) => e.room === 'a' && e.id === 'd'))
  console.log(events.find((e) => e.text).text)
  const file = events.find((e) => e.file).file
  assert.ok(fs.statSync(file).size > 10000)
  fs.unlinkSync(file)
  send('d', 'render')
  assert.equal((await read()).code, 'duplicate')
  send('e', 'replay', { room: 'b' })
  assert.equal((await read()).code, 'no_fight')
  send('f', 'replay')
  const replay = await read()
  assert.equal(replay.type, 'replay')
  assert.equal(replay.start, events[0].start)
  assert.ok(fs.statSync(replay.file).size > 10000)
  fs.unlinkSync(replay.file)
  assert.equal((await read()).type, 'done')
  send('g', 'replay')
  assert.equal((await read()).code, 'duplicate')
  send('h', 'watch')
  assert.equal((await read()).type, 'ready')
  send('i', 'stop')
  assert.equal((await read()).id, 'i')
  assert.equal((await read()).stopped, true)
  const chat = (id, text, room = 'a') => send(id, 'command', { text, room })
  async function reply(id, text, room) {
    chat(id, text, room)
    const msg = await read()
    assert.equal(msg.type, 'text')
    assert.equal((await read()).type, 'done')
    return msg.text
  }
  assert.match(await reply('j', '/复盘 回放'), /没有正在监听/)
  chat('k', '/复盘 监听 本地', 'b')
  assert.match((await read()).text, /6 小时/)
  assert.match(await reply('l', '/复盘 状态', 'b'), /本地 ACT/)
  assert.match(await reply('m', '/复盘 回放'), /没有正在监听/)
  chat('n', '/复盘 回放', 'b')
  const pack = [await read(), await read(), await read()]
  assert.deepEqual(pack.map((v) => v.type).sort(), ['image', 'replay', 'text'])
  assert.equal(new Set(pack.map((v) => v.start)).size, 1)
  for (const m of pack) if (m.file) fs.unlinkSync(m.file)
  assert.equal((await read()).type, 'done')
  assert.match(await reply('o', '/复盘 停止', 'b'), /已停止/)
  assert.equal((await read()).id, 'k')
  assert.match(await reply('p', '/复盘 回放', 'b'), /没有正在监听/)
  process.env.RAIDSCOPE_LOGS = log
  await new Promise((resolve, reject) => {
    const events = []
    const client = connector({
      platform: 'mock',
      config: cfg,
      onError: reject,
      deliver: (msg) => {
        assert.equal(msg.room, 'b')
        events.push(msg.type)
        if (msg.file) fs.unlinkSync(msg.file)
        if (events.length === 2) {
          client.close()
          assert.deepEqual(events.sort(), ['image', 'text'])
          resolve()
        }
      },
    })
    assert.ok(client.command({ room: 'b', user: '1', text: '/复盘 单把 本地' }))
  })
  console.log('PASS 本机连接器、白名单、去重、会话隔离、图文、回放、启停')
} finally {
  child.stdin.end()
  fs.rmSync(temp, { recursive: true, force: true })
}
