import { forReport } from './plugins.mjs'
import { review } from './core.mjs'
import { fightScope } from './inputs.mjs'
import { phaseReport, reportFight } from './adapters/fflogs-fight.mjs'
import { html } from './replay.mjs'
import { fileURLToPath } from 'node:url'
import { connect, parseLink, readReport } from './adapters/fflogs.mjs'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'
const inc = (d, k) => (d[k] = (d[k] || 0) + 1)
export function inspect({ code, fight, actors, events, start, end, pages }) {
  const plugin = forReport(fight.encounterID).report
  const actorsById = new Map(actors.map((a) => [a.id, a]))
  const types = Object.create(null),
    fields = Object.create(null),
    hints = Object.create(null)
  const coords = new Map(),
    facings = new Map(),
    hits = [],
    casts = [],
    deaths = []
  const party = fight.friendlyPlayers
    .map((id) => actorsById.get(id))
    .filter((a) => a?.type === 'Player' && a.subType !== 'LimitBreak')
  const label = (id) => {
    const a = actorsById.get(id)
    return a?.type === 'Player' ? (a.subType || 'Player') + ' #' + id : 'NPC ' + (a?.gameID ?? '?')
  }
  const xy = (r, id, t, where) => {
    if (!r || !Number.isFinite(id)) return
    const record = (map, v) => {
      const samples = map.get(id) || []
      samples.push(v)
      map.set(id, samples)
    }
    if (Number.isFinite(r.x) && Number.isFinite(r.y)) {
      inc(fields, where + '.xy')
      record(coords, [t, r.x, r.y])
    }
    for (const k of ['facing', 'heading', 'rotation', 'direction'])
      if (Number.isFinite(r[k])) {
        inc(fields, where + '.' + k)
        record(facings, [t, r[k]])
      }
  }
  for (const e of events) {
    const t = e.timestamp - fight.startTime,
      type = String(e.type),
      ability = e.abilityGameID ?? e.ability?.guid
    inc(types, type)
    for (const [key, val] of Object.entries(e)) {
      if (/marker|raidicon|headicon|tether|waymark|targetmark|signID/i.test(key))
        inc(hints, type + '.' + key)
      if (val && typeof val === 'object')
        for (const k of Object.keys(val))
          if (/mark|raidicon|tether|signID/i.test(k)) inc(hints, type + '.' + key + '.' + k)
    }
    if (/marker|raidicon|headicon|tether|waymark|targetmark|^sign$/i.test(type)) inc(hints, type)
    xy(e.sourceResources, e.sourceID, t, 'sourceResources')
    xy(e.targetResources, e.targetID, t, 'targetResources')
    xy(e.source, e.sourceID, t, 'source')
    xy(e.target, e.targetID, t, 'target')
    // Top-level cast coordinates may be ground targets. Do not attribute them to a player.
    if (Number.isFinite(e.x) && Number.isFinite(e.y)) inc(fields, type + '.xy')
    if (Number.isFinite(e.facing) || Number.isFinite(e.heading)) inc(fields, type + '.facing/heading')
    if (type === 'death') deaths.push({ ms: t, player: label(e.targetID) })
    plugin?.inspectEvent?.({ability,type,e,t,hits,casts,label})
  }
  const samples = (id) => {
    const a = coords.get(id) || [],
      b = facings.get(id) || []
    return {
      actor: label(id),
      xyTimes: new Set(a.map((v) => v[0])).size,
      xyExample: a[0]?.slice(1) ?? null,
      faceTimes: new Set(b.map((v) => v[0])).size,
      faceExample: b[0]?.[1] ?? null,
    }
  }
  return {
    code,
    fight: fight.id,
    kill: fight.kill,
    rangeMs: [start - fight.startTime, end - fight.startTime],
    pages,
    eventCount: events.length,
    types,
    fields,
    markerOrLinkCandidates: hints,
    players: party.map((a) => samples(a.id)),
    mechanics: actors.filter((a) => plugin?.mechanics.includes(a.gameID)).map((a) => samples(a.id)),
    deaths,
    ...plugin?.diagnostics?.(hits, casts),
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const value = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined)
  try {
    const interactive = args.includes('--interactive')
    const phase = Number(value('--phase') ?? 0)
    if (interactive) {
      const { createInterface } = await import('node:readline/promises')
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      try {
        const url = await rl.question(
          '粘贴 FFLogs 报告链接，按回车读取' + (phase ? ' P' + phase : '整把') + '：',
        )
        const fight = await rl.question('Fight ID（回车使用链接指定场次或最后一把）：')
        args.unshift(url.trim())
        if (fight.trim()) args.push('--fight', fight.trim())
        args.push('--replay')
      } finally {
        rl.close()
      }
    }
    const link = args[0]
    parseLink(link)
    const result = await readReport(await connect(), link, {
      list: args.includes('--list'),
      phase: value('--phase'),
      fight: value('--fight'),
    })
    const report = Array.isArray(result) ? result : inspect(result)
    if (args.includes('--replay') && !Array.isArray(result)) {
      const p = phase ? null : reportFight(result)
      const r = p
        ? review(p, true, fightScope(p, 'desktop'))
        : phaseReport(result, phase)
      const dir = new URL('./renders/', import.meta.url)
      fs.mkdirSync(dir, { recursive: true })
      const target = new URL(
        'WhatHappen-FFLogs-' +
          result.code +
          '-' +
          result.fight.id +
          (phase ? '-P' + phase : '-Full') +
          '.html',
        dir,
      )
      const file = fileURLToPath(target)
      report.review = forReport(result.fight.encounterID).report?.summary?.(r, phase, file) ??
        { file, summary: r.text, phases: r.phases.length }
      fs.writeFileSync(target, html(r, true))
      console.error(report.review.file)
    }
    const json = JSON.stringify(report, null, 2)
    if (!Array.isArray(result)) {
      const dir = new URL('./cache/', import.meta.url)
      fs.mkdirSync(dir, { recursive: true })
      const file = path.join(
        'fflogs-' + result.code + '-' + result.fight.id + '-' + result.start + '.json',
      )
      fs.writeFileSync(new URL(file, dir), json)
      console.error('统计已保存至 cache/' + file)
    }
    if (interactive) {
      const { spawn } = await import('node:child_process')
      spawn('explorer.exe', [report.review.file], { windowsHide: true, stdio: 'ignore' }).unref()
    } else console.log(json)
  } catch (error) {
    console.error(error instanceof SyntaxError ? '请检查配置或接口返回的 JSON 格式' : error.message)
    process.exitCode = 1
  }
}
