import { parseLink } from './fflogs.mjs'
export const noWatch = '本会话没有正在监听的日志，请先发 /复盘 监听 链接，或直接发 /复盘 回放 链接。'
export const usage = [
  '指令用法：',
  '/复盘 监听 本地（使用程序内保存的本地日志目录进行监听复盘）',
  '/复盘 监听 链接（使用 FFLogs 链接进行监听复盘）',
  '/复盘 单把 链接（使用含 fight=xx 的链接或 本地 [场次] 进行单局复盘）',
  '/复盘 回放 [链接]（支持链接或 本地 [场次]；监听中省略则自动回放最新一场）',
  '/复盘 状态（查看目前的监听状态）',
  '/复盘 停止（停止正在监听的本地或链接）',
].join('\n')
export function command(text) {
  const [cmd, ...args] = String(text).trim().split(/\s+/)
  const alias = {
    '/复盘单把': '单把',
    '/wipe1': '单把',
    '/停止复盘': '停止',
    '/stopwipe': '停止',
    '/复盘状态': '状态',
    '/wipestatus': '状态',
  }
  if (!['/复盘', '/wipe'].includes(cmd) && !Object.hasOwn(alias, cmd)) return null
  if (alias[cmd]) args.unshift(alias[cmd])
  if (/^(本地$|local$|https:|[A-Za-z0-9]{16}$)/i.test(args[0])) args.unshift('监听')
  const [action, input, ...rest] = args
  if (action === '停止' && !input) return { op: 'stop' }
  if (action === '状态' && !input) return { op: 'status' }
  if (action === '职能' && !rest.length) return { op: 'roles', code: input }
  if (action === '回放' && !input) return { op: 'detail' }
  const op = { 监听: 'watch', 单把: 'render', 回放: 'detail' }[action]
  if (!['watch', 'render', 'detail'].includes(op) || !input) throw Error(usage)
  const q = { op }
  if (/^(本地|local)$/i.test(input)) q.source = 'local'
  else {
    const link = /^[A-Za-z0-9]{16}$/.test(input) ? 'https://cn.fflogs.com/reports/' + input : input
    let f
    try {
      f = parseLink(link)
    } catch {
      throw Error(usage)
    }
    q.source = 'fflogs'
    q.url = 'https://cn.fflogs.com/reports/' + f.code
    if (op !== 'watch' && !['last', 'latest'].includes(f.fight)) {
      if (!/^[1-9]\d*$/.test(f.fight) || !Number.isSafeInteger(+f.fight))
        throw Error('战斗场次编号必须是正整数')
      q.fight = +f.fight
    }
  }
  if (op === 'watch') {
    for (const v of rest) {
      if (/^(立刻|立即|现在|now|latest)$/i.test(v)) q.latest = true
      else if (/^\d+(\.\d+)?h$/i.test(v)) q.hours = Math.min(12, Math.max(0.5, parseFloat(v)))
      else throw Error(usage)
    }
  } else if (rest.length) {
    if (
      rest.length !== 1 ||
      q.fight ||
      !/^\d+$/.test(rest[0]) ||
      !Number.isSafeInteger(+rest[0]) ||
      +rest[0] < 1
    )
      throw Error(usage)
    q.fight = +rest[0]
  }
  return q
}
