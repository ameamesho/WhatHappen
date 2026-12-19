import { forReport } from '../plugins.mjs'
// Public reports only. Never forward credentials to the pasted URL.
import fs from 'node:fs'
import { getValidOAuthToken } from './fflogs-auth.mjs'
const origin = 'https://www.fflogs.com'
export function parseLink(input) {
  const url = new URL(input)
  const match = url.pathname.match(/^\/reports\/([A-Za-z0-9]{16})(?:\/|$)/)
  if (
    url.protocol !== 'https:' ||
    !['fflogs.com', 'www.fflogs.com', 'cn.fflogs.com'].includes(url.hostname) ||
    !match
  )
    throw Error('需要 FFLogs 报告链接')
  return {
    code: match[1],
    fight:
      url.searchParams.get('fight') || new URLSearchParams(url.hash.slice(1)).get('fight') || 'last',
  }
}
export async function connect() {
  let apiBase = origin + '/api/v2/client'
  let token = ''
  const oauth = await getValidOAuthToken()
  if (oauth) {
    token = oauth.accessToken
    apiBase = oauth.origin + '/api/v2/user'
  } else {
    const config = new URL('../fflogs.local.json', import.meta.url)
    const stored = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config, 'utf8')) : {}
    const id = process.env.FFLOGS_CLIENT_ID || stored.clientId
    const secret = process.env.FFLOGS_CLIENT_SECRET || stored.clientSecret
    token = process.env.FFLOGS_ACCESS_TOKEN
    if (!token) {
      if (!id || !secret)
        throw Error('请先登录 FFLogs 账号（在「解析日志」或「设置 → 账号连接」中点击登录 FFLogs）')
      const res = await fetch(origin + '/oauth/token', {
        method: 'POST',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
        },
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) throw Error('FFLogs 授权失败（状态码 ' + res.status + '），请检查网络或重新登录')
      token = (await res.json()).access_token
      if (!token) throw Error('FFLogs 登录未完成，请重试')
    }
  }
  return async (query, variables) => {
    const res = await fetch(apiBase, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(45000),
    })
    if (res.status === 429)
      throw Error('FFLogs 本小时请求额度已用完，请稍后再试或在 fflogs.local.json 中配置自己的 API 密钥')
    if (!res.ok) throw Error('读取 FFLogs 数据失败（状态码 ' + res.status + '），请稍后重试')
    const json = await res.json()
    if (json.errors?.length) throw Error(json.errors[0].message)
    const report = json.data?.reportData?.report
    if (!report) throw Error('无法查看该报告，请确认链接无误且报告已公开（私人报告需先登录对应账号）')
    return report
  }
}
const summary = `query RaidScope($code:String!){reportData{report(code:$code){
 startTime fights{id encounterID startTime endTime kill friendlyPlayers phaseTransitions{id startTime}}
 masterData{actors{id gameID type subType} abilities{gameID name}}
}}}`
const page = `query RaidEvents($code:String!,$ids:[Int!]!,$start:Float!,$end:Float!){
 reportData{report(code:$code){events(fightIDs:$ids,startTime:$start,endTime:$end,
 includeResources:true,useActorIDs:true,useAbilityIDs:true,translate:false,limit:10000){
 data nextPageTimestamp
 }}}}`
export async function readReport(query, link, options = {}) {
  const { code, fight } = parseLink(link)
  const report = await query(summary, { code })
  const fights = report.fights.filter((f) => f.encounterID > 0)
  if (options.list)
    return fights.map((f, i) => ({
      no: i + 1,
      fight: f.id,
      encounter: f.encounterID,
      kill: f.kill,
      seconds: Math.round((f.endTime - f.startTime) / 1000),
      phase: f.phaseTransitions?.at(-1)?.id,
    }))
  const label = forReport(options.encounter).manifest?.shortName ?? '所选副本'
  const requested = options.fight || fight
  const latest = ['last', 'latest'].includes(requested)
  const f = latest
    ? fights.findLast((row) => !options.encounter || row.encounterID === options.encounter)
    : fights.find((x) => x.id === Number(requested))
  if (options.encounter && latest && !f) throw Error('报告中没有' + label + '战斗')
  if (!f) throw Error('没有匹配的战斗，请核对链接中的场次编号')
  if (options.encounter && f.encounterID !== options.encounter) throw Error('指定战斗不属于' + label)
  const phases = f.phaseTransitions || []
  const phase = Number(options.phase)
  const idx = phases.findIndex((x) => x.id === phase)
  if (options.phase != null && idx === -1) throw Error('这把没有对应的阶段记录')
  const start = idx < 0 ? f.startTime : phases[idx].startTime,
    end = idx < 0 ? f.endTime : (phases[idx + 1]?.startTime ?? f.endTime)
  let cursor = start,
    pages = 0
  const events = []
  for (;;) {
    if (++pages > 100) throw Error('这场战斗的记录数据过多，超出单次读取上限')
    const result = await query(page, { code, ids: [f.id], start: cursor, end })
    if (!Array.isArray(result.events?.data)) throw Error('FFLogs 返回的数据格式异常，请稍后重试')
    events.push(...result.events.data.filter((e) => e.timestamp >= start && e.timestamp < end))
    const next = result.events.nextPageTimestamp
    if (next == null || next >= end) break
    if (!Number.isFinite(next) || next <= cursor) throw Error('FFLogs 数据读取中断，请稍后重试')
    cursor = next
  }
  return {
    code,
    fight: f,
    actors: report.masterData.actors,
    abilities: report.masterData.abilities,
    events,
    start,
    end,
    pages,
  }
}
