import { plan } from './blackholes.mjs'

const pairs = [
  ['MT', 'H1'],
  ['ST', 'H2'],
  ['D1', 'D3'],
  ['D2', 'D4'],
]

export const defaults = {
  pairs,
  holes: {},
  thunder: [1, 4],
  cross: ['A', 'B', 'C', 'D'],
  idleTower: 'right',
}

function requireRule(ok) {
  if (!ok) throw Error('解法补丁规则无效，请核对字段、人数及取值')
}
const record = v => !!v && typeof v === 'object' && !Array.isArray(v)
const permutation = (v, allowed) => Array.isArray(v) && v.length === allowed.length &&
  new Set(v).size === v.length && v.every(x => allowed.includes(x))

// Only accept data for explicitly supported rules. Never merge arbitrary keys into the plugin.
export function resolveRules(patch) {
  if (patch == null) return defaults
  requireRule(record(patch) && patch.target === 'umad' && patch.api === 1 &&
    Object.keys(patch).every(k => ['target','api','rules'].includes(k)) &&
    record(patch.rules) && Object.keys(patch.rules).length > 0)
  const rules = { ...defaults }
  for (const [key, value] of Object.entries(patch.rules)) {
    switch (key) {
      case 'pairs':
        requireRule(Array.isArray(value) && value.every(p => Array.isArray(p) && p.length === 2 &&
          p.every(r => typeof r === 'string' && r.startsWith('D') === p[0].startsWith('D'))) &&
          permutation(value.flat(), pairs.flat()))
        break
      case 'holes':
        requireRule(record(value) && Object.keys(value).length > 0)
        for (const [tick, markers] of Object.entries(value)) {
          requireRule(/^[1-4]\.[1-3]$/.test(tick))
          const [round, step] = tick.split('.')
          const row = plan[round - 1][step - 1]
          requireRule(row && permutation(markers, row))
        }
        break
      case 'thunder':
        requireRule(Array.isArray(value) && value.every(n => Number.isInteger(n) && n >= 1 && n <= 5)
          && new Set(value).size === value.length)
        break
      case 'cross': requireRule(permutation(value, defaults.cross)); break
      case 'idleTower': requireRule(['left','right'].includes(value)); break
      default: requireRule(false)
    }
    rules[key] = value
  }
  return rules
}
