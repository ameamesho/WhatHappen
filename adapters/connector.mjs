// Optional Node.js client. The platform adapter supplies verified identifiers and delivery callbacks.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

export function connector({ platform, config, deliver, onError = console.error }) {
  const entry = fileURLToPath(new URL('../bridge.mjs', import.meta.url))
  const child = spawn(process.execPath, [entry, ...(config ? [config] : [])], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  const requests = new Map()
  child.on('error', onError)
  child.stdin.on('error', onError)
  child.on('exit', (code) => {
    requests.clear()
    if (code) onError(Error('WhatHappen exit ' + code))
  })
  createInterface({ input: child.stdout }).on('line', (line) => {
    let msg
    try {
      msg = JSON.parse(line)
    } catch (e) {
      onError(e)
      return
    }
    const room = requests.get(msg.id)
    if (!room || msg.platform !== platform || msg.room !== room) return
    if (msg.type === 'done' || (msg.type === 'error' && msg.code !== 'review_failed'))
      requests.delete(msg.id)
    if (msg.type === 'error') {
      onError(Error(msg.code))
      return
    }
    if (['text', 'image', 'replay', 'roles'].includes(msg.type))
      Promise.resolve()
        .then(() => deliver(msg))
        .catch(onError)
  })
  return {
    command({ room, user, text, messageId }) {
      if (!/^\/(复盘|停止复盘|复盘状态|复盘单把|wipe|wipe1)(?:\s|$)/i.test(String(text).trim()))
        return false
      const q = {
        v: 1,
        platform,
        room,
        user,
        id: messageId || randomUUID(),
        op: 'command',
        text: String(text),
      }
      if (
        typeof room !== 'string' ||
        typeof user !== 'string' ||
        typeof q.id !== 'string' ||
        requests.has(q.id)
      )
        return false
      requests.set(q.id, room)
      child.stdin.write(JSON.stringify(q) + '\n')
      return true
    },
    close() {
      child.stdin.end()
    },
  }
}
