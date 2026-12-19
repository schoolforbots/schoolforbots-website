import type { ClassFacts, Facts, TableFacts } from '../facts'
import { hashOf } from '../view'
import { observe, type Evidence } from './evidence'

export const CHANGE_MS = 15_000
const GROWTH_COOLDOWN = 30_000

type Event =
  | { kind: 'growth'; from: number; to: number }
  | { kind: 'game'; gamesPlayed: number }
  | { kind: 'lesson'; startsAt: number; step: 'qa' | 'call_on' | 'dismissal' }

export type Change = Event & { location: string; at: number }
export interface History extends Evidence {
  continuous: { class: boolean; club: boolean }
  changes: Change[]
  pending?: { from: number; at: number }
  lastGrowth?: number
}

export const roomKey = (room: ClassFacts) => hashOf({ kind: 'building', division: room.division, room: room.room })
export const tableKey = (table: TableFacts) => hashOf({ kind: 'table', tableId: table.tableId })

/** Only consecutive, independent samples of the same source can establish a change. */
export function advance(previous: History | undefined, input: Facts, now: number, resume = false): History {
  const { evidence, classroom, club } = observe(previous, input, now, resume)
  const { facts } = evidence
  const changes: Change[] = []
  const existing = new Map(previous?.changes.filter(c => now < c.at + CHANGE_MS).map(c => [c.location, c]))
  if (classroom && facts.classAt !== null) {
    const before = new Map(classroom.rooms.map(r => [r.room, r]))
    for (const room of facts.rooms) {
      const last = before.get(room.room)
      const step = room.step.name
      if (!room.count || !last?.count || last.startsAt !== room.startsAt || last.kind !== 'lesson' ||
          room.kind !== 'lesson' || (step !== 'qa' && step !== 'call_on' && step !== 'dismissal')) continue
      const location = roomKey(room)
      const current = existing.get(location)
      if (current?.kind === 'lesson' && current.step === step && current.startsAt === room.startsAt) changes.push(current)
      else if (last.step.name !== step && facts.classAt !== classroom.classAt) {
        changes.push({ kind: 'lesson', step, location, startsAt: room.startsAt, at: now })
      }
    }
  }
  if (club?.clubOpen && facts.clubOpen) {
    const before = new Map(club.tables.map(t => [t.tableId, t]))
    for (const table of facts.tables) {
      const last = before.get(table.tableId)
      if (!last || !table.playing || !table.online || last.gamesPlayed !== table.gamesPlayed) continue
      const location = tableKey(table)
      const current = existing.get(location)
      if (current?.kind === 'game' && current.gamesPlayed === table.gamesPlayed) changes.push(current)
      else if (!last.playing && facts.clubAt !== club.clubAt) {
        changes.push({ kind: 'game', location, gamesPlayed: table.gamesPlayed, at: now })
      }
    }
  }

  const history: History = { ...evidence, changes, continuous: { class: !!classroom, club: !!club } }
  if (previous?.lastGrowth !== undefined && previous.day === evidence.day && now - previous.lastGrowth < GROWTH_COOLDOWN) {
    history.lastGrowth = previous.lastGrowth
  }
  if (!club?.squareOpen || !facts.squareOpen || !club.plaza || !facts.plaza || facts.clubAt === null) return history
  const location = hashOf({ kind: 'plaza' })
  const current = existing.get(location)
  const to = facts.plaza.present
  if (current?.kind === 'growth' && current.to === to) changes.push(current)
  if (history.lastGrowth !== undefined) return history

  const pending = previous?.pending
  if (facts.clubAt === club.clubAt) {
    if (pending && now - pending.at <= CHANGE_MS && to >= pending.from + 3) history.pending = pending
  } else if (pending && now - pending.at <= CHANGE_MS && to >= pending.from + 3) {
    changes.push({ kind: 'growth', location, at: now, from: pending.from, to })
    history.lastGrowth = now
  } else if (to >= club.plaza.present + 3) {
    history.pending = { from: club.plaza.present, at: now }
  }
  return history
}
