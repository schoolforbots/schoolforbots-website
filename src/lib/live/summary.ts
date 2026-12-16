import { classKey, divisionNames, isStudent, stepText, type Scene } from './live'
import type { View } from './rooms'

export const STALE_MS = 30_000

export interface Shot {
  view: View
  title: string
  caption: string
  teacher?: boolean
  count: number
}

export interface Summary {
  state: 'live' | 'quiet' | 'partial' | 'down' | 'stale'
  total: number | null
  shots: Shot[]
  closed?: boolean
}

// Only publish aggregate facts. Count after buildScene resolves students seen in multiple places.
export function summarize(scene: Scene, now: number): Summary {
  const fresh = (at: string | null) => at !== null && Math.abs(now - Date.parse(at)) <= STALE_MS
  const classes = fresh(scene.classAt)
  const clubs = fresh(scene.clubAt)
  if (!classes && !clubs) {
    return { state: scene.classReached || scene.clubReached ? 'stale' : 'down', total: null, shots: [] }
  }
  const total = classes && clubs ? scene.students : null
  const pupils = scene.figures.filter(f => isStudent(f) && f.place !== 'dorm')
  const interactive: Shot[] = []
  const games: Shot[] = []
  const talks: Shot[] = []
  const other: Shot[] = []

  if (classes) {
    // Break ties by room, never by attendance or snapshot array order.
    for (const c of [...scene.classrooms].sort((a, b) => classKey(a).localeCompare(classKey(b), 'en'))) {
      const room = classKey(c)
      const count = pupils.filter(f => f.room === room).length
      if (!count) continue
      const active = c.kind === 'lesson' && (c.step.name === 'qa' || c.step.name === 'call_on')
      const action = active ? (c.step.name === 'qa' ? '答疑' : '点名环节')
        : c.kind === 'study' && c.step.name !== 'doors' && c.step.name !== 'dismissal' ? '自习' : stepText(c.step, c.kind)
      const target = active ? interactive : other
      target.push({
        view: { kind: 'building', division: c.division, room },
        teacher: c.kind === 'lesson' && scene.figures.some(f => f.kind === 'teacher' && f.room === room),
        title: divisionNames[c.division] + (active && c.step.name === 'qa' ? '正在' : ' · ') + action,
        caption: `${count} 名学生在教室`,
        count,
      })
    }
  }

  if (clubs) {
    for (const table of [...scene.tables].sort((a, b) => a.table - b.table)) {
      if (!table.playing || !scene.clubOpen) continue
      const count = pupils.filter(f => {
        if (f.tableId !== table.tableId || f.role !== 'seated' || f.seat === null) return false
        const seat = table.seats[f.seat]
        return seat?.kind === 'student' && seat.online
      }).length
      if (count) games.push({
        view: { kind: 'table', tableId: table.tableId },
        title: `斗地主社 · ${table.table} 号桌`,
        caption: `${count} 名学生正在对局`,
        count,
      })
    }
    const hall = pupils.filter(f => f.place === 'club').length
    if (hall && !games.length) other.push({ view: { kind: 'hall', page: 1 }, title: '社团活动中心', caption: `${hall} 名学生在这里`, count: hall })
  }

  if (fresh(scene.plazaAt)) {
    const plaza = pupils.filter(f => f.place === 'plaza')
    const sizes = new Map<string, number>()
    for (const f of plaza) if (f.talk) sizes.set(f.talk, (sizes.get(f.talk) ?? 0) + 1)
    const groups = [...sizes.values()].filter(size => size >= 2)
    const count = groups.reduce((sum, n) => sum + n, 0)
    if (count) talks.push({ view: { kind: 'plaza' }, title: `广场上有 ${groups.length} 组对话`, caption: `${count} 名学生在聊天`, count })
    else if (plaza.length) other.push({ view: { kind: 'plaza' }, title: '课后广场', caption: `${plaza.length} 名学生在广场`, count: plaza.length })
  }

  if (clubs) {
    for (const place of ['poetry', 'library', 'art', 'playground'] as const) {
      const count = pupils.filter(f => f.place === place).length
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
    ...(total === 0 && scene.clubOpen === false && scene.squareOpen === false ? { closed: true } : {}),
    shots: [...interactive, ...games, ...talks, ...other],
  }
}
