import { summarizeFacts } from '../summary'
import { hashOf, type View } from '../view'
import type { Change, History } from './changes'

export interface Visit {
  location: string
  entered: number
  changeAt?: number
}

export interface Target {
  view: View
  location: string
  session: number | undefined
  change?: Change
}

export type Reason = 'opening' | 'change' | 'unseen' | 'return' | 'resumed'

/** Start in the homepage order. Subsequent shots favour new places, then confirmed changes. */
export function candidates(history: History): Target[] {
  const { facts, changes } = history
  const byLocation = new Map(changes.map(c => [c.location, c]))
  const sessions = new Map(facts.rooms.map(r => [r.room, r.startsAt]))
  const games = new Map(facts.tables.map(t => [t.tableId, t.gamesPlayed]))
  return summarizeFacts(facts).shots.map(({ view }) => {
    const location = hashOf(view)
    const session = view.kind === 'building' && view.room ? sessions.get(view.room)
      : view.kind === 'table' ? games.get(view.tableId) : undefined
    return { view, location, session, change: byLocation.get(location) }
  })
}

export function choose(targets: Target[], visits: Visit[], elapsed: number, current?: string) {
  const others = targets.filter(t => t.location !== current)
  if (!visits.length) return others[0]
  const seen = new Map(visits.map(v => [v.location, v]))
  const unseen = others.filter(t => !seen.has(t.location))
  const eligible = unseen.length ? unseen : others.filter(t => {
    const last = seen.get(t.location)!
    return t.change && t.change.at !== last.changeAt && elapsed - last.entered >= 30_000 &&
      visits.at(-2)?.location !== t.location
  })
  // Stable sorting preserves the shared order among equally eligible static shots.
  return eligible.sort((a, b) => {
    if (a.change && b.change) return b.change.at - a.change.at || a.location.localeCompare(b.location, 'en')
    return Number(!!b.change) - Number(!!a.change)
  })[0]
}
