import { resolveRules } from './solutions/defaults.mjs'
import encounter from './mechanics/umad.mjs'
import { waveRoles } from './mechanics/umad-roles.mjs'
import * as report from './fflogs.mjs'

export default {
  ...encounter,
  configureSolution({ enabled = true, patch } = {}) {
    const rules = enabled ? resolveRules(patch) : null
    return {
      inferRoles: enabled ? waveRoles : undefined,
      rememberRoles: enabled ? encounter.rememberRoles : undefined,
      analyze: (p, party) => encounter.analyze(p, party, rules),
      review: (p, party, badges) => encounter.review(p, party, badges, rules),
    }
  },
  display: {name: '绝妖星', phaseLabels: {3: 'P3 · 仅显示有记录的黑洞', 4: 'P4 · 大十字'}},
  icons(p, needed, add) {
    if (p.anchors?.length) needed.add(17)
    for (const { label } of p.badges || [])
      if (/^[1-8]$/.test(label)) add('mj' + label, 'Mj-' + label + '.webp')
  },
  layers({anchors = [], holes = [], towers}, from) {
    const visible = list => from == null ? list : list.filter(item => item.end >= from)
    return { anchors: visible(anchors), holes: visible(holes), ...(from == null && towers && {towers}) }
  },
  clipStart(r, warning) {
    return warning?.lines
      ? (r.events.find(e => e.warn && e.lines && e.t >= r.at - 45000 && e.t <= r.at)?.since ?? r.at) - 1000
      : Infinity
  },
  report,
  inferRoles: waveRoles,
  allowStart: (x, history) => x[4] === '1' || !history.length,
  allowStop: x => x[3] !== '1',
  hidden: v => Boolean(v.model & 16384),
  skipBoss: (p, id, v) =>
    (p?.phases.at(-1)[1] === 5 && p.encounter?.finalId && id !== p.encounter.finalId) ||
    (v.model & 16384) || v.radius > 20 || Math.abs(v.radius - 2.7) < 0.01,
  followBoss: (p, id) => id && p?.encounter?.finalId === id && p.phases.at(-1)[1] === 5,
  inBounds: (x, y, radius = 40) => Math.hypot(x - 100, y - 100) <= radius,
  impact: id => id === 'C61A' ? 4 : /^(BA|BB|C1|C2|C6)[0-9A-F]{2}$/.test(id) ? 2 : 0,
  pushes: { BABA: 'teleport', BAA9: 'knockback', BB13: 'knockback' },
  focus({p, events, near, before, anchor}) {
    const focus =
      near.findLast(e => e.lines && e.repeat) ||
      near.findLast(e => e.towerWave && e.warn) ||
      near.findLast(e => e.warn) ||
      before.findLast(e => e.pitFall && e.warn) ||
      near.findLast(e => e.towerWave) ||
      near.at(-1) ||
      events.find(e => e.warn && !e.afterDeath && e.t > anchor && e.t <= anchor + 6500) ||
      before.findLast(e => e.warn && e.t >= anchor - 30000) ||
      events.findLast(e => e.warn && !e.afterDeath && e.t >= p.end - 30000) ||
      before.findLast(e => e.t >= anchor - 16000)
    return focus
  },
  context(events, focus) {
    const prior = focus?.p1
      ? events.filter(e => e !== focus && e.p1 && e.warn && e.t >= focus.t - 30000 && e.t <= focus.t)
      : focus?.lines
      ? events.filter((e) => e.lines && e.warn && e.t < focus.t && e.t >= focus.t - 45000 && !e.afterDeath)
      : []
    const otherFalls = events.filter(e => e.pitFall && e.warn && e !== focus)
    return [...prior, ...otherFalls]
  },
  describe: e => e.towerWave ? [e.correction, e.plan, e.actual].filter(Boolean).join('\n') : e.detail,
}
