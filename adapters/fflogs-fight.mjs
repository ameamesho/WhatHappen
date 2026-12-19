import { forReport, generic } from '../plugins.mjs'
import { localStatusNames } from '../resources.mjs'
import { review, SELF_MOVE_SKILLS, TARGET_MOVE_SKILLS } from '../core.mjs'
import { recordHealth } from '../boss-health.mjs'
const jobs = {
  Paladin: '骑',
  Warrior: '战',
  DarkKnight: '暗',
  Gunbreaker: '绝',
  WhiteMage: '白',
  Scholar: '学',
  Astrologian: '星',
  Sage: '贤',
  Monk: '僧',
  Dragoon: '龙',
  Ninja: '忍',
  Samurai: '盘',
  Reaper: '镰',
  Viper: '蝰',
  Bard: '诗',
  Machinist: '机',
  Dancer: '舞',
  BlackMage: '黑',
  Summoner: '召',
  RedMage: '赤',
  Pictomancer: '绘',
}
const hex = (n) => n.toString(16).toUpperCase()
const heading = (f) => Math.atan2(Math.cos(f / 100), Math.sin(f / 100))
const ok = (r) => Number.isFinite(r?.x) && Number.isFinite(r?.y)
export function reportFight(d) {
  const mod = forReport(d.fight.encounterID)
  if (!mod.report) return phaseReport(d, 0, generic)
  try {
    return phaseReport(d, 0, mod)
  } catch (error) {
    console.error(mod.id, '专项解析失败，尝试基础回放', error.message)
    return phaseReport(d, 0, generic)
  }
}

export function phaseReport(d, phaseID, mod = forReport(d.fight.encounterID)) {
  const names = localStatusNames()
  const f = d.fight
  const phases = f.phaseTransitions || []
  const phase = phases.find((v) => v.id === phaseID)
  const { report, manifest } = mod
  if (!phaseID && d.start !== f.startTime) throw Error('需要整场数据')
  if (phaseID && (!report?.phases.includes(phaseID) || !phase || d.start !== phase.startTime))
    throw Error('没有对应阶段的专项回放')
  const actors = new Map(d.actors.map((a) => [a.id, a]))
  const party = f.friendlyPlayers
    .map((id) => actors.get(id))
    .filter((a) => a?.type === 'Player' && a.subType !== 'LimitBreak')
    .map((a) => ({ id: String(a.id), job: jobs[a.subType] || '?', track: [], buffs: [] }))
  if (!party.length || party.length > 8 || (report?.partySize && party.length !== report.partySize)) throw Error('无法识别小队成员，或队伍人数不符合该副本插件要求')
  const member = (id) => party.find((a) => a.id === String(id))
  const p = {
    origin: 'fflogs',
    ...(phaseID ? { from: d.start } : {}),
    report: d.code,
    start: f.startTime,
    end: d.end,
    no: f.id,
    zone: { id: manifest?.zone ?? String(f.encounterID), name: manifest?.name ?? 'FFLogs #' + f.encounterID },
    mod: mod.id,
    party,
    marks: [],
    signs: [],
    hits: [],
    moves: [],
    pushes: [],
    towers: [],
    bosses: [],
    deaths: [],
    casts: [],
    phases: [[d.start, phaseID || (phases[0]?.startTime === d.start ? phases[0].id : 1)]],
    outcome: phaseID ? (f.kill ? '通关局' : '团灭局') : f.kill ? '完成' : '团灭',
  }
  const abilities = new Map((d.abilities || []).map((b) => [b.gameID, b.name]))
  const effects = new Map()
  const sample = (id, r, marker, t, impact = false) => {
    const a = member(id)
    if (!a) return
    if (ok(r)) {
      const prev = a.track.at(-1)
      const row = [
        t,
        r.x / 100,
        r.y / 100,
        Number.isFinite(r.facing) ? heading(r.facing) : (prev?.[3] ?? 0),
        r.hitPoints ?? prev?.[4] ?? 0,
        r.maxHitPoints ?? prev?.[5] ?? 0,
        r.mp ?? prev?.[6] ?? 0,
      ]
      if (impact && mod.inBounds?.(row[1], row[2]) !== false) row[7] = 2
      if (prev?.[0] === t) {
        if (prev[7] === 2 && row[7] !== 2) {
          row[1] = prev[1]
          row[2] = prev[2]
          row[7] = 2
        }
        a.track.pop()
      }
      a.track.push(row)
    }
    // Marker snapshots are sparse. No field does not mean removal.
    if (!Number.isInteger(marker) || marker < 1 || marker > 17) return
    const n = marker - 1
    for (const s of p.signs) {
      if (s.end || (s.id !== a.id && s.n !== n)) continue
      if (s.id === a.id && s.n === n) {
        s.seen = t
        return
      }
      s.end = t
    }
    p.signs.push({ id: a.id, n, start: t, seen: t })
  }
  // Stream normalized events in order. Consumers see only state up to the current row.
  function* rows() {
    let nextPhase = phases[0]?.id === p.phases[0][1] ? 1 : 0
    for (const e of d.events) {
      const t = e.timestamp,
        src = String(e.sourceID),
        dst = String(e.targetID),
        target = member(dst),
        ability = e.abilityGameID ?? 0,
        k = hex(ability),
        type = e.type
      if (!phaseID)
        while (phases[nextPhase]?.startTime <= t) {
          const next = phases[nextPhase++]
          p.phases.push([next.startTime, next.id])
        }
      const stage = p.phases.at(-1)[1]
      const resources = e.targetResources
      if (resources?.maxHitPoints && actors.get(e.targetID)?.type === 'NPC') {
        const boss = mod.healthTarget ? mod.healthTarget(stage, actors.get(e.targetID).gameID)
          : resources.maxHitPoints >= 1000000 && { name: 'NPC ' + actors.get(e.targetID).gameID, order: 0 }
        if (boss) recordHealth(p, t, dst, boss.name, resources.hitPoints, resources.maxHitPoints, boss.order)
      }
      if (type === 'begincast' && e.duration > 0 && actors.get(e.sourceID)?.type === 'NPC') {
        const npc = actors.get(e.sourceID)
        // FFLogs uses synthetic game IDs for anonymous mechanic helpers.
        const label = report?.castNames[k] || abilities.get(ability) || k
        p.casts.push([t, src, label, e.duration / 1000, !(npc.gameID >= 2000000)])
      }
      sample(src, e.sourceResources, e.sourceMarker, t)
      const impact = target && actors.get(e.sourceID)?.type === 'NPC' && ability > 7 &&
        (type === 'calculateddamage' || type === 'damage' || type === 'cast')
      sample(dst, e.targetResources, e.targetMarker, t, impact)
      if (type === 'cast' && member(src) && SELF_MOVE_SKILLS.has(k))
        p.moves.push({ t, id: src, skill: k, name: abilities.get(ability) || k, self: true })
      if (type === 'cast' && target && member(src) && TARGET_MOVE_SKILLS.has(k))
        p.moves.push({t,id:dst,skill:k,name:abilities.get(ability)||k})
      if (type === 'death' && target)
        p.deaths.push({ t, title: target.job + ' 阵亡', death: true, detail: '' })
      if (target && ability >= 1000000 && /^(apply|remove|refresh)(debuff|buff)$/.test(type)) {
        const key = hex(ability - 1000000),
          ref = key + '-' + src,
          slot = ref + '-' + dst
        const old = effects.get(slot)
        if (old) old[1] = Math.min(old[1], t)
        if (type.startsWith('remove')) {
          effects.delete(slot)
        } else {
          const end = t + (e.duration > 0 ? e.duration : 9999000)
          const buff = [t, end, names[key] || report?.statusName[key] || abilities.get(ability) || key, ref, end]
          effects.set(slot, buff)
          target.buffs.push(buff)
        }
      }
      yield { e, t, src, dst, target, ability, k, type, stage, resources }
    }
    for (const s of p.signs) s.end ??= Math.min(d.end, s.seen + 2000)
  }
  if (report) return report.consume({p,d,phaseID,review,actors,member,hex,heading,ok,abilities}, rows())
  for (const {e, t, k, type, target, src} of rows()) {
    if (target && type === 'calculateddamage' && actors.get(e.sourceID)?.type === 'NPC')
      p.hits.push([t, k, '', src, party.indexOf(target), e.packetID])
  }
  return p
}
