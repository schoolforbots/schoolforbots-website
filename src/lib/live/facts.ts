import { classKey, isStudent, type Scene } from './live'

export const STALE_MS = 30_000

export function fresh(time: number | null, now: number, previous = -Infinity): time is number {
  return time !== null && time >= previous && Math.abs(now - time) <= STALE_MS
}

function sampleTime(at: string | null, now: number) {
  const time = at ? Date.parse(at) : null
  return fresh(time, now) ? time : null
}

export type Facts = ReturnType<typeof collectFacts>
export type ClassFacts = Facts['rooms'][number]
export type TableFacts = Facts['tables'][number]

/** Keep the public location keys and counts only. Never retain the scene or the membership of a group. */
export function collectFacts(scene: Scene, now: number) {
  const classAt = sampleTime(scene.classAt, now)
  const clubAt = sampleTime(scene.clubAt, now)
  const complete = classAt !== null && clubAt !== null
  const rooms = (classAt === null ? [] : scene.classrooms).map(c => ({
    room: classKey(c), division: c.division, startsAt: Date.parse(c.startsAt), kind: c.kind,
    step: { name: c.step.name, segment: c.step.segment, segments: c.step.segments },
    count: 0,
  })).sort((a, b) => a.room.localeCompare(b.room, 'en'))
  const classes = new Map(rooms.map(room => [room.room, room]))
  const byTable = new Map((clubAt === null ? [] : scene.tables).map(t => [t.tableId, {
    seats: t.seats,
    counts: {
      tableId: t.tableId, table: t.table, playing: t.playing, gamesPlayed: t.gamesPlayed,
      online: 0, away: 0, bots: 0, watching: 0, waiting: 0,
    },
  }]))
  const plaza = clubAt !== null && scene.plazaKnown ? { present: 0, chatting: 0, groups: 0 } : null
  const sizes = new Map<string, number>()
  const places = clubAt === null ? null : { hall: 0, poetry: 0, reading: 0, wall: 0, art: 0, playground: 0 }

  for (const f of scene.figures) {
    if (f.room !== null) {
      const room = classes.get(f.room)
      if (room && isStudent(f)) room.count++
      continue
    }
    if (!places || f.place === 'dorm') continue
    const table = f.tableId === null ? undefined : byTable.get(f.tableId)
    if (table && f.kind === 'sparring') table.counts.bots++
    if (!isStudent(f)) continue
    if (f.place === 'club') {
      places.hall++
      if (!table) continue
      if (f.role === 'watching' || f.role === 'waiting') table.counts[f.role]++
      if (f.role === 'seated' && f.seat !== null) {
        const seat = table.seats[f.seat]
        if (seat?.kind === 'student') table.counts[seat.online ? 'online' : 'away']++
      }
    } else if (f.place === 'plaza' && plaza) {
      plaza.present++
      if (f.talk) sizes.set(f.talk, (sizes.get(f.talk) ?? 0) + 1)
    } else if (f.role === 'reading' || f.role === 'wall') places[f.role]++
    else if (f.place === 'art' || f.place === 'playground' || f.place === 'poetry') places[f.place]++
  }
  for (const size of sizes.values()) {
    if (plaza && size >= 2) {
      plaza.groups++
      plaza.chatting += size
    }
  }
  return {
    generatedAt: scene.generatedAt ? Date.parse(scene.generatedAt) : null,
    classAt, clubAt, rooms, plaza, places,
    tables: Array.from(byTable.values(), t => t.counts).sort((a, b) => a.table - b.table),
    clubOpen: clubAt === null ? null : scene.clubOpen,
    squareOpen: plaza ? scene.squareOpen : null,
    total: complete ? scene.students : null,
  }
}
