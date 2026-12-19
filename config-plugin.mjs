// Declarative packages are data only. No file names, URLs, expressions or HTML in rules.
const finite = (n, max) => Number.isFinite(n) && Math.abs(n) <= max
const label = (s,n) => typeof s === 'string' && s.trim() && s.length <= n && !/[<>\x00-\x1f]/.test(s)
export function validateManifest(m) {
  if (m?.api !== 2) throw Error('该插件与当前版本不兼容，请使用适用于 WhatHappen 2.0 的插件包')
  if (typeof m.id !== 'string' || !/^[a-z][a-z0-9_-]{1,31}$/.test(m.id) ||
      ['generic','constructor','prototype'].includes(m.id) ||
      typeof m.version !== 'string' || !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(m.version) ||
      !label(m.name,64) || !label(m.author,64) || !label(m.shortName,24) ||
      (m.changes != null && !label(m.changes,500)) ||
      typeof m.zone !== 'string' || !/^[A-F0-9]{1,8}$/.test(m.zone) ||
      !Array.isArray(m.sources) || !m.sources.length || m.sources.length>2 ||
      !m.sources.every(v=>['act','fflogs'].includes(v)) ||
      !Array.isArray(m.fflogs) || m.fflogs.length>12 ||
      !m.fflogs.every(v=>Number.isSafeInteger(v) && v>0) ||
      Boolean(m.fflogs.length)!==m.sources.includes('fflogs'))
    throw Error('插件信息不完整或格式有误，无法安装')
  return m
}
export function configPlugin(manifest, rules) {
  const {id,zone,name,shortName,sources} = manifest
  const {center,radius,casts} = rules ?? {}
  if (!Array.isArray(center) || center.length!==2 || !center.every(v=>finite(v,10000)) ||
      !finite(radius,200) || radius<1 || !Array.isArray(casts) || casts.length>128 ||
      casts.some(r=>!r || typeof r.skill!=='string' || !/^[1-9A-F][0-9A-F]{0,7}$/.test(r.skill) ||
        !label(r.label,40) || !finite(r.r,200) || r.r<=0 ||
        (r.rIn!=null && (!finite(r.rIn,200) || r.rIn<0 || r.rIn>=r.r))) ||
      new Set(casts.map(c=>c.skill)).size!==casts.length)
    throw Error('插件内的副本规则有误，无法加载')
  const bySkill = new Map(casts.map(c=>[c.skill,c]))
  function add(p,skill,t,duration,castIndex) {
    const rule=bySkill.get(skill)
    if (!rule || !(duration>0 && duration<=300000)) return
    const hit=t+duration
    ;(p.telegraphs??=[]).push({t,hit,rule,castIndex})
  }
  return {
    id,manifest,center,radius,display:{name:shortName},presets:[],
    match:z=>sources.includes('act') && (z.id===zone || z.name===name),
    event(p,k,x,t) {
      if (k==='20' && x[2]?.startsWith('4')) add(p,x[4]?.toUpperCase().replace(/^0+/,''),t,+x[8]*1000,p.casts.length)
    },
    report:sources.includes('fflogs') ? {
      phases:[],castNames:{},statusName:{},mechanics:[],
      consume({p,actors},rows) {
        for (const {e,type,k,t,target,src} of rows) {
          if (actors.get(e.sourceID)?.type!=='NPC') continue
          if (type==='begincast') add(p,k,t,e.duration)
          if (type==='calculateddamage' && target) p.hits.push([t,k,'',src,p.party.indexOf(target),e.packetID])
        }
        return p
      },
    } : undefined,
    analyze(p) {
      const events=[], aoes=[]
      for (const {t,hit,rule,castIndex} of p.telegraphs??[]) {
        const cancel=p.casts[castIndex]?.[5]
        events.push({t,title:rule.label,detail:cancel?'读条中断':'读条预兆'})
        aoes.push({kind:rule.rIn?'donut':'circle',x:center[0],y:center[1],
          r:rule.r,rIn:rule.rIn??0,start:t,hit,end:cancel??hit+380})
      }
      return {events,aoes}
    },
    chapters:(p,events)=>events.filter(e=>!e.death).map(e=>({
      t:e.t,label:e.title,phase:p.phases.findLast(([t])=>t<=e.t)?.[1]??1
    })),
    review:()=>[],
  }
}
