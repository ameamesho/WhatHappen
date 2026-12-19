// Trusted local connector starts this process. Only typed fields cross the boundary.
import { createInterface } from 'node:readline'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { command, noWatch } from './adapters/commands.mjs'
import { parseLink } from './adapters/fflogs.mjs'
import { previewKey, reportLink } from './inputs.mjs'
const root = import.meta.dirname
export function createBridge(allowed, emit, outputDirectory) {
  const rooms = new Map(),
    seen = new Map()
  const token = (v) => typeof v === 'string' && v.length > 0 && v.length <= 160 && !/[\x00-\x1f]/.test(v)
  // OneBot confirms delivery. For stdout connectors success means handed to the connector.
  async function preview(watch, key, type, deliver) {
    let parts = watch.previews.get(key)
    if (!parts) {
      parts = {}
      watch.previews.set(key, parts)
      if (watch.previews.size > 12) watch.previews.delete(watch.previews.keys().next().value)
    }
    const previous = parts[type]
    if (previous === true || (previous && await previous)) return
    const pending = Promise.resolve().then(deliver).then(ok => ok !== false, () => false)
    parts[type] = pending
    parts[type] = await pending
  }
  function receive(line) {
    let q
    try {
      if (line.length > 8192) throw Error()
      q = JSON.parse(line)
    } catch {}
    if (!q || q.v !== 1 || ![q.id, q.platform, q.room, q.user].every(token))
      return emit({v:1,type:'error',code:'invalid'})
    const { id, platform, room, user } = q
    const send = (msg) => emit({ v: 1, id, platform, room, user, ...msg })
    const fail = (code) => send({ type: 'error', code })
    if (!allowed(q)) return fail('denied')
    const scope = JSON.stringify([platform, room])
    const key = JSON.stringify([scope, id])
    for (const [k, until] of seen) if (until < Date.now()) seen.delete(k)
    if (seen.has(key)) return fail('duplicate')
    seen.set(key, Date.now() + 600000)
    if (!rooms.has(scope)) rooms.set(scope, {})
    const state = rooms.get(scope)
    const chat = q.op === 'command'
    const reply = (text) => {
      send({ type: 'text', text })
      send({ type: 'done' })
    }
    if (chat) {
      let parsed
      try {
        parsed = command(q.text)
      } catch (e) {
        return reply(e.message)
      }
      if (!parsed) return fail('unknown_operation')
      q = { v: 1, id, platform, room, user: q.user, ...parsed }
    }
    const current =
      state.watch && !state.watch.stopped && state.watch.end > Date.now() ? state.watch : null
    if (q.op === 'status')
      return reply(
        current
          ? '监听中 · ' +
              (current.input.url || '本地 ACT') +
              ' · 剩余 ' +
              Math.ceil((current.end - Date.now()) / 60000) +
              ' 分钟'
          : '本会话没有正在监听的日志。',
      )
    const fromWatch = q.op === 'detail' && q.source == null && q.fight == null ? current : null
    if (q.op === 'detail' && q.source == null) {
      if (!current) return reply(noWatch)
      Object.assign(q, current.input)
    }
    if (q.op === 'stop') {
      current?.stop()
      if (chat) return reply(current ? '已停止本会话的复盘监听。' : '本会话没有正在监听的日志。')
      return send({ type: 'done' })
    }
    if (!['watch', 'render', 'detail', 'replay', 'roles'].includes(q.op)) return fail('unknown_operation')
    const watching = q.op === 'watch',
      slot = watching ? 'watch' : 'task'
    if (watching && chat && current) current.stop()
    if (state[slot] && !state[slot].stopped)
      return chat ? reply('复盘正在处理中，请稍后再试。') : fail('busy')
    let opts = []
    if (q.op === 'replay' || q.op === 'roles') {
      if (!state.last) return fail('no_fight')
      if (q.op === 'replay' && state.sent === state.last.key && Date.now() - state.at < 60000)
        return fail('duplicate')
      opts = state.last.args
      if (q.op === 'roles' && q.code != null) {
        if (
          !/^[1-8]{8}$/.test(q.code) ||
          typeof q.code !== 'string' ||
          state.roles?.user !== q.user ||
          state.roles?.last !== state.last.key
        )
          return fail('refresh_roles')
        opts = [...opts, '--key', state.roles.key, '--code', q.code]
      }
    } else {
      if (q.source !== 'local') {
        if (q.source !== 'fflogs' || !tokenLink(q.url)) return fail('invalid_source')
        if (watching) q.url = 'https://cn.fflogs.com/reports/' + parseLink(reportLink(q.url)).code
        opts = ['--fflogs', reportLink(q.url)]
      }
      if (!watching && q.fight != null) {
        if (watching || !Number.isSafeInteger(q.fight) || q.fight < 1) return fail('invalid_fight')
        opts.push('--fight', String(q.fight))
      }
    }
    const duration = watching ? (chat ? (q.hours ?? 6) : 6) * 3600000 : 180000
    if (watching) {
      opts.push('--pipe')
      if (chat && q.latest) opts.push('--latest')
    }
    if (fromWatch) {
      for (const type of ['text', 'image']) {
        const confirmed = [...fromWatch.previews].reverse().find(([, parts]) => parts[type] === true)
        if (confirmed) opts.push('--sent-' + type, confirmed[0])
      }
    }
    const outDir = typeof outputDirectory === 'function' ? outputDirectory() : outputDirectory
    if (outDir) opts.push('--out', outDir)
    const child = spawn(
      process.execPath,
      [path.join(root, 'app.mjs'), q.op, '--scope', 'bridge:' + scope, ...opts],
      { cwd: root, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] },
    )
    const job = (state[slot] = {
      previews: watching ? new Map() : undefined,
      user, room, platform, input: { source: q.source, url: q.url },
      end: Date.now() + duration,
      stop() {
        if (job.stopped) return
        job.stopped = true
        if (watching) child.stdin.end('stop')
        else child.kill()
        setTimeout(() => {
          if (child.exitCode === null) child.kill()
        }, 8000).unref()
      },
    })
    const timeout = setTimeout(job.stop, duration)
    child.stdin.on('error', () => {})
    child.on('error', () => fail('launch_failed'))
    const selected = state.last
    createInterface({ input: child.stdout }).on('line', (s) => {
      if (job.stopped) return
      if (!allowed(q)) {
        job.stop()
        return
      }
      let m
      try {
        m = JSON.parse(s)
      } catch {
        return
      }
      if (m.type === 'error') {
        job.error = true
        if (chat)
          return send({
            type: 'text',
            text: /^(指定战斗不属于|报告中没有|没有匹配的战斗|未找到已结束的战斗)/.test(
              m.message,
            )
              ? m.message
              : '复盘失败，请检查战斗记录或接口配置。',
          })
        return fail('review_failed')
      }
      if (m.type === 'ready')
        return chat
          ? send({
              type: 'text',
              text: '已开始监听 ' + (q.url || '本地 ACT') + '，时长 ' + duration / 3600000 + ' 小时。',
            })
          : send({ type: 'ready' })
      if (q.op === 'detail') {
        const detailKey = JSON.stringify([m.report, m.no, m.id])
        if (job.duplicate) return
        if (!job.accepted && state.sent === detailKey && Date.now() - state.at < 60000) {
          job.duplicate = true
          return chat
            ? send({ type: 'text', text: '这把回放刚刚发过，请查看聊天记录。' })
            : fail('duplicate')
        }
        job.accepted = true
        if (m.type === 'replay') {
          state.sent = detailKey
          state.at = Date.now()
        }
      }
      if (m.type === 'text') {
        state.last = {
          key: JSON.stringify([m.report, m.no, m.id]),
          args: m.report ? ['--fflogs', m.report, '--fight', String(m.no)] : ['--start', String(m.id)],
        }
      }
      if ((m.type === 'replay' && q.op !== 'detail') || m.type === 'roles') {
        if (selected?.key !== state.last?.key) return fail('fight_changed')
        if (m.type === 'replay') {
          state.sent = selected.key
          state.at = Date.now()
        } else state.roles = { user: q.user, last: selected.key, key: m.key }
      }
      if (!['text', 'image', 'roles', 'replay'].includes(m.type)) return
      const deliver = () => send({ type: m.type, fight: m.no, start: m.id, text: m.text, file: m.file })
      const watch = watching ? job : fromWatch
      if (watch && (m.type === 'text' || m.type === 'image')) {
        void preview(watch, previewKey(m), m.type, () => {
          if (job.stopped || !allowed(q)) return false
          return deliver()
        })
      } else if (m.type === 'replay') {
        const sent = state.sent, at = state.at
        Promise.resolve(deliver()).then(ok => {
          if (ok === false && state.sent === sent && state.at === at) state.sent = undefined
        })
      } else deliver()
    })
    child.on('close', (code) => {
      clearTimeout(timeout)
      if (state[slot] === job) delete state[slot]
      if (code && !job.error && !job.stopped) fail('review_failed')
      send({ type: 'done', stopped: !!job.stopped })
    })
  }
  function tokenLink(s) {
    if (typeof s !== 'string' || s.length > 2048) return false
    try {
      reportLink(s)
      return true
    } catch {
      return false
    }
  }
  function stop(room) {
    for (const r of rooms.values()) for (const job of [r.watch, r.task])
      if (job && (!room || job.room === room)) job.stop()
  }
  function watches() {
    return [...rooms.values()].map(r => r.watch).filter(j => j && !j.stopped)
      .map(j => ({ room: j.room, end: j.end, source: j.input.source }))
  }
  return { receive, stop, watches }
}
