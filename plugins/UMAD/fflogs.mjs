import { ffRange } from './mechanics/ranges.mjs'
import { indexMechanics, restoreObjects, tower, trackBoss } from './fflogs-fields.mjs'
import { collect } from './mechanics/dancing.mjs'
import { ffMagic } from './mechanics/umad-p4.mjs'
import { impactRadius } from './mechanics/umad-p5.mjs'
// Public reports can return English spell names even on the CN host.
export const castNames = {
  C403: '恶狠狠毁荡', BCF2: '众神之像', BAA6: '连环环陷阱', C622: '制裁之光',
  BAB9: '唰啦啦传送', BABA: '传送', C24C: '终末双腕', BABC: '遗弃末世', BABD: '制裁之光',
  BAD2: '未来终结', BAD3: '过去终结', BADC: '消灭之脚', BADD: '消灭之脚', BADF: '异三角',
  BACD: '破坏之翼', BACE: '破坏之翼', C487: '破坏之翼', C3F7: '疼飕飕暴风',
  C2E2: '决战', C2E3: '决战', BAF2: '深层痛楚', BB09: '暴雷', BB12: '暴雷', C2D6: '幻化',
  BAFD: '经度聚爆', BAFE: '纬度聚爆', BB13: '真空波', BB00: '本影爆碎', BAE5: '放大',
  C571: '地震', C572: '地震', BAE6: '响亮亮耳光', BAE7: '响亮亮耳光', BAFB: '黑洞',
  BB01: '诅咒敕令', BAEC: '本色出演的我', BAED: '本色出演的我', BD66: '白洞',
  BB0F: '冰封', BB11: '冰封', BAEF: '轰隆隆跺脚', BB02: '轰击', BB05: '顶起',
  C2DC: '闹哄哄魂击', C5DE: '劈啪啪暴雷', C24A: '扑腾腾究极', BB20: '烈焰', BB21: '海啸',
  C394: '生者暗黑光', C395: '死者暗黑光', BA98: '扩大大冰封', BA9B: '扩大大冰封',
  BA9E: '扩大大冰封', BA9F: '劈啪啪暴雷', BAA0: '劈啪啪暴雷', BAA1: '劈啪啪暴雷',
  BAA4: '魔法储存', BAA5: '魔法放出', C396: '生死之境', C393: '无之泛滥', C3A1: '无之泛滥',
  BB14: '大十字', BB1E: '烈焰', BB1F: '海啸', BB22: '混沌之炎', BB23: '混沌之炎',
  BB24: '混沌之水', BB25: '混沌之水', BA94: '玄乎乎魔法', BA95: '扩大大冰封',

  BB42: '三星', C24E: '二选一的灾祟', C24F: '二选一的灾祟', BB3B: '混沌末世', BB3C: '混沌末世',
  BB37: '遗弃末地', BB38: '遗弃末世', BB35: '遗弃末世', BB3A: '遗弃末点', BB40: '连续究极',
  C13F: '洪水', BB50: '癫狂交响曲', BB51: '癫狂交响曲', BB3E: '混沌涡旋',
}
export const statusName = { BBC: '第一目标', BBD: '第二目标', BBE: '第三目标', '154C': '侵蚀', '154D': '腐蚀' }
export const phases = [3, 4]
export const partySize = 8
export function consume({p, d, phaseID, review, actors, member, hex, heading, ok, abilities}, rows) {
  const party = p.party
  const holes = new Map(), starts = new Map()
  const { completions, members } = indexMechanics(d.events)
  const objects = { gravity: [], pools: [], directions: [], teleports: [], gems: [] }
  const snapshots = new Map()
  const identity = (e) => [e.abilityGameID, e.sourceID, e.sourceInstance ?? 0, e.targetID].join(':')
  if (!phaseID || phaseID === 4)
    for (const e of d.events) {
      if (e.type !== 'calculateddamage' || !member(e.targetID)) continue
      const id = identity(e)
      if (!snapshots.has(id)) snapshots.set(id, [])
      snapshots.get(id).push(e.timestamp)
    }
  for (const {e,t,src,dst,target,ability,k,type,stage,resources} of rows) {
    if (actors.get(e.sourceID)?.type === 'NPC' && ['cast','begincast','calculateddamage'].includes(type)) {
      if (!p.encounter) collect(p,'init',{},t)
      ffRange(p.encounter,e,k,target,heading,completions.get(e))
    }
    trackBoss(p, stage, src, actors.get(e.sourceID)?.gameID, e.sourceResources, t, heading)
    trackBoss(p, stage, dst, actors.get(e.targetID)?.gameID, e.targetResources, t, heading)
    if (type === 'cast' && actors.get(e.sourceID)?.type === 'NPC' && ['BAA9','BABA','BB13'].includes(k)) {
      for (const a of k === 'BB13' ? party : target ? [target] : [])
        p.pushes.push({t,id:a.id,skill:k,name:castNames[k]||abilities.get(ability)||k,kind:k==='BABA'?'teleport':'knockback'})
    }
    if (stage === 5 && target && ((type === 'cast' && k === 'C61A') ||
        (type === 'applydebuff' && ability === 1000000 + 0x1418 && e.extraAbilityGameID === 0xC61A)))
      collect(p, '21', { 4: 'C61A', 6: dst }, t)
    if ((stage === 1 || stage === 3) && type === 'death' && target) collect(p, '25', {2:dst}, t)
    if (type === 'headmarker' && member(src))
      collect(p, '27', { 2: src, 6: hex(e.markerID).padStart(4, '0') }, t)
    if (
      stage === 4 &&
      ability === 1000000 + 0x808 &&
      ['applydebuff', 'refreshdebuff', 'applybuff', 'refreshbuff'].includes(type) &&
      Number.isInteger(e.extraInfo)
    ) {
      collect(p, '26', { 2: '808', 7: '4:' + dst, 9: hex(e.extraInfo) }, t)
    }
    if (target && ability >= 1000000 && /^(apply|remove|refresh)(debuff|buff)$/.test(type)) {
      const key = hex(ability - 1000000)
      if (stage === 1 && type === 'applydebuff' && /^(130[C-F]|13D[789A])$/.test(key))
        objects.directions.push({id:dst,key,end:t+e.duration})
      if (type.startsWith('remove')) {
        if (stage === 4 || (stage === 3 && key === '641')) collect(p, '30', { 2: key, 7: dst }, t)
        continue
      }
      const end = t + (e.duration > 0 ? e.duration : 9999000)
      if (type.startsWith('apply') && !(stage === 4 && /^15A[789A]$/.test(key) && !(e.duration > 0)))
        collect(p, '26', { 2: key, 4: (end - t) / 1000, 7: dst }, t)
    }
    if (stage !== 3) {
      if (actors.get(e.sourceID)?.type !== 'NPC') continue
      const caster = completions.get(e) ?? e
      const actor = '4:' + caster.sourceID + ':' + (caster.sourceInstance ?? 0)
      const loc = caster.sourceResources ?? e.sourceResources,
        dest = e.targetResources
      const angle = Number.isFinite(loc?.facing) ? heading(loc.facing) : NaN
      if (stage === 1 && k === 'BAAC' && type === 'calculateddamage' && target && ok(dest))
        objects.gravity.push({t,x:dest.x/100,y:dest.y/100})
      if (stage === 1 && type === 'cast' && k === 'BAAF' && ok(loc))
        objects.pools.push({t,x:loc.x/100,y:loc.y/100})
      if (stage === 1 && type === 'cast' && k === 'BABA' && target && ok(dest))
        objects.teleports.push({t,id:dst,x:dest.x/100,y:dest.y/100})
      if (type === 'cast' && ok(loc) && Number.isFinite(angle) &&
          ((stage===1 && /^(BA98|BA9B|BA9E|BA9F|BAA0|BAA1|BAB3|BAB4)$/.test(k)) ||
           (stage===2 && /^(BACD|BACE|BADC|BADD)$/.test(k))))
        collect(p,'21',{2:actor,4:k,40:loc.x/100,41:loc.y/100,43:angle},t)
      if (stage === 5 && /^(C183|C269|BB3C|BB3D|BB37)$/.test(k) && (type === 'cast' || type === 'begincast'))
        collect(p, 'ff-field', {2: actor, 3: k, cast: type === 'begincast', x: loc?.x / 100, y: loc?.y / 100, h: angle}, t)
      if (stage === 5 && type === 'begincast' && /^C24[EF]$/.test(k))
        collect(p, '20', {2: actor, 4: k, 9: loc?.x / 100, 10: loc?.y / 100}, t)
      if (stage === 5 && type === 'cast' && /^(C24[EF]|BB4[AB])$/.test(k))
        collect(p, 'ff-choice', {2: actor, 4: k, 40: loc?.x / 100, 41: loc?.y / 100}, t)
      if (stage === 5 && impactRadius[k] && (type === 'cast' || type === 'calculateddamage'))
        collect(p, 'ff-impact', {
          actor, skill: k, packet: e.packetID, direct: type === 'cast',
          id: target?.id, x: dest?.x / 100, y: dest?.y / 100,
        }, t)
      if (stage === 5 && type === 'cast' && /^BB4[345]$/.test(k) && ok(loc))
        collect(p, 'ff-tower', {2:actor,4:k,40:loc.x/100,41:loc.y/100}, t)
      if (stage === 2 && type === 'cast') {
        if (k === 'BABE' || k === 'BABF') tower(p,e,members,actor,k)
        if (k === 'BAE0' && ok(loc))
          collect(p, 'ff-triangle', { 2: actor, sx: loc.x / 100, sy: loc.y / 100 }, t)
        if (k === 'BACF' && target) collect(p, '264', { 2: actor, 3: k, 10: dst }, t)
        if (k === 'C487' && ok(loc)) collect(p, '20', { 4: k, 9: loc.x / 100, 10: loc.y / 100 }, t)
      }
      if (stage === 1 && type === 'cast') {
        if (k === 'BAAA' && ok(loc))
          collect(p,'21',{2:actor,4:k,40:loc.x/100,41:loc.y/100,46:members.get(e.packetID)?.size},t)

        if (target && /^(BAA8|BAA7|BAB6|BAA2|BAA3|BAB0)$/.test(k))
          collect(p,'264',{2:actor,3:k,9:angle,10:dst},t)
        if (k === 'BAA8' && target) {
          collect(p, 'ff-laser', {source:actor,target:dst}, t)
          collect(p,'21',{2:actor,4:k,6:dst,30:dest?.x/100,31:dest?.y/100},t)
        }
        if (k === 'BAB1' || k === 'BAB2')
          collect(p, '21', {2:actor,4:k,43:angle}, t)
      }
      if (stage === 4 && (type === 'begincast' || type === 'cast')) {
        const token = actor + '-' + k
        if (type === 'begincast') starts.set(token, t)
        ffMagic(p, collect, type, k, actor, starts.get(token), t, loc, angle, e.duration)
      }
      if (type === 'begincast' && ok(loc) && ((stage === 1 && /^(BA98|BA9B|BA9E|BA9F|BAA0|BAA1)$/.test(k)) ||
          (stage === 2 && /^(BACD|BACE)$/.test(k))))
        collect(
          p,
          '20',
          { 2: actor, 4: k, 8: e.duration / 1000, 9: loc.x / 100, 10: loc.y / 100, 12: angle },
          t,
        )
      if (type === 'cast' && ['BB50', 'BB51'].includes(k)) collect(p, '21', { 2: actor, 4: k }, t)
      // Eyes may have damage only. Prefer snapshot time, suppress delayed damage duplicates.
      const hit =
        type === 'calculateddamage' ||
        (type === 'damage' && !snapshots.get(identity(e))?.some((s) => Math.abs(t - s) < 2000))
      if (stage === 4 && target && hit && ![7,10].includes(e.hitType) && /^(BA98|BA9E|BA9F|BAA1)$/.test(k))
        collect(p,'ff-hit',{key:k,target:dst},t)
      if (target && hit && stage !== 4) {
        if (stage === 5 && ![7,10].includes(e.hitType))
          collect(p,'ff-hit',{key:k,target:dst,packet:actor},t)
        if (stage === 1 && ![7,10].includes(e.hitType))
          collect(p, 'ff-hit', {key:k,target:dst,packet:e.packetID ?? actor}, t)
        p.hits.push([t, k, '', actor, party.indexOf(target), actor + ':' + t])
        if (stage !== 5 && k !== 'BAAA' && ok(loc) && ok(dest) && Number.isFinite(angle) &&
            !/^(BA98|BA9B|BA9E|BA9F|BAA0|BAA1|BAB3|BAB4|BACD|BACE|BADC|BADD)$/.test(k))
          collect(
            p,
            '22',
            {
              2: actor,
              4: k,
              6: dst,
              30: dest.x / 100,
              31: dest.y / 100,
              40: loc.x / 100,
              41: loc.y / 100,
              43: angle,
            },
            t,
          )
      } else if (target && hit && /^(BB1[456789ABCD]|BB2[012345]|C39[456]|C24A)$/.test(k)) {
        const npc = '4:' + src + (k === 'BB14' ? '' : ':' + (e.sourceInstance ?? 0))
        p.hits.push([t, k, '', npc, party.indexOf(target), e.packetID])
        const loc = e.targetResources
        collect(p, '22', { 2: npc, 4: k, 6: dst, 30: loc?.x / 100, 31: loc?.y / 100 }, t)
      }
      continue
    }
    const loc = e.sourceResources
    if (type === 'begincast' && (k === 'BAE9' || k === 'BAEE'))
      collect(p,'20',{2:src,4:k},t)
    if ((type === 'cast' && /^(BAE8|BAE9|BAEE)$/.test(k)) ||
        (type === 'calculateddamage' && target && (k === 'BAEA' || k === 'BAEB')))
      collect(p,'21',{
        2:src + ':' + (e.sourceInstance ?? 0), 4:k, 44:e.packetID,
        30:e.targetResources?.x / 100, 31:e.targetResources?.y / 100,
        40:loc?.x / 100, 41:loc?.y / 100, 43:Number.isFinite(loc?.facing) ? heading(loc.facing) : NaN,
      },t)
    if (type === 'cast') {
      if (k === 'BAF2') objects.birth=t
      if (/^(BAF4|BAF5|BAF8)$/.test(k) && ok(loc)) objects.gems.push({t,skill:k,x:loc.x/100,y:loc.y/100})
      if (k === 'BAE3' && ok(loc) && Math.abs(Math.hypot(loc.x-10000,loc.y-10000)-2000)<100)
        collect(p,'ff-wave',{x:loc.x/100,y:loc.y/100},t)
      if (k === 'BB13' && ok(loc)) collect(p,'21',{4:k,40:loc.x/100,41:loc.y/100},t)
      if (/^(BAF[3456]|BB12|BB0C)$/.test(k))
        collect(p, '21', {
          2: src + ':' + (e.sourceInstance ?? 0), 4: k, 6: target?.id,
          30: resources?.x / 100, 31: resources?.y / 100,
          40: loc?.x / 100, 41: loc?.y / 100, 44: e.packetID,
        }, t)
    }
    if (target && (type === 'damage' || type === 'heal') && Number.isFinite(e.amount)) {
      collect(p,'ff-hp',{id:dst,amount:type==='damage'?-e.amount:e.amount},t)
      if (k === 'BAFA') collect(p,'21',{4:k,6:dst,24:resources?.hitPoints},t)
    }
    if (target && type === 'calculateddamage' && k === 'BD66')
      collect(p,'21',{4:k,6:dst,24:resources?.hitPoints,25:resources?.maxHitPoints},t)
    if (type === 'begincast') starts.set(src + '-' + k, t)
    if (
      type === 'cast' &&
      ['BAE6', 'BAE7', 'BAEC', 'BAED', 'BAEF'].includes(k) &&
      Number.isFinite(e.sourceResources?.facing)
    ) {
      collect(
        p,
        '20',
        { 2: src, 4: k, 12: String(heading(e.sourceResources.facing)) },
        starts.get(src + '-' + k) ?? t,
      )
    }
    if (
      target &&
      ((type === 'calculateddamage' && k !== 'BB0C') || (type === 'cast' && k === 'BB0C')) &&
      actors.get(e.sourceID)?.type === 'NPC'
    )
      p.hits.push([t, k, '', src, party.indexOf(target), e.packetID])
    if (actors.get(e.sourceID)?.gameID !== 19512 || !target || !e.sourceInstance) continue
    const id = src + '-' + e.sourceInstance
    if (!holes.has(id)) holes.set(id, { id, links: [], hits: [] })
    const h = holes.get(id)
    if (type === 'tether' && e.tetherID === 84) h.links.push([t, dst])
    if (k !== 'BAFC') continue
    if (ok(e.sourceResources)) {
      h.x = e.sourceResources.x / 100
      h.y = e.sourceResources.y / 100
    }
    if (type === 'calculateddamage') h.hits.push([t, dst])
    if (type === 'cast') (h.casts ??= []).push([t, dst])
  }
  restoreObjects(p,objects)
  if (phaseID === 4) {
    if (!p.encounter?.cross?.hits.some((h) => h.key === 'BB14')) throw Error('P4 未记录大十字结算')
    const r = review(p, true, 'fflogs-' + d.code)
    const first = r.events.find((e) => e.cross && e.warn)
    const last = r.badges
      .filter((b) => b.timer)
      .sort((a, b) => a.start - b.start)
      .at(-1)
    r.at = first?.t ?? Math.min(r.end, (last?.start ?? d.start) + 1200)
    return r
  }
  if (!phaseID && !p.encounter) return p
  if (!p.encounter) throw Error('未检出 P3 机制记录')
  const sets = []
  for (const hole of holes.values()) {
    for (const row of hole.casts || [])
      if (!hole.hits.some(([t]) => Math.abs(t - row[0]) < 500)) hole.hits.push(row)
    hole.hits.sort((a, b) => a[0] - b[0])
  }
  const valid = [...holes.values()]
    .filter((h) => h.hits.length && ok(h))
    .sort((a, b) => a.hits[0][0] - b.hits[0][0])
  for (const h of valid) {
    if (!sets.length || h.hits[0][0] - sets.at(-1)[0].hits[0][0] > 11000) sets.push([])
    sets.at(-1).push(h)
  }
  for (const set of sets) {
    // FFLogs has no ACT 03 spawn here. Keep observed tethers separate from round timing.
    const first = set[0].hits[0][0],
      roundStart = first - 7200
    for (const h of set) {
      h.start = roundStart
      h.visible = h.links[0]?.[0] ?? h.hits[0][0]
      h.end = Math.min(d.end, h.hits.at(-1)[0] + 3500)
      p.encounter.holes.push(h)
    }
  }
  if (!phaseID) return p
  const r = review(p, true, 'fflogs-' + d.code)
  r.at =
    r.events.find((e) => e.lines && e.warn)?.t ??
    r.events.find((e) => e.title === '黑洞 3 · 第1次')?.t ??
    r.events.find((e) => e.lines)?.t ??
    d.start
  return r
}

export function inspectEvent({ability,type,e,t,hits,casts,label}) {
  if (ability === 0xbafc && ['damage', 'calculateddamage'].includes(type))
    hits.push({ ms: t, type, instance: e.sourceInstance ?? null, target: label(e.targetID) })
  if ([0xbae6, 0xbae7, 0xbaec, 0xbaed].includes(ability) && ['cast', 'begincast'].includes(type))
    casts.push({
      ms: t,
      type,
      ability: ability.toString(16),
      face: e.sourceResources?.facing ?? e.sourceResources?.heading ?? null,
    })
}
export const mechanics = [19504,19512]
export const diagnostics = (hits, casts) => ({kefkaCasts: casts, blackHoleDamageRows: hits})
export function summary(r, phase, file) {
  const ticks = r.events.filter((e) => e.lines)
  return !phase
    ? {
        file,
        summary: r.text,
        phases: r.phases.length,
        checks: r.events.filter((e) => e.warn || e.cross || e.lines),
      }
    : phase === 4
      ? {
          file,
          timers: r.badges.filter((b) => b.timer).length,
          casts: r.events
            .filter((e) => /^大十字 /.test(e.title))
            .map((e) => ({ ms: e.t - r.start, title: e.title, labels: e.notes })),
          checks: r.events
            .filter((e) => e.cross)
            .map((e) => ({
              ms: e.t - r.start,
              title: e.title,
              warning: e.warn,
              detail: e.detail,
              players: e.checks,
            })),
        }
      : {
          file,
          holes: r.holes.length,
          tethers: r.holes.flatMap((h) => h.links).length,
          markers: r.signs.length,
          mahjong: r.events.find((e) => e.title === '麻将点名')?.detail,
          checks: ticks.map((e) => ({
            ms: e.t - r.start,
            title: e.title,
            warning: e.warn,
            reason: e.reason,
            lines: e.lines.map((l) => l.summary),
          })),
        }
}
