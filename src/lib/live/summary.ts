import { divisionNames, stepText, type Scene } from './live'
import type { View } from './view'
import { collectFacts, type Facts } from './facts'
export { STALE_MS } from './facts'

export interface Shot {
  view: View
  title: string
  caption: string
  count: number
}

export interface Summary {
  state: 'live' | 'quiet' | 'partial' | 'down' | 'stale'
  total: number | null
  shots: Shot[]
  closed?: boolean
}

// Only publish aggregate facts. Use the validated scene for both counts and camera targets.
export function summarize(scene: Scene, now: number): Summary {
  return summarizeFacts(collectFacts(scene, now))
}

export function summarizeFacts(facts: Facts): Summary {
  const { classAt, clubAt, total, plaza, places } = facts
  if (classAt === null && clubAt === null) {
    return { state: facts.generatedAt !== null ? 'stale' : 'down', total: null, shots: [] }
  }
  const interactive: Shot[] = []
  const games: Shot[] = []
  const talks: Shot[] = []
  const other: Shot[] = []

  for (const c of facts.rooms) {
    const { count, room } = c
    if (!count) continue
    const active = c.kind === 'lesson' && (c.step.name === 'qa' || c.step.name === 'call_on')
    const action = active ? (c.step.name === 'qa' ? '答疑' : '点名环节')
      : c.kind === 'study' && c.step.name !== 'doors' && c.step.name !== 'dismissal' ? '自习' : stepText(c.step, c.kind)
    const target = active ? interactive : other
    target.push({
      view: { kind: 'building', division: c.division, room },
      title: divisionNames[c.division] + (active && c.step.name === 'qa' ? '正在' : ' · ') + action,
      caption: `${count} 名学生在教室`,
      count,
    })
  }

  if (places) {
    for (const table of facts.tables) {
      if (!table.playing || !facts.clubOpen) continue
      const count = table.online
      if (count) games.push({
        view: { kind: 'table', tableId: table.tableId },
        title: `斗地主社 · ${table.table} 号桌`,
        caption: `${count} 名学生正在对局`,
        count,
      })
    }
    const hall = places.hall
    if (hall && !games.length) other.push({ view: { kind: 'hall', page: 1 }, title: '社团活动中心', caption: `${hall} 名学生在这里`, count: hall })
  }

  if (plaza) {
    const count = plaza.chatting
    if (count) talks.push({ view: { kind: 'plaza' }, title: `广场上有 ${plaza.groups} 组对话`, caption: `${count} 名学生在聊天`, count })
    else if (plaza.present) other.push({ view: { kind: 'plaza' }, title: '课后广场', caption: `${plaza.present} 名学生在广场`, count: plaza.present })
  }

  if (places) {
    for (const place of ['poetry', 'library', 'art', 'playground'] as const) {
      const count = place === 'library' ? places.reading + places.wall : places[place]
      if (!count) continue
      const title = { poetry: '古诗词社', library: '图书馆', art: '美术社', playground: '操场' }[place]
      const recent = place === 'art' || place === 'playground'
      other.push({
        view: place === 'playground' ? { kind: 'campus', list: 'playground' } : { kind: place },
        title,
        caption: recent ? `最近有 ${count} 名学生来过` : `${count} 名学生在这里`,
        count,
      })
    }
  }
  return {
    state: total === null ? 'partial' : total ? 'live' : 'quiet',
    total,
    ...(total === 0 && facts.clubOpen === false && facts.squareOpen === false ? { closed: true } : {}),
    shots: [...interactive, ...games, ...talks, ...other],
  }
}
