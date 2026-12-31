import { modules, pluginFor } from './plugins.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { assets } from './resources.mjs'
const read = (file) => fs.readFileSync(path.join(import.meta.dirname, file), 'utf8')
export function viewScript(id) {
  const views = id ? [pluginFor(id)] : modules
  return [read('view.js'), ...views.map(m => m.view).filter(Boolean)].join(';\n')
}
// Keep offline replays small by embedding just the 32px PNG from the application icon.
function replayIcon() {
  const ico = fs.readFileSync(path.join(import.meta.dirname, 'assets/whathappen_icon.ico'))
  for (let i = 0; i < ico.readUInt16LE(4); i++) {
    const entry = 6 + i * 16
    const offset = ico.readUInt32LE(entry + 12)
    if (ico[entry] === 32 && ico.readUInt32BE(offset) === 0x89504e47)
      return 'data:image/png;base64,' + ico.subarray(offset, offset + ico.readUInt32LE(entry + 8)).toString('base64')
  }
  return 'data:image/x-icon;base64,' + ico.toString('base64')
}
export function clip(r, full = false) {
  const warning = r.events.findLast((e) => e.warn && e.t === r.at)
  const tower = warning && r.towers.findLast((b) => b.end <= r.at + 500 && b.end >= r.at - 2500)
  const from = full
    ? (r.from ?? r.start)
    : Math.max(
        r.from ?? r.start,
        Math.min(
          r.end - 30000,
          pluginFor(r.mod).clipStart?.(r, warning) ?? Infinity,
          r.at - 2500,
          tower ? tower.start - 2000 : Infinity,
          r.events.findLast((e) => e.t === r.at && e.since)?.since ?? Infinity,
        ),
      )
  const rows = (xs) =>
    [xs.filter((x) => x[0] < from).at(-1), ...xs.filter((x) => x[0] >= from && x[0] <= r.end)].filter(
      Boolean,
    )
  const party = r.party.map((a) => ({
    job: a.job,
    role: a.role,
    name: a.role,
    track: rows(a.track),
    buffs: a.buffs
      .filter((b) => b[1] > from && b[0] <= r.end)
      .map(([s, u, n, k, d]) => [s, u, n, k.split('-')[0], d]),
  }))
  const { mod, zone, no, start, end, at, outcome, radius, center } = r
  const events = r.events
    .filter((e) => e.t >= from && e.t <= end)
    .map((e) => (e.death ? { ...e, detail: '' } : e))
  return {
    mod,
    origin: r.origin,
    display: r.display,
    zone,
    no,
    start,
    end,
    from,
    at: full && at === end ? from : Math.max(from, at),
    outcome,
    radius,
    center,
    party,
    events,
    deaths: events.filter((e) => e.death),
    signs: r.signs.filter((s) => s.end >= from),
    ...(pluginFor(mod).layers?.(r, from) ?? { anchors: [], holes: [] }),
    badges: r.badges.filter((b) => b.end >= from),
    arenas: r.arenas?.length ? rows(r.arenas) : undefined,
    aoes: (r.aoes || []).filter((a) => (a.end ?? a.hit + 380) >= from && a.start <= r.end),
    moves: (r.moves || []).filter((m) => m.t >= from - 2000 && m.t <= r.end),
    displacements: (r.displacements || []).filter((d) => d.end >= from && d.t <= r.end),
    phases: r.phases.filter(([t], i) => t <= end && (r.phases[i + 1]?.[0] ?? Infinity) > from),
    chapters: r.chapters?.filter(c => c.t >= from && c.t <= end),
    marks: rows(r.marks),
    waymarks: r.waymarks,
    casts: r.casts.filter((a) => a[0] + a[3] * 1000 >= from),
    bossHealth: (r.bossHealth || [])
      .filter(b => (!b.end || b.end > from) && b.track[0][0] <= end)
      .map(b => ({ ...b, track: rows(b.track) })),
    towers: r.towers.filter((b) => b.end + 800 >= from && b.start <= end),
    bosses: r.bosses
      .filter((b) => !b.end || b.end > from)
      .map((b) => ({ track: rows(b.track), end: b.end, ...(b.label && {label:b.label}) })),
  }
}
export function html(r, full = false) {
  const p = clip(r, full)
  const body = gzipSync(JSON.stringify({ ...p, ...assets(p) })).toString('base64')
  const boot = `(async()=>{
 const bytes=Uint8Array.from(atob('${body}'),c=>c.charCodeAt(0))
 const p=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 await load(p,null,p.at)
 menu(p)
 el('status').textContent=(p.origin==='fflogs'?('FFLogs · '+(p.display?.phaseLabels?.[p.phases[0][1]] || p.display?.name || '通用')+' · '):'离线回放 · ')+time(p.from-p.start)+' – '+time(p.end-p.start)
 sync()
 })().catch(()=>el('status').textContent='请使用新版 Edge、Chrome 或 Firefox 打开')`
  const controls = read('player.js')
    .replace(/async function poll[\s\S]*?function seek/, 'function seek')
    .split('// Desktop only')[0]
  return read('index.html')
    .replace('assets/whathappen_icon.ico', replayIcon())
    .replace(
      '<meta charset="utf-8" />',
      '<meta charset="utf-8" /><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'"><style>#pulls,#live,#export,#full{display:none!important}</style>',
    )
    .replace(
      /<script src=[\s\S]*$/,
      () => '<script>' + viewScript(p.mod) + ';\n' + controls + ';\n' + boot + '</script></html>',
    )
}
