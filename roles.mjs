import fs from 'node:fs'
import { pluginFor } from './plugins.mjs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
const labels = 'MT ST H1 H2 D1 D2 D3 D4'.split(' ')
const names = Object.fromEntries(
  '战士 骑士 暗黑骑士 绝枪战士 白魔 学者 贤者 占星 忍者 舞者 黑魔 召唤 龙骑 诗人 机工 赤魔 镰刀 蝰蛇 绘灵'
    .split(' ')
    .map((s) => [s[0], s]),
)
Object.assign(names, { 僧: '武僧', 盘: '武士', 星: '占星' })
// Preserve roster hashes and prior assignments from 0.3.1.
const storedJob = (job) => ({ 僧: '武', 盘: '侍' })[job] || job
const rank = (a) => ('战骑暗绝'.includes(a.job) ? 0 : '白学贤星'.includes(a.job) ? 1 : 2)
// Slot preferences do not change player numbers, roster hashes or saved overrides.
const preferences = [
  ['H1', '白星'],
  ['H2', '学'],
  ['H2', '贤'],
  ['D1', '僧龙忍盘镰蝰'],
  ['D2', '僧龙忍盘镰蝰'],
  ['D3', '诗机舞'],
  ['D4', '黑召赤绘青'],
]
function fillPreferred(slots, base) {
  for (const [role, jobs] of preferences) {
    const i = labels.indexOf(role)
    if (slots[i]) continue
    const player = base.find((a) => a.job && jobs.includes(a.job) && !slots.includes(a))
    if (player) slots[i] = player
  }
}
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 20)
export function roster(p) {
  const base = p.party.slice().sort((a, b) => rank(a) - rank(b))
  return { base, key: hash(base.map((a) => [a.id, storedJob(a.job)])) }
}
export function permutation(code) {
  if (!/^[1-8]{8}$/.test(code) || new Set(code).size !== 8)
    throw Error('请输入 1 到 8 各一次，例如 12345786')
  return labels.map((_, i) => code.indexOf(String(i + 1)))
}
export function assignments(p, scope = 'desktop', save) {
  const { base, key } = roster(p)
  const dir = path.resolve(
    process.env.RAIDSCOPE_STATE || path.join(import.meta.dirname, 'state'),
    hash(scope),
  )
  const file = path.join(dir, p.start + '-' + key + '.json')
  const read = (f) => {
    try {
      return JSON.parse(fs.readFileSync(f, 'utf8'))
    } catch {
      return null
    }
  }
  const write = (f, v) => {
    fs.mkdirSync(dir, { recursive: true })
    const tmp = f + '.' + randomUUID()
    fs.writeFileSync(tmp, JSON.stringify(v))
    fs.renameSync(tmp, f)
  }
  if (save) {
    if (save.key !== key || base.length !== 8) throw Error('阵容已变化或不足八人，请重新查看职能')
    const order = permutation(save.code)
    write(file, {
      key,
      start: p.start,
      ids: order.map((i) => base[i].id),
      jobs: order.map((i) => base[i].job),
    })
  }
  let rule = read(file)
  if (!rule && fs.existsSync(dir)) {
    const prev = fs
      .readdirSync(dir)
      .filter((n) => /^\d+-\w+\.json$/.test(n) && +n.split('-')[0] < p.start)
      .sort()
      .at(-1)
    if (prev) rule = read(path.join(dir, prev))
  }
  const slots = Array(8).fill(null)
  if (rule && base.length === 8) {
    for (const a of base) {
      const i = rule.ids.indexOf(a.id)
      if (i >= 0 && storedJob(rule.jobs[i]) === storedJob(a.job)) slots[i] = a
    }
  }
  const manual = slots.filter(Boolean).length
  const wave = manual < 8 && pluginFor(p.mod).inferRoles?.(p)
  if (wave && base.every(a => {
    const role = wave.roles.get(a.id)
    return role && rank(a) === (role.endsWith('T') ? 0 : role.startsWith('H') ? 1 : 2)
  })) {
    for (const a of base) {
      const i = labels.indexOf(wave.roles.get(a.id))
      if (!slots[i] && !slots.includes(a)) slots[i] = a
    }
  }
  const inferred = slots.filter(Boolean).length > manual
  fillPreferred(slots, base)
  for (const a of base)
    if (!slots.includes(a)) {
      const i = slots.findIndex((v, i) => !v && rank(a) === (i < 2 ? 0 : i < 4 ? 1 : 2))
      slots[i < 0 ? slots.indexOf(null) : i] = a
    }
  const party = slots.flatMap((a, i) =>
    a ? [{ ...a, role: labels[i], number: base.indexOf(a) + 1 }] : [],
  )
  const desc = base.map(
    (a, i) => i + 1 + ' ' + (names[a.job] || a.job) + ' → ' + party.find((b) => b.id === a.id).role,
  )
  return {
    party,
    key,
    description: desc.join('\n'),
    source: [manual && '手动分配', inferred && wave.source].filter(Boolean).join(' + ') || '职业默认',
    code: base.map((a) => labels.indexOf(party.find((b) => b.id === a.id).role) + 1).join(''),
  }
}
