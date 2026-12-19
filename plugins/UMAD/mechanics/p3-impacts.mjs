// One effect per action packet, including zero-hit donuts. 264 names the
// original target even when the 21/22 list consists only of bystanders.
const colors = {
  fire: ['255, 99, 43', '255, 190, 102'],
  water: ['38, 159, 255', '136, 230, 255'],
  thunder: ['170, 94, 255', '235, 194, 255'],
}
const effects = {
  BAF3: ['fire', 5], BAF4: ['fire', 10, 5],
  BAF5: ['water', 5], BAF6: ['water', 10, 5],
  BB12: ['thunder', 11], BB0C: ['thunder', 5],
}
const inArena = (x,y) => Math.hypot(x-100,y-100) <= 23

export function collectImpact(m, k, x, t) {
  if (k === '30' && x[2] === '641') {
    ;(m.waterEnds ??= []).push([t,x[7]])
    return
  }
  const meta = k === '264'
  if (!meta && k !== '21' && k !== '22') return
  const skill = x[meta ? 3 : 4]
  if (!Object.hasOwn(effects,skill)) return
  const seq = x[meta ? 4 : 44]
  const key = [skill,x[2],seq || t].join(':')
  const packets = m.impacts ??= new Map()
  if (!packets.has(key)) packets.set(key,{ skill, targets:new Map() })
  const row = packets.get(key)
  if (meta) {
    if (x[10] && x[10] !== 'E0000000' && x[10] !== '0') row.main = x[10]
    return
  }
  row.t ??= t
  if (inArena(+x[40],+x[41])) row.source = [+x[40],+x[41]]
  if (x[6] && x[6] !== 'E0000000' && x[6] !== '-1') {
    row.first ??= x[6]
    if (inArena(+x[30],+x[31])) row.targets.set(x[6],[+x[30],+x[31]])
  }
}

function position(player,t) {
  let best, delta = 1201
  for (const v of player?.track ?? []) {
    const dt = Math.abs(v[0]-t)
    if (dt < delta && inArena(v[1],v[2])) {
      best = v
      delta = dt
    }
  }
  return best
}

export function p3Impacts(p, aoes) {
  const m = p.encounter?.p3
  if (!m?.impacts) return
  const used = new Map()
  for (const {skill,t,source,main,first,targets} of m.impacts.values()) {
    if (t == null) continue
    const [element,r,rIn] = effects[skill]
    const [flash,stroke] = colors[element]
    let xy, estimated = false
    if (skill === 'BB12') {
      xy = source
    } else {
      // BB0C and the crystal helpers frequently report their previous position.
      // A donut's damage recipients are never evidence for its center.
      let id = main || (!rIn && first)
      const available = id => Math.abs(t - (used.get(skill+':'+id) ?? -Infinity)) > 400
      if (!id && skill === 'BAF6') {
        id = m.waterEnds?.find(([at,who]) => Math.abs(at-t)<500 && available(who))?.[1]
        estimated = true
      }
      if (!id && skill === 'BAF4' && source &&
          source.every(v=>Math.abs(Math.abs(v-100)-9.9)<0.15)) {
        // FFLogs omits the original target on empty rings. Match the two
        // simultaneous crystal casts to distinct nearby players.
        id = p.party.filter(a=>available(a.id)).map(a=>{
          const v = position(a,t)
          return { id:a.id, d:v && v[4]!==0 ? Math.hypot(v[1]-source[0],v[2]-source[1]) : Infinity }
        }).filter(a=>Number.isFinite(a.d)).sort((a,b)=>a.d-b.d)[0]?.id
        estimated = true
      }
      if (!id) continue
      xy = targets.get(id) ?? position(p.party.find(a=>a.id===id),t)?.slice(1,3)
      used.set(skill+':'+id,t)
    }
    if (!xy) continue
    aoes.push({kind:rIn?'donut':'circle',skill,x:xy[0],y:xy[1],r,
      ...(rIn?{rIn}:{}),start:t,hit:t,end:t+520,flash,stroke,...(estimated?{estimated:true}:{})})
  }
}
