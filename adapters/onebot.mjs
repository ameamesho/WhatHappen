import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { randomUUID } from 'node:crypto'
import { createBridge } from '../bridge-engine.mjs'
import { command } from './commands.mjs'

export const qqId = x => typeof x === 'string' && /^[1-9]\d{4,11}$/.test(x)
export function endpoint(value) {
  let u
  try { u = new URL(value) } catch {}
  if (!u || u.protocol !== 'ws:' || !['127.0.0.1','localhost','[::1]'].includes(u.hostname) ||
      !u.port || u.search || u.hash || u.username || u.password)
    throw Error('请填写本机正向 WebSocket 地址和端口，Token 请单独填写')
  if (u.hostname === 'localhost') u.hostname = '127.0.0.1'
  return u.href
}

export class OneBot {
  constructor(account, secret, permitted, log, Socket = WebSocket, outputDirectory) {
    this.account = account
    this.secret = secret
    this.permitted = permitted
    this.log = log
    this.Socket = Socket
    this.pending = new Map()
    this.seen = new Map()
    this.status = '连接中'
    this.failed = false
    this.delay = 2000
    this.bridge = createBridge(q => this.allowed(q.room, q.user), m =>
      this.deliver(m).then(ok => ok === true, () => {
        log(m.room, '发送失败，请检查群权限或文件接口')
        return false
      }), outputDirectory)
  }
  start() {
    // One desktop process per logged-in account, including other copies of the app.
    this.lock = net.createServer(client => client.destroy())
    this.lock.on('error', () => {
      this.failed = true
      this.status = '该机器人账号已被另一个 WhatHappen 窗口占用'
      this.log('', this.status)
    })
    this.lock.listen('\\\\.\\pipe\\WhatHappen-QQ-' + this.account.qq, () => {
      if (this.closed) this.lock.close()
      else this.connect()
    })
  }
  allowed(room, user) {
    return !this.closed && this.permitted(room, user)
  }
  connect() {
    if (this.closed) return
    const u = new URL(endpoint(this.account.url))
    if (this.secret) u.searchParams.set('access_token', this.secret)
    this.status = '连接中'
    let ws
    try { ws = this.ws = new this.Socket(u.href) }
    catch { return this.retry() }
    const timeout = setTimeout(() => ws.close(), 8000)
    const end = () => {
      clearTimeout(timeout)
      if (this.ws !== ws) return
      this.ws = null
      this.ready = false
      clearInterval(this.ping)
      for (const { reject } of [...this.pending.values()]) reject(Error('连接已断开'))
      if (!this.closed) this.retry()
    }
    ws.onclose = end
    ws.onerror = () => { end(); ws.close() }
    ws.onmessage = e => {
      if (this.ws !== ws || this.closed) return
      let m
      try { m = JSON.parse(e.data) } catch { return }
      if (!m || typeof m !== 'object') return
      const req = this.pending.get(m.echo)
      if (req) {
        if (m.retcode === 0) req.resolve(m.data)
        else req.reject(Error('机器人调用失败，请检查机器人端状态与权限'))
      } else if (this.ready && m.post_type === 'message') {
        this.message(m).catch(() => this.log('', '处理群消息失败'))
      }
    }
    ws.onopen = async () => {
      clearTimeout(timeout)
      if (this.closed || this.ws !== ws) return ws.close()
      try {
        await this.verify()
        if (this.closed || this.ws !== ws) return
        this.ready = true
        this.failed = false
        this.status = '已连接'
        this.log('', '登录账号核对通过')
        this.delay = 2000
        this.ping = setInterval(() => this.verify().catch(() => ws.close()), 30000)
      } catch { ws.close() }
    }
  }
  async verify() {
    const login = await this.call('get_login_info')
    if (String(login?.user_id) !== this.account.qq) {
      this.ready = false
      this.log('', '登录账号与配置不一致，拒绝收发')
      throw Error('登录账号不匹配')
    }
  }
  retry() {
    this.failed = true
    this.status = '未连接 · 自动重试'
    this.log('', '连接失败，请核对地址、密钥、QQ 号及正向 WebSocket 服务')
    this.timer = setTimeout(() => this.connect(), this.delay)
    this.delay = Math.min(30000, this.delay * 2)
  }
  call(action, params = {}) {
    return new Promise((resolve, reject) => {
      if (this.closed || this.ws?.readyState !== 1) return reject(Error('尚未连接'))
      const echo = randomUUID()
      const finish = fn => value => {
        clearTimeout(timer)
        this.pending.delete(echo)
        fn(value)
      }
      const timer = setTimeout(() => finish(reject)(Error('机器人响应超时，请检查连接状态')),
        /^(send|upload)/.test(action) ? 30000 : 5000)
      this.pending.set(echo, { resolve: finish(resolve), reject: finish(reject) })
      try { this.ws.send(JSON.stringify({ action, params, echo })) }
      catch { finish(reject)(Error('连接已断开')) }
    })
  }
  async admin(room, user) {
    if (!this.ready || !this.allowed(room,user)) return false
    if (room === 'private:' + user) return true
    try {
      const v = await this.call('get_group_member_info', {
        group_id: +room, user_id: +user, no_cache: true,
      })
      if (String(v?.user_id) === user && String(v.group_id) === room &&
          ['owner','admin'].includes(v.role)) return this.ready && this.allowed(room,user)
      this.log(room, '已拦截 · 未核实群主或管理员身份')
    } catch { this.log(room, '已拦截 · 群成员权限查询失败') }
    return false
  }
  async message(m) {
    const user = String(m.user_id)
    const dm = m.message_type === 'private'
    if (String(m.self_id) !== this.account.qq || user === this.account.qq ||
        !qqId(user) || m.message_id == null) return
    if (dm) {
      if ((m.sub_type && m.sub_type !== 'friend') || m.group_id || (m.sender?.user_id != null && String(m.sender.user_id)!==user)) return
    } else if (m.message_type !== 'group' || !qqId(String(m.group_id))) return
    const room = dm ? 'private:' + user : String(m.group_id)
    const parts = Array.isArray(m.message) ? m.message : [{ type: 'text', data: { text: m.message ?? m.raw_message } }]
    if (parts.some(s => s.type !== 'text' && !(s.type === 'at' && String(s.data?.qq) === m.self_id.toString()))) return
    const text = parts.filter(s => s.type === 'text').map(s => s.data?.text).join('').trim()
    if (!text || text.length > 2048) return
    let op
    try { op = command(text)?.op } catch { op = 'usage' }
    if (!op) return
    const id = String(m.message_id), key = room + ':' + id
    if (!/^-?\d{1,32}$/.test(id)) return
    for (const [k,t] of this.seen) if (Date.now() >= t) this.seen.delete(k)
    if (this.seen.has(key)) return
    this.seen.set(key, Date.now() + 600000)
    if (dm && !this.account.privateUsers?.includes(user)) return this.log(room,'已拦截 · 私聊未授权')
    if (!dm && !this.account.groups.some(g=>g.room===room)) return this.log(room,'已拦截 · 群未授权')
    if (!this.allowed(room,user)) return this.log(room,'已拦截 · 账号未授权或群配置已变更')
    if (!await this.admin(room,user)) return
    this.log(room, '权限通过 · ' + ({watch:'监听',stop:'停止',status:'状态',roles:'职能',detail:'回放',render:'单把'}[op] || '指令帮助'))
    this.bridge.receive(JSON.stringify({v:1,id,platform:'onebot-' + this.account.qq,room,user,op:'command',text}))
  }
  async deliver(m) {
    if (m.type === 'done' || m.code === 'duplicate') return
    if (!this.ready) return this.log(m.room,'连接已断开，本次结果未发送')
    const {room,user} = m
    if (!await this.admin(room,user)) return
    await this.verify()
    if (!this.allowed(room,user) || !this.ready) return
    const dm = room === 'private:' + user
    const target = dm ? {user_id:+user} : {group_id:+room}
    if (m.type === 'replay') {
      await this.call(dm?'upload_private_file':'upload_group_file',{...target,file:m.file,name:path.basename(m.file)})
    } else {
      const text = m.type === 'error' ? ({no_fight:'请先复盘一把战斗。', refresh_roles:'请重新查询职能。'}[m.code] || '复盘失败，请检查战斗来源。') : m.text
      const segment = m.type === 'image'
        ? {type:'image',data:{file:'base64://' + fs.readFileSync(m.file).toString('base64')}}
        : {type:'text',data:{text}}
      await this.call(dm?'send_private_msg':'send_group_msg',{...target,message:[segment]})
    }
    this.log(room, ({replay:'回放文件',image:'截图'}[m.type] || '文本') + '发送成功')
    return true
  }
  close() {
    this.closed = true
    this.ready = false
    clearTimeout(this.timer)
    clearInterval(this.ping)
    this.bridge.stop()
    this.ws?.close()
    this.lock?.close()
  }
}
