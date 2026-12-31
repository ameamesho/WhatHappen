const encounterViews = new Map()
function registerView(id, renderer) {
  encounterViews.set(id, renderer)
}
function phaseName(p, phase) {
  return p.display?.phaseNames?.[phase] || 'P' + phase
}
const cv = document.querySelector('canvas'),
  g = cv.getContext('2d')
const THEMES = {
  dark: {
    bg: '#09090b',
    panel: '#111113',
    card: '#161619',
    cardFocus: '#1e1e22',
    border: '#26262a',
    borderStrong: '#3f3f46',
    focusBorder: '#fafafa',
    text: '#fafafa',
    textSub: '#a1a1aa',
    muted: '#71717a',
    track: '#27272a',
    chip: '#1c1c20',
    chipHover: '#2a2a30',
    chipActive: '#fafafa',
    chipActiveText: '#09090b',
    danger: '#f87171',
    warn: '#fbbf24',
    ok: '#e4e4e7',
    tank: '#60a5fa',
    healer: '#4ade80',
    dps: '#f87171',
    mp: '#a78bfa',
    tokenEdge: '#09090b',
    badgeBg: '#09090be8',
    badgeBorder: '#3f3f46',
    badgeText: '#fafafa',
    wmBg: '#111113',
    holeBg: '#140a24',
    anchorBg: '#18181b',
    mapWash: '#09090b22',
  },
  light: {
    bg: '#f4f4f5',
    panel: '#ffffff',
    card: '#fafafa',
    cardFocus: '#f0f0f3',
    border: '#e4e4e7',
    borderStrong: '#d4d4d8',
    focusBorder: '#09090b',
    text: '#09090b',
    textSub: '#52525b',
    muted: '#71717a',
    track: '#e4e4e7',
    chip: '#f4f4f5',
    chipHover: '#e4e4e7',
    chipActive: '#09090b',
    chipActiveText: '#ffffff',
    danger: '#dc2626',
    warn: '#d97706',
    ok: '#18181b',
    tank: '#2563eb',
    healer: '#16a34a',
    dps: '#dc2626',
    mp: '#7c3aed',
    tokenEdge: '#ffffff',
    badgeBg: '#18181be8',
    badgeBorder: '#3f3f46',
    badgeText: '#fafafa',
    wmBg: '#18181b',
    holeBg: '#140a24',
    anchorBg: '#18181b',
    mapWash: '#09090b08',
  },
}
let theme = 'dark'
const getTheme = () => THEMES[theme] || THEMES.dark
const FONT = '"Segoe UI", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif'
const BUFF_X = 830,
  BUFF_MAX_W = 500,
  BUFF_W = 24,
  BUFF_GAP = 4,
  BUFF_STEP = BUFF_W + BUFF_GAP,
  BUFF_SLOTS = Math.floor((BUFF_MAX_W + BUFF_GAP) / BUFF_STEP)

const time = (t) => Math.floor(t / 60000) + ':' + String(Math.floor(t / 1000) % 60).padStart(2, '0')
function fmtBuffShort(ms) {
  if (ms > 999000) return '∞'
  const s = Math.max(1, Math.ceil(ms / 1000))
  if (s >= 100) return Math.ceil(s / 60) + 'm'
  return String(s)
}
function fmtBuffFull(ms) {
  if (ms > 999000) return '永久'
  const s = Math.max(0, Math.ceil(ms / 1000))
  if (s >= 60) return Math.floor(s / 60) + 'm ' + (s % 60) + 's'
  return s + 's'
}
function activeBuffs(a, t) {
  return a.buffs.filter((b) => b[0] <= t && t < b[1]).sort((x, y) => x[1] - y[1])
}
function box(x, y, w, h, c, r = 8) {
  g.fillStyle = c
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}
function strokeBox(x, y, w, h, c, r = 8, lw = 1) {
  g.strokeStyle = c
  g.lineWidth = lw
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.stroke()
}
function text(s, x, y, size = 16, c = getTheme().text, align = 'left', bold = false, max = 1350) {
  g.fillStyle = c
  g.font = (bold ? '600 ' : '') + size + 'px ' + FONT
  g.textAlign = align
  g.textBaseline = 'middle'
  g.fillText(s, x, y, max)
}
function upper(rows, t) {
  let i = 0,
    j = rows.length
  while (i < j) {
    let m = (i + j) >> 1
    if (rows[m][0] <= t) i = m + 1
    else j = m
  }
  return i
}
function last(rows, t) {
  return rows[upper(rows, t) - 1]
}
function sampleAt(track, t) {
  const i = upper(track, t),
    v = track[i - 1],
    n = track[i]
  if (!v || !n) return v
  const dt = n[0] - v[0]
  const dist = Math.hypot(n[1] - v[1], n[2] - v[2])
  if (dt <= 0 || dt > 1200 || dist > 16) return v
  const r = (t - v[0]) / dt
  return [
    t,
    v[1] + r * (n[1] - v[1]),
    v[2] + r * (n[2] - v[2]),
    v[3] + r * Math.atan2(Math.sin(n[3] - v[3]), Math.cos(n[3] - v[3])),
  ]
}
function point(a, t) {
  const i = upper(a.track, t),
    v = a.track[i - 1],
    n = a.track[i]
  if (!v) return
  const base = sampleAt(a.track, t) || v
  // Keep the recorded contact point exact while easing back to the usual filter.
  const hitDistance = Math.min(v[7] === 2 ? t - v[0] : Infinity, n?.[7] === 2 ? n[0] - t : Infinity)
  const blend = Math.min(1, hitDistance / 80)
  // Skip cross-boundary smoothing during dashes, knockbacks, or teleports (> 13 m/s).
  if (n && n[0] > v[0]) {
    const segSpeed = (Math.hypot(n[1] - v[1], n[2] - v[2]) * 1000) / (n[0] - v[0])
    if (segSpeed > 13) return [v[0], base[1], base[2], base[3], ...v.slice(4)]
  }
  let x = 0,
    y = 0,
    w = 0,
    s = 0,
    c = 0
  for (let k = -2; k <= 2; k++) {
    const q = sampleAt(a.track, t + k * 40)
    if (!q || Math.hypot(q[1] - base[1], q[2] - base[2]) > 2.0) continue
    const wt = 3 - Math.abs(k)
    x += q[1] * wt
    y += q[2] * wt
    s += Math.sin(q[3]) * wt
    c += Math.cos(q[3]) * wt
    w += wt
  }
  if (!w) return [v[0], base[1], base[2], base[3], ...v.slice(4)]
  return [v[0], base[1] + (x / w - base[1]) * blend, base[2] + (y / w - base[2]) * blend,
    Math.atan2(s, c), ...v.slice(4)]
}
const fallbackSigns = [
  '攻1',
  '攻2',
  '攻3',
  '攻4',
  '攻5',
  '链1',
  '链2',
  '链3',
  '禁1',
  '禁2',
  '□',
  '○',
  '×',
  '△',
  '攻6',
  '攻7',
  '攻8',
]
function headSign(n, x, y, w) {
  const icon = signIcons[n]
  if (icon) g.drawImage(icon, x - w / 2, y - w / 2, w, w)
  else {
    const T = getTheme()
    box(x - 15, y - 10, 30, 20, T.badgeBg, 4)
    strokeBox(x - 15, y - 10, 30, 20, T.badgeBorder, 4, 1)
    text(fallbackSigns[n], x, y, 12, T.badgeText, 'center', true)
  }
}
function mahjong(n, x, y) {
  const icon = signIcons['mj' + n]
  if (!icon) {
    const T = getTheme()
    box(x - 12, y - 12, 24, 24, T.badgeBg, 6)
    strokeBox(x - 12, y - 12, 24, 24, T.badgeBorder, 6, 1)
    text(String(n), x, y, 15, T.badgeText, 'center', true)
    return
  }
  const width = (icon.naturalWidth * 24) / icon.naturalHeight
  g.save()
  g.shadowColor = 'rgba(0,0,0,0.75)'
  g.shadowBlur = 4
  g.drawImage(icon, x - width / 2, y - 12, width, 24)
  g.restore()
}
let signIcons = {},
  actionIcons = {}
let backgrounds = {},
  jobIcons = {},
  icons = {}
async function decode(src) {
  const im = new Image()
  im.src = src
  await im.decode()
  return im
}
async function decodeSet(entries) {
  return Object.fromEntries(
    await Promise.all(Object.entries(entries).map(async ([k, url]) => [k, await decode(url)])),
  )
}
let ringImage, ringSource
let data,
  now,
  focus = -1,
  trail = true,
  showAoes = true,
  buffHits = [],
  playerHits = [],
  hoverHit = null,
  openOverflow = -1
let mapZoom = null
function setTheme(name) {
  theme = name === 'light' ? 'light' : 'dark'
  if (data) draw(now)
}
async function load(p, url, t) {
  data = p
  now = t ?? p.at
  if (p.ring && p.ring !== ringSource) {
    ringImage = await decode(p.ring)
    ringSource = p.ring
  }
  backgrounds = await decodeSet(p.maps || { 1: url })
  icons = await decodeSet(p.images || {})
  signIcons = await decodeSet(p.signIcons || {})
  jobIcons = await decodeSet(p.jobIcons || {})
  actionIcons = await decodeSet(p.actionIcons || {})
  draw(now)
}
function waymarksAt(p, t) {
  const [, log = {}, removed = []] = last(p.marks, t) || []
  const { mode = 'auto', groups = [], selected = 0 } = p.waymarks || {}
  const group = groups[selected]
  const marks = mode === 'only' ? {} : { ...log }
  let added = 0
  if (mode !== 'log' && group)
    group.points.forEach((pair, i) => {
      if (!pair || marks[i] || (mode === 'auto' && removed.includes(String(i)))) return
      marks[i] = pair
      added++
    })
  const count = Object.keys(marks).length
  const source = added
    ? (count > added ? '日志 + ' : '') + (group.builtin ? '预设' : '自定义')
    : count
      ? '日志'
      : '无'
  return { marks, source, count }
}
function bossCastAt(casts, t) {
  const row = casts?.findLast(([start, , , seconds, boss, cancelled]) =>
    boss !== false && start <= t && t < start + seconds * 1000 && t < (cancelled ?? Infinity))
  if (!row) return null
  const [start, actor, skill, seconds] = row
  const duration = seconds * 1000
  return {
    label: /^\d+$/.test(actor) ? skill : actor + ' · ' + skill,
    progress: (t - start) / duration,
    remaining: (Math.ceil((start + duration - t) / 100) / 10).toFixed(1) + 's',
  }
}
function drawBossCast(cast, T) {
  const x = 415, y = 105, width = 293
  text(cast.label, x, 91, 14, T.text, 'left', true, width - 60)
  text(cast.remaining, x + width, 91, 15, T.warn, 'right', true)
  box(x, y, width, 6, T.track, 3)
  const filled = width * cast.progress
  if (filled > 0) {
    const gradient = g.createLinearGradient(x, y, x + width, y)
    gradient.addColorStop(0, '#ea8429')
    gradient.addColorStop(1, T.warn)
    box(x, y, filled, 6, gradient, 3)
  }
}
function drawBossHealth(p, t, T) {
  const phase = last(p.phases, t)?.[1]
  const bars = (p.bossHealth || [])
    .filter(b => b.phase === phase && b.track[0]?.[0] <= t && (!b.end || t < b.end))
    .sort((a, b) => a.order - b.order)
    .slice(0, 2)
  const dual = bars.length === 2 || encounterViews.get(p.mod)?.dual?.(phase)
  const width = dual ? 141 : 293
  bars.forEach((bar, i) => {
    const x = 46 + 152 * (encounterViews.get(p.mod)?.dual && dual ? bar.order : i)
    const hp = last(bar.track, t)[1]
    const fraction = Math.min(1, hp / bar.max)
    const pct = hp && fraction < 0.001 ? '<0.1%' : (fraction * 100).toFixed(1) + '%'
    text(bar.name, x, 91, 14, T.text, 'left', true, dual ? 82 : 123)
    if (!dual) text(hp.toLocaleString('en-US'), x + width - 64, 91, 13, T.textSub, 'right', false, 97)
    text(pct, x + width, 91, 14, T.text, 'right', true)
    box(x, 105, width, 6, T.track, 3)
    if (fraction > 0) box(x, 105, width * fraction, 6, T.danger, 3)
  })
}
function drawAbyss(x, y, inner, outer) {
  g.translate(x, y)
  const edge = inner / outer
  const haze = g.createRadialGradient(0, 0, 0, 0, 0, outer)
  for (const [at, color] of [
    [0, '#02020c'], [0.52, '#070417'], [edge - 0.04, '#160a2c'],
    [edge - 0.01, '#351b63'], [edge, '#975bea'], [edge + 0.045, '#7632d6d9'],
    [0.88, '#50178db8'], [0.97, '#8c259cc9'], [1, '#eb83ff'],
  ]) haze.addColorStop(at, color)
  g.fillStyle = haze
  g.beginPath()
  g.arc(0, 0, outer, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = '#f491ff'
  g.lineWidth = 1.5
  g.stroke()
  g.lineCap = 'round'
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    g.beginPath()
    g.arc(0, 0, inner * (1.04 + 0.04 * Math.cos(i * 4)), a, a + 0.22 + 0.14 * Math.sin(i * 5))
    g.strokeStyle = i % 3 ? '#c07eff9c' : '#ffd5ffcc'
    g.lineWidth = i % 3 ? 1.5 : 2.5
    g.stroke()
  }
}

function drawCrystal(element, x, y) {
  const [points, glow, rim, body, dark] = {
    water: [[[-19,-19],[19,-19],[19,19],[-19,19]], '#438cff','#bfebff','#478ad6','#071936'],
    fire: [[[0,-28],[25,17],[-25,17]], '#ff3523','#ffce87','#ff6421','#510b10'],
    wind: [[[0,-25],[25,0],[0,25],[-25,0]], '#16e1a2','#b3ffe0','#28bc95','#00352c'],
  }[element]
  g.translate(x,y)
  g.beginPath()
  for(const pt of points) g.lineTo(...pt)
  g.closePath()
  g.lineJoin='round'
  g.fillStyle=dark+'ed'
  g.fill()
  g.shadowColor=glow
  g.shadowBlur=9
  g.strokeStyle=glow
  g.lineWidth=5
  g.stroke()
  g.strokeStyle=rim
  g.lineWidth=2
  g.stroke()
  g.translate(0,element==='fire'?2:0)
  const orb=g.createRadialGradient(-4,-6,0,0,0,13)
  for(const [at,c] of [[0,'white'],[0.19,rim],[0.5,body],[0.86,dark],[1,glow]]) orb.addColorStop(at,c)
  g.fillStyle=orb
  g.beginPath()
  g.arc(0,0,13,0,Math.PI*2)
  g.fill()
  g.shadowBlur=0
  g.beginPath()
  g.arc(0,0,10,0.24,1.28)
  g.stroke()
  g.fillStyle='#fff'
  g.beginPath()
  g.ellipse(-4,-6,4,2.3,-0.55,0,Math.PI*2)
  g.fill()
}

const EXA_PALETTE = [
  { hex: '#facc15', rgb: '250, 204, 21', rimBg: '#854d0e' },
  { hex: '#38bdf8', rgb: '56, 189, 248', rimBg: '#0c4a6e' },
  { hex: '#e879f9', rgb: '232, 121, 249', rimBg: '#701a75' },
]

function traceScallopUnion(tiles, r, ang, X, Y, scale) {
  const R = r * scale
  if (tiles.length === 1) {
    g.arc(X(tiles[0].x), Y(tiles[0].y), R, 0, Math.PI * 2)
    return
  }
  const step = Math.hypot(tiles[1].x - tiles[0].x, tiles[1].y - tiles[0].y)
  if (step >= 2 * r - 1e-3) {
    for (const q of tiles) {
      const qx = X(q.x), qy = Y(q.y)
      g.moveTo(qx + R, qy)
      g.arc(qx, qy, R, 0, Math.PI * 2)
    }
    return
  }
  const alpha = Math.acos(Math.min(1, step / (2 * r)))
  const n = tiles.length
  g.arc(X(tiles[0].x), Y(tiles[0].y), R, ang + alpha, ang + Math.PI * 2 - alpha, false)
  for (let i = 1; i < n - 1; i++)
    g.arc(X(tiles[i].x), Y(tiles[i].y), R, ang + Math.PI + alpha, ang + Math.PI * 2 - alpha, false)
  g.arc(X(tiles[n - 1].x), Y(tiles[n - 1].y), R, ang + Math.PI + alpha, ang + Math.PI * 3 - alpha, false)
  for (let i = n - 2; i >= 1; i--)
    g.arc(X(tiles[i].x), Y(tiles[i].y), R, ang + alpha, ang + Math.PI - alpha, false)
  g.closePath()
}

function drawExaCenterLine(t0, t1, ang, X, Y, color, alpha, lw) {
  const x0 = X(t0.x), y0 = Y(t0.y)
  const x1 = X(t1.x), y1 = Y(t1.y)
  g.save()
  g.globalAlpha = alpha
  g.beginPath()
  g.moveTo(x0, y0)
  g.lineTo(x1, y1)
  g.setLineDash([7, 7])
  g.strokeStyle = color
  g.lineWidth = lw
  g.stroke()
  g.setLineDash([])
  const len = Math.hypot(x1 - x0, y1 - y0)
  const dx = Math.cos(ang), dy = Math.sin(ang)
  for (let d = 55; d < len - 35; d += 92) {
    const px = x0 + dx * d, py = y0 + dy * d
    g.save()
    g.translate(px, py)
    g.rotate(ang)
    g.beginPath()
    g.moveTo(-5, -5.5)
    g.lineTo(3, 0)
    g.lineTo(-5, 5.5)
    g.strokeStyle = color
    g.lineWidth = lw + 0.5
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.stroke()
    g.restore()
  }
  g.restore()
}

// Intersect the actual route with the rim. Projecting radially would move
// the chevrons off their lanes, especially for starts far outside the arena.
function drawFireDirection(a, X, Y, cx = 100, cy = 100, urgency = 0) {
  const dx = Math.cos(a.angle), dy = Math.sin(a.angle)
  const x = a.x - cx, y = a.y - cy, cross = x * dy - y * dx
  if (Math.abs(cross) > 19.5) return
  const d = -(x * dx + y * dy) - Math.sqrt(19.5 ** 2 - cross ** 2)
  const rx = X(a.x + d * dx), ry = Y(a.y + d * dy)
  const wave = a.wave || 1
  const pal = EXA_PALETTE[(wave - 1) % EXA_PALETTE.length]
  g.save()
  g.globalAlpha = urgency === 0 ? 1 : urgency === 1 ? 0.94 : 0.85
  g.save()
  g.translate(rx, ry)
  g.rotate(a.angle)
  g.beginPath()
  g.arc(0, 0, 15, 0, 2 * Math.PI)
  g.fillStyle = pal.rimBg
  g.fill()
  g.lineWidth = 2.4
  g.strokeStyle = pal.hex
  g.stroke()
  g.lineJoin = 'round'
  g.lineCap = 'round'
  g.lineWidth = 3.2
  for (const ox of [-6.5, 0.5]) {
    g.beginPath()
    g.moveTo(ox, -6.5)
    g.lineTo(ox + 6.5, 0)
    g.lineTo(ox, 6.5)
    g.strokeStyle = ox < 0 ? pal.hex : '#ffffff'
    g.stroke()
  }
  g.restore()
  if (a.wave != null) {
    const ocx = X(cx), ocy = Y(cy)
    const vx = ocx - rx, vy = ocy - ry
    const vlen = Math.hypot(vx, vy) || 1
    const bx = rx + (vx / vlen) * 18, by = ry + (vy / vlen) * 18
    g.beginPath()
    g.arc(bx, by, 9, 0, Math.PI * 2)
    g.fillStyle = '#09090be8'
    g.fill()
    g.lineWidth = 1.6
    g.strokeStyle = pal.hex
    g.stroke()
    g.fillStyle = pal.hex
    g.font = '700 11.5px "Segoe UI", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(String(wave), bx, by + 0.5)
  }
  g.restore()
}

function draw(t) {
  const renderer = encounterViews.get(data?.mod)
  const p = data
  if (!p) return
  const T = getTheme()
  now = Math.max(p.from ?? p.start, Math.min(t, p.end))
  t = now
  buffHits = []
  playerHits = []

  // Background
  box(0, 0, 1380, 850, T.bg, 0)

  // Minimalist Header Bar
  const hasControls = !!document.getElementById('timeJump')
  text('WhatHappen', 28, 36, 15, T.text, 'left', true)
  box(146, 26, 1, 20, T.borderStrong, 0)
  text(p.zone.name, 162, 36, 20, T.text, 'left', true, 480)
  const metaText =
    '#' + p.no + '  ·  ' + (p.mod !== 'generic' ? phaseName(p,last(p.phases, t)[1]) : '通用') + '  ·  ' + p.outcome
  text(
    metaText,
    hasControls ? 1352 : 728,
    36,
    15,
    p.outcome === '团灭' ? T.danger : T.textSub,
    'right',
    false,
  )
  if (!hasControls)
    text(time(t - p.start) + '  /  ' + time(p.end - p.start), 1352, 36, 20, T.text, 'right', true)

  // Main Panels
  box(25, 73, 704, 750, T.panel, 12)
  strokeBox(25.5, 73.5, 703, 749, T.border, 12, 1)
  box(746, 73, 609, 750, T.panel, 12)
  strokeBox(746.5, 73.5, 608, 749, T.border, 12, 1)

  const points = p.party.map((a) => point(a, t)),
    valid = points.filter(Boolean)
  const { marks } = waymarksAt(p, t)
  const field = Object.values(marks)
  const mid = (i) => valid.reduce((s, v) => s + v[i], 0) / (valid.length || 1)
  const [cx, cy] =
      p.center ||
      (field.length >= 2
        ? [0, 1].map((i) => field.reduce((sum, m) => sum + m[i], 0) / field.length)
        : [mid(1), mid(2)]),
    radius =
      p.radius ||
      Math.max(
        20,
        ...field.map(([x, y]) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) + 3),
        ...valid.map((v) => Math.max(Math.abs(v[1] - cx), Math.abs(v[2] - cy)) + 3),
      )
  const scale = 308 / radius,
    X = (x) => 377 + (x - cx) * scale,
    Y = (y) => 423 + (y - cy) * scale

  // Arena Viewport
  g.save()
  if (mapZoom) {
    box(0,0,1380,850,T.panel,0)
    g.translate(690,425)
    g.scale(mapZoom.scale,mapZoom.scale)
    g.translate(-mapZoom.x,-mapZoom.y)
  }
  g.beginPath()
  g.rect(32, 80, 688, 684)
  g.clip()
  let bg = backgrounds[last(p.phases, t)[1]] || Object.values(backgrounds)[0]
  let drewArena = false
  if (p.arenas?.length) {
    const ai = upper(p.arenas, t)
    const cur = p.arenas[ai - 1] || p.arenas[0]
    const prev = p.arenas[ai - 2]
    const curImg = backgrounds[cur[1]] || bg
    const prevImg = prev && backgrounds[prev[1]]
    const fade = cur[2] || 0
    const dtFade = t - cur[0]
    if (curImg) {
      bg = curImg
      if (prevImg && fade > 0 && dtFade >= 0 && dtFade < fade) {
        const r = dtFade / fade
        const ease = r * r * (3 - 2 * r)
        g.save()
        g.globalAlpha = 1 - ease
        g.drawImage(prevImg, 69, 115, 616, 616)
        g.globalAlpha = ease
        g.drawImage(curImg, 69, 115, 616, 616)
        g.restore()
      } else {
        g.drawImage(curImg, 69, 115, 616, 616)
      }
      drewArena = true
    }
  }
  if (!bg) {
    g.restore()
    return
  }
  if (!drewArena) g.drawImage(bg, 69, 115, 616, 616)
  if (bg.src.startsWith('data:image/png')) {
    box(69, 115, 616, 616, T.mapWash, 0)
    strokeBox(69.5, 115.5, 615, 615, T.border, 4, 1)
  } else if (bg.src.startsWith('data:image/webp') || renderer?.roundArena) {
    g.beginPath()
    g.arc(377, 423, 308, 0, Math.PI * 2)
    g.strokeStyle = T.border
    g.lineWidth = 1
    g.stroke()
  } else {
    strokeBox(69.5, 115.5, 615, 615, T.border, 4, 1)
  }

  const activeAoes = []
  // Generic AoE Mechanic Layer (above arena background, below boss ring / waymarks / players)
  if (showAoes && p.aoes?.length) {
    const traceAoePath = (a) => {
      if (a.centers) {
        // One path with opposite inner winding gives the union of overlapping rings.
        for (const [x, y] of a.centers) traceAoePath({ ...a, centers: null, x, y })
        return
      }
      const ax = X(a.x),
        ay = Y(a.y)
      if (a.kind === 'circle') {
        const rr = a.r * scale
        g.moveTo(ax + rr, ay)
        g.arc(ax, ay, rr, 0, Math.PI * 2)
      } else if (a.kind === 'donut') {
        const ro = a.r * scale,
          ri = (a.rIn || 0) * scale
        g.moveTo(ax + ro, ay)
        g.arc(ax, ay, ro, 0, Math.PI * 2, false)
        if (ri > 0) {
          g.moveTo(ax + ri, ay)
          g.arc(ax, ay, ri, 0, Math.PI * 2, true)
        }
      } else if (a.kind === 'cone') {
        const rr = a.r * scale,
          half = (a.spread ?? Math.PI / 2) / 2,
          ang = a.angle || 0
        g.moveTo(ax, ay)
        g.arc(ax, ay, rr, ang - half, ang + half)
        g.closePath()
      } else if (a.kind === 'rect') {
        const hw = ((a.w || 4) * scale) / 2,
          len = (a.len || 40) * scale,
          ang = a.angle || 0,
          ca = Math.cos(ang),
          sa = Math.sin(ang)
        const x0 = a.centered ? -len / 2 : 0,
          x1 = a.centered ? len / 2 : len
        const pt = (lx, ly) => [ax + lx * ca - ly * sa, ay + lx * sa + ly * ca]
        const [p0x, p0y] = pt(x0, -hw),
          [p1x, p1y] = pt(x1, -hw),
          [p2x, p2y] = pt(x1, hw),
          [p3x, p3y] = pt(x0, hw)
        g.moveTo(p0x, p0y)
        g.lineTo(p1x, p1y)
        g.lineTo(p2x, p2y)
        g.lineTo(p3x, p3y)
        g.closePath()
      }
    }
    const aoeCenter = (a) => {
      if (a.kind === 'cone') {
        const dist = Math.min(a.r * 0.45, radius * 0.56) * scale
        return [X(a.x) + Math.cos(a.angle || 0) * dist, Y(a.y) + Math.sin(a.angle || 0) * dist]
      }
      if (a.kind === 'rect' && !a.centered) {
        const ang = a.angle || 0,
          len = a.len || 20
        const ca = Math.cos(ang),
          sa = Math.sin(ang)
        const proj = Math.max(
          len * 0.15,
          Math.min(len * 0.85, (p.center[0] - a.x) * ca + (p.center[1] - a.y) * sa),
        )
        return [X(a.x + ca * proj), Y(a.y + sa * proj)]
      }
      return [X(a.x), Y(a.y)]
    }

    g.save()
    g.beginPath()
    if (bg.src.startsWith('data:image/webp')) g.arc(377, 423, 308, 0, Math.PI * 2)
    else g.rect(69, 115, 616, 616)
    g.clip()

    const exaByLane = new Map()
    for (const a of p.aoes) {
      const end = a.end ?? a.hit + 380
      if (t >= a.start && t <= end) {
        if (a.style === 'exaflare' && a.lane != null) {
          if (!exaByLane.has(a.lane)) exaByLane.set(a.lane, [])
          exaByLane.get(a.lane).push([a, end])
        } else {
          activeAoes.push([a, end])
        }
      }
    }
    const aoeOrder = (a) =>
      a.style === 'abyss' ? -1 : a.style === 'pool' ? 0 : a.kind === 'arrow' || a.layer === 'marker' || renderer?.marker?.(a) ? 2 : a.style === 'slash' ? 3 : a.kind === 'eye' ? 4 : 1
    activeAoes.sort((u, v) => aoeOrder(u[0]) - aoeOrder(v[0]))

    for (const [a, end] of activeAoes) {
      const rgb = a.color || '249, 115, 22'
      const strokeRgb = a.stroke || '255, 186, 92'
      const flashRgb = a.flash || '239, 68, 68'
      const alphaScale = a.alpha ?? 1
      const isHit = t >= a.hit
      g.save()
      if (renderer?.aoe?.({a,X,Y,scale,isHit,t,end})) {
        g.restore()
        continue
      }
      if (a.style === 'abyss') {
        drawAbyss(X(a.x), Y(a.y), (a.innerRadius ?? 6) * scale, (a.innerRadius == null ? 8 : a.r) * scale)
      } else if (a.kind === 'crystal') {
        if (t < end) drawCrystal(a.element, X(a.x), Y(a.y))
      } else if (a.style === 'exaflare' && !isHit) {
        g.beginPath()
        traceAoePath(a)
        g.setLineDash([9, 8])
        g.lineWidth = 1.8
        g.strokeStyle = 'rgba(255, 165, 62, 0.85)'
        g.shadowColor = '#321800'
        g.shadowBlur = 2
        g.stroke()

      } else if (a.style === 'pool') {
        // Persistent ground puddle
        const ax = X(a.x),
          ay = Y(a.y),
          rr = a.r * scale
        const fadeIn = Math.min(1, (t - a.start) / 220)
        const fadeOut = Math.min(1, (end - t) / 260)
        const vis = Math.max(0, Math.min(fadeIn, fadeOut)) * alphaScale
        const grad = g.createRadialGradient(ax, ay, rr * 0.12, ax, ay, rr)
        grad.addColorStop(0, 'rgba(15, 8, 28, ' + (0.76 * vis).toFixed(3) + ')')
        grad.addColorStop(0.62, 'rgba(46, 16, 78, ' + (0.58 * vis).toFixed(3) + ')')
        grad.addColorStop(1, 'rgba(88, 28, 135, ' + (0.24 * vis).toFixed(3) + ')')
        g.beginPath()
        g.arc(ax, ay, rr, 0, Math.PI * 2)
        g.fillStyle = grad
        g.fill()
        g.strokeStyle = 'rgba(168, 85, 247, ' + (0.68 * vis).toFixed(3) + ')'
        g.lineWidth = 1.8
        g.stroke()
        g.beginPath()
        g.arc(ax, ay, rr * 0.68, 0, Math.PI * 2)
        g.setLineDash([5, 4])
        g.strokeStyle = 'rgba(192, 132, 252, ' + (0.38 * vis).toFixed(3) + ')'
        g.lineWidth = 1.1
        g.stroke()
        g.setLineDash([])
      } else if (a.kind === 'arrow') {
        // Persistent directional floor tile
        const ax = X(a.x),
          ay = Y(a.y),
          rr = Math.max(15, (a.r || 2) * scale)
        const fadeIn = Math.min(1, (t - a.start) / 180)
        const fadeOut = Math.min(1, (end - t) / 250)
        const vis = Math.max(0, Math.min(fadeIn, fadeOut)) * alphaScale
        g.globalAlpha = vis
        g.translate(ax, ay)
        g.rotate(a.angle || 0)
        // Purple rune disc + gold rim (matching official 214401..214404 motif)
        g.beginPath()
        g.arc(0, 0, rr, 0, Math.PI * 2)
        g.fillStyle = 'rgba(38, 14, 72, 0.82)'
        g.fill()
        g.strokeStyle = 'rgba(9, 9, 11, 0.72)'
        g.lineWidth = 3.2
        g.stroke()
        g.strokeStyle = 'rgba(250, 204, 21, 0.94)'
        g.lineWidth = 1.6
        g.stroke()
        // Bold directional arrow pointing along +X (rotated by a.angle)
        const tip = rr * 0.76,
          neck = rr * 0.06,
          tail = -rr * 0.64,
          wing = rr * 0.56,
          shaft = rr * 0.24
        g.beginPath()
        g.moveTo(tip, 0)
        g.lineTo(neck, -wing)
        g.lineTo(neck, -shaft)
        g.lineTo(tail, -shaft)
        g.lineTo(tail, shaft)
        g.lineTo(neck, shaft)
        g.lineTo(neck, wing)
        g.closePath()
        g.fillStyle = '#fde047'
        g.fill()
        g.strokeStyle = 'rgba(24, 12, 46, 0.92)'
        g.lineWidth = 1.5
        g.stroke()
      } else if (a.style === 'slash') {
        // Instant attack slash effect without telegraph (e.g. 恶狠狠毁荡 120° cleave TB)
        const ax = X(a.x),
          ay = Y(a.y),
          rr = a.r * scale,
          half = (a.spread ?? (Math.PI * 2) / 3) / 2,
          ang = a.angle || 0
        const pNorm = Math.min(1, Math.max(0, (t - a.hit) / Math.max(1, end - a.hit)))
        const fade = Math.pow(1 - pNorm, 1.35)
        const grad = g.createRadialGradient(ax, ay, 4, ax, ay, Math.min(rr, 320))
        grad.addColorStop(0, 'rgba(255, 225, 225, ' + (0.62 * fade).toFixed(3) + ')')
        grad.addColorStop(0.28, 'rgba(' + flashRgb + ', ' + (0.48 * fade).toFixed(3) + ')')
        grad.addColorStop(0.78, 'rgba(185, 28, 28, ' + (0.28 * fade).toFixed(3) + ')')
        grad.addColorStop(1, 'rgba(127, 29, 29, ' + (0.08 * fade).toFixed(3) + ')')
        g.beginPath()
        traceAoePath(a)
        g.fillStyle = grad
        g.fill()
        // Expanding energy shockwave arcs inside the 120° cleave
        for (const offset of [0, 0.22]) {
          const wp = Math.min(1, pNorm * 1.45 - offset)
          if (wp <= 0) continue
          const wr = (36 + wp * 280) * (1 - offset * 0.25)
          g.beginPath()
          g.arc(ax, ay, wr, ang - half, ang + half)
          g.strokeStyle = 'rgba(254, 202, 202, ' + ((1 - wp) * 0.92).toFixed(3) + ')'
          g.lineWidth = 3.2 * (1 - wp * 0.5)
          g.stroke()
        }
        // Crisp cleave edge rays
        g.beginPath()
        g.moveTo(ax, ay)
        g.lineTo(ax + Math.cos(ang - half) * rr, ay + Math.sin(ang - half) * rr)
        g.moveTo(ax, ay)
        g.lineTo(ax + Math.cos(ang + half) * rr, ay + Math.sin(ang + half) * rr)
        g.strokeStyle = 'rgba(254, 226, 226, ' + (0.85 * fade).toFixed(3) + ')'
        g.lineWidth = 2.2
        g.stroke()
      } else if (a.kind === 'eye') {
        // Gaze mechanic eye icon
        const ax = X(a.x),
          ay = Y(a.y)
        const isGold = a.variant === 'gold_q'
        const fadeIn = Math.min(1, (t - a.start) / 260)
        const hitP = isHit ? Math.min(1, (t - a.hit) / Math.max(1, end - a.hit)) : 0
        const vis = isHit ? Math.pow(1 - hitP, 1.2) : fadeIn
        const scalePulse = isHit ? 1 + 0.16 * Math.sin(hitP * Math.PI) : 1
        g.globalAlpha = Math.max(0, vis)
        g.translate(ax, ay)
        g.scale(scalePulse, scalePulse)
        // Outer radiant aura
        const aura = g.createRadialGradient(0, 0, 6, 0, 0, 46)
        if (isGold) {
          aura.addColorStop(0, 'rgba(254, 240, 138, 0.52)')
          aura.addColorStop(0.55, 'rgba(250, 204, 21, 0.24)')
          aura.addColorStop(1, 'rgba(250, 204, 21, 0)')
        } else {
          aura.addColorStop(0, 'rgba(216, 180, 254, 0.48)')
          aura.addColorStop(0.55, 'rgba(147, 51, 234, 0.24)')
          aura.addColorStop(1, 'rgba(147, 51, 234, 0)')
        }
        g.beginPath()
        g.arc(0, 0, 46, 0, Math.PI * 2)
        g.fillStyle = aura
        g.fill()
        // Sharp almond eye silhouette with flared tips (matching FF14 gaze eye)
        const eyePath = () => {
          g.beginPath()
          g.moveTo(-40, 0)
          g.quadraticCurveTo(-18, -22, 0, -20)
          g.quadraticCurveTo(18, -22, 40, 0)
          g.quadraticCurveTo(18, 22, 0, 20)
          g.quadraticCurveTo(-18, 22, -40, 0)
          g.closePath()
        }
        eyePath()
        const scl = g.createRadialGradient(0, 0, 4, 0, 0, 38)
        if (isGold) {
          scl.addColorStop(0, '#fefce8')
          scl.addColorStop(0.6, '#fde047')
          scl.addColorStop(1, '#ca8a04')
        } else {
          scl.addColorStop(0, '#581c87')
          scl.addColorStop(0.6, '#3b0764')
          scl.addColorStop(1, '#1e0536')
        }
        g.fillStyle = scl
        g.fill()
        g.strokeStyle = 'rgba(9, 9, 11, 0.82)'
        g.lineWidth = 4.6
        g.stroke()
        g.strokeStyle = isGold ? '#facc15' : '#c084fc'
        g.lineWidth = 2.4
        g.stroke()
        // Iris
        g.save()
        eyePath()
        g.clip()
        const iris = g.createRadialGradient(0, -2, 2, 0, 0, 17)
        if (isGold) {
          iris.addColorStop(0, '#fecaca')
          iris.addColorStop(0.55, '#f87171')
          iris.addColorStop(1, '#b91c1c')
        } else {
          iris.addColorStop(0, '#f0abfc')
          iris.addColorStop(0.55, '#a855f7')
          iris.addColorStop(1, '#581c87')
        }
        g.beginPath()
        g.arc(0, 0, 16, 0, Math.PI * 2)
        g.fillStyle = iris
        g.fill()
        g.strokeStyle = isGold ? 'rgba(127, 29, 29, 0.7)' : 'rgba(233, 213, 255, 0.75)'
        g.lineWidth = 1.4
        g.stroke()
        if (!isGold) {
          // Vertical dark slit pupil for look-away purple eye
          g.beginPath()
          g.ellipse(0, 0, 4.2, 13, 0, 0, Math.PI * 2)
          g.fillStyle = '#09090b'
          g.fill()
          g.beginPath()
          g.arc(-4.5, -5.5, 2.5, 0, Math.PI * 2)
          g.fillStyle = 'rgba(255, 255, 255, 0.85)'
          g.fill()
        }
        g.restore()
        if (isGold) {
          // Bold red '?' centered on the golden eye (matching game reference screenshot)
          g.font = '900 28px "Segoe UI", "Microsoft YaHei", sans-serif'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.lineJoin = 'round'
          g.strokeStyle = 'rgba(69, 10, 10, 0.95)'
          g.lineWidth = 4.2
          g.strokeText('?', 0, 1.5)
          g.fillStyle = '#ef4444'
          g.fillText('?', 0, 1.5)
          g.strokeStyle = 'rgba(254, 202, 202, 0.7)'
          g.lineWidth = 0.8
          g.strokeText('?', 0, 1.5)
        }
      } else if (a.fake) {
        if (!isHit) {
          // ❓ Fake telegraph: surface area is actually SAFE (dashed outline + game-style crimson/gold '?' orb)
          const fakeFill = a.color || '56, 189, 248'
          const fakeStroke = a.stroke || '125, 211, 252'
          g.beginPath()
          traceAoePath(a)
          g.fillStyle = 'rgba(' + fakeFill + ', ' + (0.16 * alphaScale).toFixed(3) + ')'
          g.fill(a.kind === 'donut' ? 'evenodd' : 'nonzero')
          g.setLineDash([8, 5])
          g.strokeStyle = 'rgba(9, 9, 11, 0.58)'
          g.lineWidth = 3.8
          g.stroke()
          g.strokeStyle = 'rgba(' + fakeStroke + ', 0.95)'
          g.lineWidth = 2.1
          g.stroke()
          g.setLineDash([])
          const [qx, qy] = aoeCenter(a)
          const qr = 15
          // Red crimson orb matching in-game fake telegraph '?' emblem
          g.save()
          g.shadowColor = 'rgba(220, 38, 38, 0.65)'
          g.shadowBlur = 8
          const orb = g.createRadialGradient(qx - 3, qy - 3, 2, qx, qy, qr)
          orb.addColorStop(0, '#dc2626')
          orb.addColorStop(0.55, '#991b1b')
          orb.addColorStop(1, '#450a0a')
          g.beginPath()
          g.arc(qx, qy, qr, 0, Math.PI * 2)
          g.fillStyle = orb
          g.fill()
          g.shadowBlur = 0
          g.strokeStyle = 'rgba(248, 113, 113, 0.92)'
          g.lineWidth = 1.6
          g.stroke()
          g.font = '900 20px "Segoe UI", "Microsoft YaHei", sans-serif'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.lineJoin = 'round'
          g.strokeStyle = 'rgba(69, 10, 10, 0.95)'
          g.lineWidth = 3.2
          g.strokeText('?', qx, qy + 1)
          g.fillStyle = '#fde047'
          g.fillText('?', qx, qy + 1)
          g.restore()
        } else if (a.fake !== 'warn') {
          // Resolution flash on the INVERTED actual danger zone via evenodd
          const f = Math.max(0, 1 - (t - a.hit) / Math.max(1, end - a.hit))
          g.beginPath()
          g.arc(377, 423, 308, 0, Math.PI * 2)
          traceAoePath(a)
          g.fillStyle = 'rgba(' + flashRgb + ', ' + (0.42 * alphaScale * f).toFixed(3) + ')'
          g.fill('evenodd')
        }
      } else if (!isHit) {
        const prog = Math.min(1, Math.max(0, (t - a.start) / Math.max(1, a.hit - a.start)))
        g.beginPath()
        traceAoePath(a)
        g.fillStyle = 'rgba(' + rgb + ', ' + ((0.24 + 0.14 * prog) * alphaScale).toFixed(3) + ')'
        g.fill(a.kind === 'donut' && !a.centers ? 'evenodd' : 'nonzero')
        if (a.centers) g.globalAlpha = 0.43
        if (a.style === 'flood') g.setLineDash([14, 6])
        g.strokeStyle = 'rgba(9, 9, 11, ' + (0.44 * Math.min(1, alphaScale + 0.35)).toFixed(3) + ')'
        g.lineWidth = alphaScale < 0.7 ? 2.4 : 3.4
        g.stroke()
        g.strokeStyle = 'rgba(' + strokeRgb + ', ' + (alphaScale < 0.7 ? 0.78 : 0.94) + ')'
        g.lineWidth = alphaScale < 0.7 ? 1.4 : 1.9
        g.stroke()
      } else {
        const f = Math.max(0, 1 - (t - a.hit) / Math.max(1, end - a.hit))
        g.beginPath()
        traceAoePath(a)
        g.fillStyle = 'rgba(' + flashRgb + ', ' + (0.48 * alphaScale * f).toFixed(3) + ')'
        g.fill(a.kind === 'donut' && !a.centers ? 'evenodd' : 'nonzero')
        if (a.centers) g.globalAlpha = 0.43
        g.strokeStyle = 'rgba(' + (a.stroke || '255, 190, 190') + ', ' + (0.9 * f).toFixed(3) + ')'
        g.lineWidth = alphaScale < 0.7 ? 1.8 : 2.5
        g.stroke()
      }
      if (a.side) {
        const sx = X(cx + 14 * Math.cos(a.angle)), sy = Y(cy + 14 * Math.sin(a.angle))
        box(sx - 24, sy - 12, 48, 24, '#111827e8', 6)
        text(a.side, sx, sy, 15, 'rgb(' + a.stroke + ')', 'center', true)
      }
      if (a.marker === 'diamond') {
        const mx = X(a.x),
          my = Y(a.y),
          d = 6
        const f = isHit ? Math.max(0, 1 - (t - a.hit) / Math.max(1, end - a.hit)) : 1
        g.globalAlpha = f
        g.beginPath()
        g.moveTo(mx, my - d)
        g.lineTo(mx + d, my)
        g.lineTo(mx, my + d)
        g.lineTo(mx - d, my)
        g.closePath()
        g.fillStyle = 'rgba(9, 9, 11, 0.78)'
        g.fill()
        g.strokeStyle = isHit ? '#fca5a5' : '#fb923c'
        g.lineWidth = 1.8
        g.stroke()
      }
      g.restore()
    }
    // Grouped exaflare lanes: 3-color cycle + merged scalloped outer contour + urgency layering
    const exaLanes = []
    for (const entries of exaByLane.values()) {
      entries.sort((u, v) => u[0].hit - v[0].hit)
      const tiles = entries.map((e) => e[0])
      const pending = tiles.filter((q) => t < q.hit)
      const exploding = entries.filter(([q, end]) => t >= q.hit && t <= end)
      const head = tiles.find((q) => q.angle != null)
      const firstHit = head?.hit ?? tiles[0].firstHit ?? tiles[0].hit
      const ang =
        head?.angle ??
        (tiles.length >= 2 ? Math.atan2(tiles[1].y - tiles[0].y, tiles[1].x - tiles[0].x) : 0)
      const dtNext = (pending[0]?.hit ?? Infinity) - t
      const urgency = t >= firstHit || dtNext <= 450 ? 0 : dtNext <= 2400 ? 1 : 2
      exaLanes.push({
        wave: tiles[0].wave || 1,
        r: tiles[0].r || 6,
        head,
        firstHit,
        ang,
        pending,
        exploding,
        urgency,
      })
    }
    exaLanes.sort((u, v) => v.urgency - u.urgency || u.firstHit - v.firstHit)
    for (const lane of exaLanes) {
      const pal = EXA_PALETTE[(lane.wave - 1) % EXA_PALETTE.length]
      const { pending, exploding, urgency, r, ang } = lane
      if (pending.length) {
        const fillA = urgency === 0 ? 0.15 : urgency === 1 ? 0.10 : 0.08
        const edgeA = urgency === 0 ? 0.96 : urgency === 1 ? 0.74 : 0.58
        const lw = urgency === 0 ? 2.6 : urgency === 1 ? 1.9 : 1.5
        g.save()
        g.beginPath()
        traceScallopUnion(pending, r, ang, X, Y, scale)
        g.fillStyle = 'rgba(' + pal.rgb + ', ' + fillA + ')'
        g.fill()
        if (urgency === 1) g.setLineDash([10, 6])
        else if (urgency === 2) g.setLineDash([5, 6])
        if (urgency === 0) {
          g.strokeStyle = 'rgba(9, 9, 11, 0.62)'
          g.lineWidth = lw + 2.2
          g.stroke()
        }
        g.strokeStyle = 'rgba(' + pal.rgb + ', ' + edgeA + ')'
        g.lineWidth = lw
        g.stroke()
        g.restore()
        if (pending.length >= 2) {
          drawExaCenterLine(
            pending[0],
            pending[pending.length - 1],
            ang,
            X,
            Y,
            pal.hex,
            urgency === 0 ? 0.78 : urgency === 1 ? 0.58 : 0.46,
            urgency === 0 ? 1.8 : 1.4,
          )
        }
        if (urgency === 0) {
          const nextStep = pending.find((q) => q.hit - t <= 600)
          if (nextStep) {
            g.save()
            g.beginPath()
            g.arc(X(nextStep.x), Y(nextStep.y), r * scale, 0, Math.PI * 2)
            g.fillStyle = 'rgba(' + pal.rgb + ', 0.22)'
            g.fill()
            g.strokeStyle = '#ffffff'
            g.lineWidth = 2.2
            g.stroke()
            g.restore()
          }
        }
      }
      for (const [q, end] of exploding) {
        const f = Math.max(0, 1 - (t - q.hit) / Math.max(1, end - q.hit))
        g.save()
        g.beginPath()
        g.arc(X(q.x), Y(q.y), r * scale, 0, Math.PI * 2)
        g.fillStyle = 'rgba(239, 68, 68, ' + (0.42 * f).toFixed(3) + ')'
        g.fill()
        g.strokeStyle = 'rgba(' + pal.rgb + ', ' + (0.95 * f).toFixed(3) + ')'
        g.lineWidth = 3.0
        g.stroke()
        g.restore()
      }
    }
    g.restore()
    for (const [a] of activeAoes)
      if (a.style === 'exaflare' && a.angle != null && t < a.hit) drawFireDirection(a, X, Y, cx, cy, 0)
    for (const lane of exaLanes)
      if (lane.head && t < lane.firstHit + 200) drawFireDirection(lane.head, X, Y, cx, cy, lane.urgency)
  }

  for (const boss of p.bosses) {
    const v = last(boss.track, t)
    if (!v || (boss.end && boss.end <= t)) continue
    g.save()
    g.translate(X(v[1]), Y(v[2]))
    // ACT heading 0 faces south. The padding for the arrow is outside the hitbox.
    g.rotate(Math.PI - v[3])
    const rBoss = v[4] * scale
    if (ringImage) {
      g.imageSmoothingQuality = 'high'
      g.drawImage(ringImage, -1.5 * rBoss, -1.5 * rBoss, 3 * rBoss, 3 * rBoss)
    }
    g.restore()
  }

  const beginMarker = (x,y) => {
    g.save()
    if (!mapZoom || mapZoom.scale <= 1.7) return
    g.translate(x,y)
    g.scale(1.7/mapZoom.scale,1.7/mapZoom.scale)
    g.translate(-x,-y)
  }
  const visibleTowers = p.towers.filter(b => t >= b.start && t <= b.end + 800)
  const firstEnd = Math.min(...visibleTowers.map(b => b.end))
  for (const b of visibleTowers) {
    const nextWave = b.end > firstEnd + 1000
    g.save()
    if (nextWave) {
      g.globalAlpha = 0.45
      g.setLineDash([6, 5])
    }
    g.beginPath()
    g.arc(X(b.x), Y(b.y), (b.radius ?? 4) * scale, 0, Math.PI * 2)
    g.fillStyle = t >= b.end && b.burst ? 'rgba(239, 68, 68, 0.22)' : 'rgba(59, 130, 246, 0.2)'
    g.fill()
    g.strokeStyle = t >= b.end && b.burst ? '#ff554d' : '#3b82f6'
    g.lineWidth = 2.5
    g.stroke()
    g.restore()
    if (nextWave) continue
    const label = t >= b.end ? (b.count != null ? b.count + '/' + (b.required ?? 2) : b.burst ? '炸塔' : '结算') : ((b.end - t) / 1000).toFixed(1)
    const ly = Y(b.y) + (b.y > cy ? 44 : -44)
    let lx = X(b.x)
    if (Object.values(marks).some(([x,y]) => Math.abs(X(x)-lx)<40 && Math.abs(Y(y)-ly)<29)) lx += 49
    beginMarker(lx,ly)
    box(lx - 23, ly - 11, 46, 22, '#18181be6', 5)
    strokeBox(lx - 23, ly - 11, 46, 22, b.burst && t >= b.end ? '#ff554d' : '#3b82f6', 5, 1)
    text(label, lx, ly, 12, t >= b.end && b.burst ? '#ff8079' : '#fafafa', 'center', true)
    g.restore()
  }

  // Compass
  if (!mapZoom) {
  text('N', 377, 96, 15, T.text, 'center', true)
  text('S', 377, 749, 13, T.muted, 'center')
  text('W', 49, 423, 13, T.muted, 'center')
  text('E', 705, 423, 13, T.muted, 'center')
  }

  for (const [i, [x, y]] of Object.entries(marks)) {
    if (renderer?.coversWaymark && activeAoes.some(([a]) =>
      renderer.coversWaymark(a,X(x)-X(a.x),Y(y)-Y(a.y),t))) continue
    beginMarker(X(x),Y(y))
    const label = 'ABCD1234'[i] || ''
    const col = ['#f87171', '#facc15', '#60a5fa', '#c084fc'][i % 4]
    const isLetter = /^[A-Z]$/.test(label)
    if (isLetter) {
      box(X(x) - 15, Y(y) - 15, 30, 30, col, 15)
      box(X(x) - 13, Y(y) - 13, 26, 26, T.wmBg, 13)
    } else {
      box(X(x) - 14, Y(y) - 14, 28, 28, col, 5)
      box(X(x) - 12, Y(y) - 12, 24, 24, T.wmBg, 4)
    }
    text(label, X(x), Y(y), 16, col, 'center', true)
    g.restore()
  }

  const colors = p.party.map((a) =>
    '战骑暗绝'.includes(a.job) ? T.tank : '白贤学星'.includes(a.job) ? T.healer : T.dps,
  )

  if (trail)
    p.party.forEach((a, i) => {
      const dim = focus >= 0 && focus !== i
      g.strokeStyle = colors[i] + (dim ? '40' : focus === i ? 'e6' : '88')
      g.lineWidth = focus === i ? 2.6 : 1.8
      g.beginPath()
      for (let j = t - 1800; j <= t; j += 100) {
        const q = point(a, j)
        if (q) g.lineTo(X(q[1]), Y(q[2]))
      }
      g.stroke()
    })

  const signs = p.party.map(
    (a) => p.signs?.find((s) => s.role === a.role && s.start <= t && t < s.end)?.n,
  )
  const activeTags = (p.badges || []).filter((b) => b.start <= t && t < b.end)
  const timers = p.party.map((a) =>
    activeTags
      .filter((b) => b.timer && b.role === a.role)
      .sort((x, y) => x.end - y.end || x.start - y.start),
  )
  const tags = p.party.map((a, i) => {
    const fixed = activeTags.find((b) => !b.timer && renderer?.fixed?.(b) !== false && b.role === a.role)
    if (fixed) return fixed.label
    const next = timers[i][0]
    return next && next.label + ' ' + Math.ceil((next.end - t) / 1000) + 's'
  })
  const overlay = renderer?.overlay?.({p,t,T,X,Y,points})

  // Plan A: Forced displacement (knockback / teleport / forced march) dashed arrows & origin ghost rings
  for (const d of p.displacements || []) {
    if (t < d.t || t > d.end) continue
    const ri = p.party.findIndex((a) => a.role === d.role)
    const dim = focus >= 0 && focus !== ri
    const arrive = d.arrive ?? d.t
    const fadeStart = d.kind === 'march' ? arrive : arrive + 750
    const fadeSpan = Math.max(200, d.end - fadeStart)
    let alpha = t <= fadeStart ? 1 : Math.max(0, (d.end - t) / fadeSpan)
    alpha *= dim ? 0.32 : 0.92
    if (alpha <= 0.02) continue
    const x0 = X(d.x0),
      y0 = Y(d.y0)
    let x1 = X(d.x1),
      y1 = Y(d.y1)
    if (t < arrive && points[ri]) {
      x1 = X(points[ri][1])
      y1 = Y(points[ri][2])
    }
    const dx = x1 - x0,
      dy = y1 - y0,
      len = Math.hypot(dx, dy)
    if (len < 22) continue
    const ux = dx / len,
      uy = dy / len,
      ang = Math.atan2(dy, dx)
    const col = d.kind === 'teleport' ? '#e4e4e7' : d.kind === 'march' ? '#fca5a5' : '#fde68a'
    const sx = x0 + ux * 12,
      sy = y0 + uy * 12,
      ex = x1 - ux * 20,
      ey = y1 - uy * 20

    g.save()
    g.globalAlpha = alpha
    // Origin ghost ring
    g.beginPath()
    g.arc(x0, y0, 11, 0, Math.PI * 2)
    g.fillStyle = d.kind === 'teleport' ? 'rgba(228, 228, 231, 0.16)' : 'rgba(253, 230, 138, 0.14)'
    g.fill()
    g.setLineDash([3.5, 3])
    g.strokeStyle = 'rgba(9, 9, 11, 0.65)'
    g.lineWidth = 3.2
    g.stroke()
    g.strokeStyle = col
    g.lineWidth = 1.4
    g.stroke()
    g.setLineDash([])
    g.beginPath()
    g.arc(x0, y0, 2.2, 0, Math.PI * 2)
    g.fillStyle = col
    g.fill()

    // Dashed direction shaft + open chevron arrowhead
    if (Math.hypot(ex - sx, ey - sy) > 6) {
      g.lineCap = 'round'
      g.lineJoin = 'round'
      g.setLineDash([6, 5])
      g.beginPath()
      g.moveTo(sx, sy)
      g.lineTo(ex, ey)
      g.strokeStyle = 'rgba(9, 9, 11, 0.58)'
      g.lineWidth = 4
      g.stroke()
      g.strokeStyle = col
      g.lineWidth = 2
      g.stroke()
      g.setLineDash([])

      const headLen = 9,
        spreadAng = 0.52
      const ax1 = ex - Math.cos(ang - spreadAng) * headLen,
        ay1 = ey - Math.sin(ang - spreadAng) * headLen
      const ax2 = ex - Math.cos(ang + spreadAng) * headLen,
        ay2 = ey - Math.sin(ang + spreadAng) * headLen
      g.beginPath()
      g.moveTo(ax1, ay1)
      g.lineTo(ex, ey)
      g.lineTo(ax2, ay2)
      g.strokeStyle = 'rgba(9, 9, 11, 0.68)'
      g.lineWidth = 4.2
      g.stroke()
      g.strokeStyle = col
      g.lineWidth = 2.1
      g.stroke()
    }
    g.restore()
  }

  // Players: direct true-position overlap (no repulsion jitter).
  // Selected player (focus) renders on the absolute topmost layer with a crisp highlight frame.
  const drawPlayerToken = (i) => {
    const v = points[i]
    if (!v) return
    const x = X(v[1]),
      y = Y(v[2])
    const isFocus = focus === i
    const c = v[4] ? colors[i] : T.muted
    playerHits.push(mapZoom ? { i, x:690+(x-mapZoom.x)*mapZoom.scale,
      y:425+(y-mapZoom.y)*mapZoom.scale, r:20*Math.min(1.7,mapZoom.scale) } : { i,x,y,r:20 })

    if (isFocus) {
      g.save()
      g.shadowColor = 'rgba(0, 0, 0, 0.55)'
      g.shadowBlur = 12
      box(x - 22, y - 22, 44, 44, 'rgba(255, 255, 255, 0.14)', 11)
      g.restore()
      strokeBox(x - 22, y - 22, 44, 44, 'rgba(9, 9, 11, 0.85)', 11, 4.5)
      strokeBox(x - 22, y - 22, 44, 44, '#ffffff', 11, 2.2)
    }

    g.save()
    g.translate(x, y)
    g.rotate(-v[3])
    g.fillStyle = isFocus ? '#ffffff' : c
    g.beginPath()
    g.moveTo(-6.5, 15)
    g.lineTo(0, 25.5)
    g.lineTo(6.5, 15)
    g.fill()
    g.restore()

    const emblem = jobIcons[p.party[i].job]
    box(x - 17, y - 17, 34, 34, isFocus ? '#ffffff' : T.tokenEdge, 17)
    box(x - 15, y - 15, 30, 30, c, 15)
    if (emblem) {
      g.save()
      g.beginPath()
      g.arc(x, y, 13, 0, 2 * Math.PI)
      g.clip()
      g.drawImage(emblem, x - 15, y - 15, 30, 30)
      g.restore()
    } else text(p.party[i].job, x, y, 16, '#ffffff', 'center', true)
  }

  const drawPlayerHead = (i) => {
    const v = points[i]
    if (!v) return
    const x = X(v[1]),
      y = Y(v[2])
    const number = /^[1-8]$/.test(tags[i])
    if (signs[i] != null && !number) headSign(signs[i], x, y - 32, 28)
    if (number) mahjong(+tags[i], x, y - 33)
    else if (tags[i] && (signs[i] == null || tags[i].startsWith('命中'))) {
      const label = tags[i].split(' ')[0]
      const w = Math.max(22, label.length * 13 + 10)
      const off = signs[i] != null ? 24 : 0
      box(x - w / 2, y - 37 - off, w, 20, T.badgeBg, 5)
      strokeBox(x - w / 2, y - 37 - off, w, 20, T.badgeBorder, 5, 1)
      text(label, x, y - 27 - off, 12, '#fde68a', 'center', true)
    }
  }

  const drawPlayerMoveSkill = (i) => {
    const v = points[i]
    if (!v || !p.moves?.length) return
    const role = p.party[i].role
    let active = null
    for (let k = p.moves.length - 1; k >= 0; k--) {
      const m = p.moves[k]
      if (m.role === role && t >= m.t && t < m.t + 2000) {
        active = m
        break
      }
    }
    if (!active) return
    const dt = t - active.t
    const alpha = dt <= 1000 ? 1 : Math.max(0, 1 - (dt - 1000) / 1000)
    if (alpha <= 0.01) return
    const x = X(v[1]),
      y = Y(v[2]) - 33
    const pop = dt < 90 ? 0.88 + (dt / 90) * 0.12 : 1
    const sz = 26
    const im = actionIcons[active.skill]

    g.save()
    g.globalAlpha = alpha
    g.translate(x, y)
    g.scale(pop, pop)
    g.shadowColor = 'rgba(0, 0, 0, 0.68)'
    g.shadowBlur = 7
    box(-sz / 2 - 1, -sz / 2 - 1, sz + 2, sz + 2, '#09090b', 6)
    g.shadowBlur = 0
    if (im) {
      g.save()
      g.beginPath()
      g.roundRect(-sz / 2, -sz / 2, sz, sz, 5)
      g.clip()
      g.drawImage(im, -sz / 2, -sz / 2, sz, sz)
      g.restore()
    } else {
      box(-sz / 2, -sz / 2, sz, sz, '#18181b', 5)
      text(active.name.slice(0, 2), 0, 0, 10.5, '#fafafa', 'center', true, sz - 2)
    }
    strokeBox(-sz / 2 - 0.5, -sz / 2 - 0.5, sz + 1, sz + 1, '#ffffff', 5.5, 1.4)
    g.restore()
  }

  // Keep the arena at full zoom but cap the size of player icons and head markers.
  const paintPlayer = (fn,i) => {
    beginMarker(X(points[i][1]),Y(points[i][2]))
    fn(i)
    g.restore()
  }
  // Layer 1: Non-focused tokens
  for (let i = 0; i < points.length; i++) if (i !== focus && points[i]) paintPlayer(drawPlayerToken,i)
  // Layer 2: Non-focused head signs / tags, with active movement skill icon overlaid directly on top
  for (let i = 0; i < points.length; i++)
    if (i !== focus && points[i]) {
      paintPlayer(drawPlayerHead,i)
      paintPlayer(drawPlayerMoveSkill,i)
    }
  // Layer 3 (Topmost): Focused player token + highlight frame + head sign + movement skill icon
  if (focus >= 0 && focus < points.length && points[focus]) {
    paintPlayer(drawPlayerToken,focus)
    paintPlayer(drawPlayerHead,focus)
    paintPlayer(drawPlayerMoveSkill,focus)
  }
  g.restore()

  if (mapZoom) {
    for (const h of playerHits) {
      g.beginPath()
      g.arc(h.x,h.y,3.5,0,Math.PI*2)
      g.fillStyle='#fff'
      g.fill()
      g.strokeStyle='#111'
      g.lineWidth=1.6
      g.stroke()
    }
    return
  }
  // Map Panel Bottom Event Bar
  box(42, 760, 670, 1, T.border, 0)
  const e =
    p.events.findLast((v) => v.t <= t && v.warn && t - v.t < 4000) ||
    p.events.findLast((v) => v.t <= t && t - v.t < 5000)
  if (renderer?.footer) renderer.footer({p,t,T,e,bg}, overlay)
  else {
    drawBossHealth(p, t, T)
    const cast = bossCastAt(p.casts, t)
    if (cast) drawBossCast(cast, T)
    if (e) text(e.title + '   ' + (e.detail || ''), 44, 791, 16, e.warn ? T.danger : T.text, 'left', true, 664)
  }

  // Party List Header
  text('小队列表', 764, 102, 16, T.text, 'left', true)
  text('HP / MP  ·  悬停或点击状态查看详情', 1336, 102, 13, T.muted, 'right')

  // Party Member Cards (exact 81px row pitch preserved for drag compatibility)
  p.party.forEach((a, i) => {
    const v = last(a.track, t),
      y = 130 + i * 81,
      c = colors[i],
      isFocus = focus === i
    box(760, y, 581, 75, isFocus ? T.cardFocus : T.card, 8)
    strokeBox(760.5, y + 0.5, 580, 74, isFocus ? T.focusBorder : T.border, 8, isFocus ? 1.5 : 1)
    if (isFocus) box(760, y + 10, 3, 55, T.focusBorder, 2)

    if (jobIcons[a.job]) {
      g.save()
      g.beginPath()
      g.roundRect(772, y + 15, 44, 44, 8)
      g.clip()
      g.drawImage(jobIcons[a.job], 772, y + 15, 44, 44)
      g.restore()
      strokeBox(772.5, y + 15.5, 43, 43, T.border, 8, 1)
    } else {
      box(772, y + 15, 44, 44, c, 8)
      text(a.job, 794, y + 37, 20, '#ffffff', 'center', true)
    }

    // Top metadata line
    text(a.role, 830, y + 15, 14, T.text, 'left', true)
    if (signs[i] != null) headSign(signs[i], 874, y + 15, 22)
    const tagLeft = signs[i] != null ? 892 : 860
    const tagRight = 1196
    const tagMaxW = tagRight - tagLeft
    const custom = renderer?.badge?.({a,activeTags,t,T,y,tagLeft,tagMaxW,timers,tags,i})
    if (!custom && timers[i].length) {
    } else if (timers[i].length) {
      const items = timers[i].map((b) => {
        const sec = Math.min(Math.round((b.end - b.start) / 1000) || 1, Math.ceil((b.end - t) / 1000))
        const tint = b.label === '紫' ? '#c084fc' : b.label === '蓝' ? '#60a5fa' : T.warn
        return { label: '【' + b.label + '】', secStr: sec + 's', sec, tint }
      })
      let labelSize = 13,
        secSize = 12,
        gap = 8,
        innerGap = 1
      const measureTotal = (ls, ss, gp) => {
        let total = 0
        for (let j = 0; j < items.length; j++) {
          g.font = '600 ' + ls + 'px ' + FONT
          const lw = g.measureText(items[j].label).width
          g.font = '600 ' + ss + 'px ' + FONT
          const sw = g.measureText(items[j].secStr).width
          items[j].lw = lw
          items[j].sw = sw
          total += lw + innerGap + sw + (j ? gp : 0)
        }
        return total
      }
      if (measureTotal(labelSize, secSize, gap) > tagMaxW) {
        labelSize = 12
        secSize = 11.5
        gap = 5
        if (measureTotal(labelSize, secSize, gap) > tagMaxW) {
          labelSize = 11
          secSize = 10.5
          gap = 4
          measureTotal(labelSize, secSize, gap)
        }
      }
      let cxTag = tagLeft
      for (const it of items) {
        text(it.label, cxTag, y + 15, labelSize, it.tint, 'left', true)
        text(it.secStr, cxTag + it.lw + innerGap, y + 15, secSize, it.sec <= 3 ? T.danger : T.text, 'left', true)
        cxTag += it.lw + innerGap + it.sw + gap
      }
    } else if (!custom && tags[i])
      text(tags[i], tagLeft, y + 15, 13, T.warn, 'left', true, tagMaxW)
    else if (!custom && a.name !== a.role)
      text(a.name, tagLeft, y + 15, 14, T.textSub, 'left', false, tagMaxW)

    text(
      v ? (v[4] ? v[4].toLocaleString() : '阵亡') + '  /  ' + v[6] : '—',
      1330,
      y + 15,
      14,
      v?.[4] ? T.text : T.danger,
      'right',
      true,
      135,
    )

    // Minimalist HP & MP Bars
    box(830, y + 27, 382, 4, T.track, 2)
    box(1222, y + 27, 108, 4, T.track, 2)
    if (v) {
      const hpW = 382 * Math.min(1, v[4] / (v[5] || 1))
      if (hpW > 0) box(830, y + 27, hpW, 4, c, 2)
      const mpW = (108 * Math.min(10000, Math.max(0, v[6]))) / 10000
      if (mpW > 0) box(1222, y + 27, mpW, 4, T.mp, 2)
    }

    // Compact Buff Bar: Icon + Duration only, filling full party row width (18 slots)
    const buffs = activeBuffs(a, t)
    const overflow = buffs.length > BUFF_SLOTS
    const shownCount = overflow ? BUFF_SLOTS - 1 : buffs.length
    const by = y + 35

    for (let j = 0; j < shownCount; j++) {
      const b = buffs[j]
      const bx = BUFF_X + j * BUFF_STEP
      const rem = (b[4] ?? b[1]) - t
      const iconId = b[3].split('-')[0]
      const icon = icons[iconId]
      const isHot =
        hoverHit && hoverHit.type === 'buff' && hoverHit.partyIndex === i && hoverHit.key === b[3]

      if (isHot) {
        box(bx - 1, by, BUFF_W + 2, 36, T.chipHover, 5)
        strokeBox(bx - 0.5, by + 0.5, BUFF_W + 1, 35, T.focusBorder, 5, 1)
      }
      if (icon) {
        g.drawImage(icon, bx + 3, by + 1, 18, 24)
      } else {
        box(bx + 3, by + 1, 18, 24, T.chip, 3)
        strokeBox(bx + 3.5, by + 1.5, 17, 23, T.borderStrong, 3, 1)
        const fallback = { '13DC':'摊', '13DD':'散', '13DE':'扇' }[iconId] ||
          (b[2].startsWith('Unknown_') ? '?' : b[2].slice(0, 1))
        text(fallback, bx + 12, by + 13, 11, T.text, 'center', true, 16)
      }
      text(
        fmtBuffShort(rem),
        bx + 12,
        by + 30.5,
        10.5,
        rem < 3000 ? T.danger : T.textSub,
        'center',
        rem < 3000,
        24,
      )
      buffHits.push({
        type: 'buff',
        partyIndex: i,
        key: b[3],
        iconId,
        name: b[2],
        rem,
        x: bx - 1,
        y: by,
        w: BUFF_W + 2,
        h: 36,
      })
    }

    if (overflow) {
      const hiddenCount = buffs.length - shownCount
      const mx = BUFF_X + (BUFF_SLOTS - 1) * BUFF_STEP
      const isOpen = openOverflow === i
      const isHot = hoverHit && hoverHit.type === 'more' && hoverHit.partyIndex === i
      box(mx, by + 1, BUFF_W, 34, isOpen ? T.chipActive : isHot ? T.chipHover : T.chip, 5)
      strokeBox(
        mx + 0.5,
        by + 1.5,
        BUFF_W - 1,
        33,
        isOpen ? T.chipActive : isHot ? T.focusBorder : T.borderStrong,
        5,
        1,
      )
      text('…', mx + BUFF_W / 2, by + 12, 15, isOpen ? T.chipActiveText : T.text, 'center', true)
      text(
        '+' + hiddenCount,
        mx + BUFF_W / 2,
        by + 27,
        9.5,
        isOpen ? T.chipActiveText : T.muted,
        'center',
        true,
        22,
      )
      buffHits.push({
        type: 'more',
        partyIndex: i,
        count: hiddenCount,
        shownCount,
        x: mx,
        y: by,
        w: BUFF_W,
        h: 36,
      })
    }
  })

  // Party Panel Footer
  text('累计阵亡  ' + p.deaths.filter((d) => d.t <= t).length + ' 次', 764, 798, 13.5, T.muted)
  text(
    p.origin === 'fflogs'
      ? 'FFLogs · 坐标采样 / 参考站位'
      : '本地 ACT  ·  ' + (p.display?.name || '通用') + ' · 参考站位',
    1336,
    798,
    13.5,
    T.textSub,
    'right',
  )
}
