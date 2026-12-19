import { createInterface } from 'node:readline'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createBridge } from './bridge-engine.mjs'
const config = process.argv[2] || path.join(import.meta.dirname, 'connectors.local.json')
function allowed(q) {
  try {
    const rules = JSON.parse(readFileSync(config, 'utf8')).rooms
    return rules.some(
      (r) =>
        r.platform === q.platform &&
        r.room === q.room &&
        Array.isArray(r.admins) &&
        r.admins.includes(q.user),
    )
  } catch {
    return false
  }
}
const bridge = createBridge(allowed, ({ user, ...msg }) => console.log(JSON.stringify(msg)))
const input = createInterface({ input: process.stdin })
input.on('line', bridge.receive)
input.on('close', () => bridge.stop())
