import { Engine } from './core.mjs'
import { connect, readReport, parseLink } from './adapters/fflogs.mjs'
import { reportFight } from './adapters/fflogs-fight.mjs'
// Local fight numbers can change when the log is read again.
export const previewKey = ({report, no, id}) => report ? report + '-' + no : 'local-' + id
export function reportLink(value) {
  const link = /^[a-zA-Z0-9]{16}$/.test(value) ? 'https://cn.fflogs.com/reports/' + value : value
  parseLink(link)
  return link
}
let session,
  until = 0
export function resetSession() {
  session = null
  until = 0
}
export async function remote(value, fight, list = false) {
  const link = reportLink(value)
  if (!session || Date.now() >= until) {
    try {
      session = await connect()
    } catch (e) {
      if (e instanceof SyntaxError) throw Error('FFLogs 配置或响应格式错误')
      throw e
    }
    until = Date.now() + 900000
  }
  const result = await readReport(session, link, { fight, list }).catch((err) => {
    session = null
    throw err
  })
  if (list) return result
  return reportFight(result)
}
export async function imported(stream) {
  const engine = new Engine()
  stream.setEncoding('utf8')
  let tail = ''
  for await (const chunk of stream) {
    const lines = (tail + chunk).split(/\r?\n/)
    tail = lines.pop()
    if (tail.length > 1048576) throw Error('文件格式不正确，请选择 ACT 生成的 Network 日志文件（.log）')
    for (const line of lines) engine.line(line)
  }
  if (tail) engine.line(tail)
  if (!engine.history.length && !engine.active) throw Error('没有识别到战斗，请检查 ACT 日志')
  return engine.active ? [...engine.history, engine.active] : engine.history
}
export const fightScope = (p, scope) => (p.report ? scope + '-fflogs-' + p.report : scope)
