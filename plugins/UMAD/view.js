registerView('umad', {
  marker: a => a.kind === 'stars',
  dual: phase => phase === 3,
  logRows(ev) {
    if (!ev.lines) return
    const text = ev.title + '　凯夫卡为 12 点，顺时针编号' +
      (ev.afterDeath ? '　已有阵亡，后续仅供参考' : '') +
      (ev.reason ? '　未判定 · ' + ev.reason : '')
    return [{text, heading: true}, ...ev.lines.map(line => ({
      text: line.summary,
      cls: line.mismatch ? 'wrong' : line.extra.length || line.unknown ? 'check' : '',
    }))]
  },
  fixed: b => !b.p2 && !b.p5,
  overlay({p,t,T,X,Y,points}) {
    const resolution = p.events.findLast((e) => e.lines && t >= e.t && t - e.t < 3500)
    const lineFor = (h) => resolution?.lines.find((l) => l.x === h.x && l.y === h.y)
    const holes = (p.holes || []).filter((h) => h.start <= t && t < h.end)
    // Rounds 1 and 4 consume each tether once. Never redraw it after the
    // impact flash, even if despawn is delayed or missing. Rounds 2/3 reuse it.
    const activeLink = h => {
      const link = last(h.links, t)
      if (link && (h.round === 1 || h.round === 4) &&
          h.impacts.some(([s]) => link[0] <= s && s <= t)) return
      return link
    }

    for (const h of holes) {
      const line = lineFor(h)
      const impacts = h.impacts.filter(([s]) => s <= t && t - s < (line ? 1300 : 650))
      for (const link of impacts.length ? impacts : [activeLink(h)]) {
        const q = points[p.party.findIndex((a) => a.role === link?.[1])]
        if (!q || !link) continue
        g.save()
        g.lineCap = 'round'
        g.beginPath()
        g.moveTo(X(h.x), Y(h.y))
        g.lineTo(X(q[1]), Y(q[2]))
        g.strokeStyle = '#18181b'
        g.lineWidth = 5.5
        g.stroke()
        const recipient = line?.actualRole === link[1]
        if (impacts.length && line?.actualRole && !recipient) g.setLineDash([5, 5])
        g.strokeStyle = impacts.length ? (recipient && line?.mismatch ? '#f87171' : '#fde047') : '#d8b4fe'
        g.lineWidth = 2.6
        g.stroke()
        g.restore()
      }
    }

    for (const h of holes) {
      const x = X(h.x),
        y = Y(h.y),
        active = activeLink(h)
      g.save()
      g.translate(x, y)
      g.shadowColor = 'rgba(0,0,0,0.45)'
      g.shadowBlur = 6
      box(-13, -13, 26, 26, active ? '#e9d5ff' : '#9333ea', 13)
      box(-11, -11, 22, 22, T.holeBg, 11)
      g.strokeStyle = '#c084fc'
      g.lineWidth = 1.6
      g.beginPath()
      g.arc(0, 0, 7, 0.2, 4.8)
      g.stroke()
      const line = lineFor(h)
      if (line) {
        g.shadowBlur = 0
        const color = line.mismatch ? '#f87171' : line.unknown || line.extra.length ? '#fbbf24' : '#fafafa'
        box(-14, -14, 28, 28, color, 14)
        box(-11, -11, 22, 22, T.holeBg, 11)
        text(String(line.line), 0, 0, 15, color, 'center', true)
      }
      g.restore()
    }

    const anchor = p.anchors?.find((a) => a.start <= t && t < a.end)
    if (anchor) {
      const x = 377 - Math.sin(anchor.heading) * 309,
        y = 423 - Math.cos(anchor.heading) * 309
      const ty = y > 650 || y < 175 ? y : y + 36
      box(x - 24, y - 24, 48, 48, T.anchorBg, 24)
      strokeBox(x - 24, y - 24, 48, 48, '#a855f7', 24, 1.5)
      if (signIcons[17]) g.drawImage(signIcons[17], x - 21, y - 21, 42, 42)
      else text('凯', x, y, 22, '#e9d5ff', 'center', true)
      const tx = ty === y ? x + (x > 377 ? -98 : 98) : Math.min(645, Math.max(109, x))
      box(tx - 65, ty - 11, 130, 22, T.badgeBg, 6)
      strokeBox(tx - 65, ty - 11, 130, 22, T.badgeBorder, 6, 1)
      const direction = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][
        (8 - Math.round((anchor.heading * 4) / Math.PI)) % 8
      ]
      text('凯夫卡 · ' + direction + ' 12点 ↻', tx, ty, 12, T.badgeText, 'center', true)
    }
    return { resolution, holes }
  },
  footer({p,t,T,e}, {resolution,holes}) {
    const magic = p.events.findLast(e => e.magicCast && e.t <= t && t < e.t + e.magicCast)
    const cast = magic ? {
      label: magic.title + ' · ' + magic.detail,
      progress: (t - magic.t) / magic.magicCast,
      remaining: (Math.ceil((magic.t + magic.magicCast - t) / 100) / 10).toFixed(1) + 's',
    }
      : bossCastAt(p.casts, t)
    drawBossHealth(p, t, T)
    if (cast) drawBossCast(cast, T)
    if (resolution) {
      const issue =
        resolution.lines.find((l) => l.mismatch) || resolution.lines.find((l) => l.extra.length)
      const label = resolution.afterDeath
        ? '阵亡后续'
        : resolution.repeat
          ? '重复命中'
          : issue?.mismatch
            ? '接线不符'
            : issue
              ? '额外命中'
              : resolution.reason || resolution.lines.some((l) => l.unknown)
                ? '待核对'
                : '接线符合'
      text(
        resolution.title + '  ·  ' + label,
        44,
        779,
        15,
        resolution.warn ? T.danger : T.text,
        'left',
        true,
        450,
      )
      text('凯夫卡 12 点起顺时针编号', 708, 779, 12, T.muted, 'right')
      text(
        issue?.summary ||
          resolution.reason ||
          resolution.lines.map((l) => l.line + '线 ' + l.direction + ' · ' + l.got).join('    '),
        44,
        803,
        14,
        issue ? T.danger : T.textSub,
        'left',
        true,
        664,
      )
    } else {
      const impact = showAoes && p.aoes?.find(a =>
        t >= a.hit && t < a.end && /^(BB55|C65[345])$/.test(a.skill) && (a.estimated || a.skill === 'BB55'))
      const ring = showAoes && p.aoes?.find(a => a.estimated && t >= a.hit && t < a.end &&
        (a.skill === 'BAF4' || a.skill === 'BAF6'))
      const caption = ring ? (ring.skill === 'BAF4' ? '烈焰' : '混沌之水') + ' · 圆心估算'
        : impact && (impact.skill === 'BB55'
        ? '核爆扩散 · 25m' + (impact.estimated ? '（圆心估算）' : '')
        : '魔击 · 部分圆心估算')
      if (e?.pitFall && e.bossOffset) {
        text(e.title + '   ' + e.pitSummary, 44, 780, 16, T.danger, 'left', true, 664)
        text(e.bossOffset, 44, 804, 15, T.textSub, 'left', true, 664)
      } else if (e?.towerWave && e.actual) {
        if (e.correction) text(e.title + '　' + e.correction, 44, 773, 14, T.danger, 'left', true, 664)
        text((e.correction ? '' : e.title + '　') + (e.plan == null ? '实际结算' : e.plan || '分组信息不全'), 44, e.correction ? 792 : 778, 14, T.textSub, 'left', true, 664)
        text(e.actual, 44, e.correction ? 810 : 803, 14, e.warn && !e.correction ? T.danger : T.text, 'left', true, 664)
      } else if (e) text(
        e.p1 ? p.events.filter(v => v.p1 && Math.abs(v.t - e.t) < 100)
          .map(v => v.title + '   ' + v.detail).join('  /  ') : e.title + '   ' + e.detail,
        44,
        791,
        16,
        e?.warn ? T.danger : T.text,
        'left',
        true,
        holes.length || caption ? 475 : 664,
      )
      if (caption) text(caption, 708, 791, 13, T.textSub, 'right', true, 184)
      if (holes.length) text(
        '黑洞 ' + holes[0].round + '  /  ' + holes.length + ' 个',
        708,
        791,
        13,
        T.muted,
        'right',
      )
    }
  },
  badge({a,activeTags,t,T,y,tagLeft,tagMaxW,timers,tags,i}) {
    const tower = activeTags.find((b) => b.p2 && b.role === a.role)
    const star = activeTags.find(b => b.p5 && b.role === a.role)
    if (star) {
      const goal = star.planned ? ' → ' + star.planned + '塔' : ''
      const actual = t >= star.hit && star.resolved !== star.planned ? '  实际 ' + star.resolved : ''
      text('第 ' + star.round + ' 轮  ' + star.label + goal + actual, tagLeft, y + 15, 14, T.warn, 'left', true, tagMaxW)
    } else if (tower) {
      const { label, group, action, round } = tower
      text('【' + label + '】', tagLeft, y + 15, 14, label === '无' ? T.textSub : T.warn, 'left', true)
      if (group) {
        text(group + '组', tagLeft + 68, y + 15, 13, T.text, 'left', true)
        if (action) text('【' + action + '】', tagLeft + 100, y + 15, 14,
          action === '踩塔' ? T.healer : T.textSub, 'left', true)
      }
      if (round) text('第 ' + round + ' 轮', tagLeft + 166, y + 15, 13, T.textSub, 'left')
    } else if (timers[i].length) return false
    else if (activeTags.some(b => b.role === a.role && b.route)) {
      const mj = activeTags.find(b => b.role === a.role && b.route)
      text(mj.label + '麻  ·  ' + mj.route, tagLeft, y + 15, 14, T.warn, 'left', true)
    } else if (activeTags.some(b => b.role === a.role && b.label.endsWith('触发死超'))) {
      const state = activeTags.find(b => b.role === a.role && b.label.endsWith('触发死超'))
      const other = tags[i] === state.label ? '' : tags[i] + '  '
      text(other + '【' + state.label + '】', tagLeft, y + 15, 13, T.warn, 'left', true, tagMaxW)
    } else return false
    return true
  },
  aoe({a,X,Y,scale,isHit}) {
    if (a.kind !== 'stars') return false
    const palette = { 火: '#ff974d', 冰: '#60caff', 雷: '#ffe358' }
    for (const b of [...a.inactive, ...a.points]) {
      const color = palette[b.label?.[0] || b.element]
      g.beginPath()
      g.arc(X(b.x), Y(b.y), 3 * scale, 0, 2 * Math.PI)
      g.setLineDash(b.label ? [] : [5, 6])
      g.lineWidth = b.label ? 2.8 : 1.7
      g.strokeStyle = b.label ? color : color + '70'
      g.stroke()
      if (!b.label) continue
      g.fillStyle = color + '38'
      g.fill()
      const lx = X(100 + (b.x - 100) * 1.54), ly = Y(100 + (b.y - 100) * 1.54)
      const desc = b.label + (isHit ? ' ' + b.count + '/2' : '')
      box(lx - 34, ly - 12, 68, 24, '#101525eb', 6)
      text(desc, lx, ly, 14, isHit && b.count !== 2 ? '#ff8888' : color, 'center', true)
    }
    return true
  },
})
