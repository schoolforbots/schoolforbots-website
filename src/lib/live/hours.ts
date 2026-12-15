// When a place closed now opens again, for the live campus's lines ("广场关门了，07:00 开"). The timeline reads the
// school's calendar (timeline.ts) and leaves here the closures it gave: the doudizhu club's and the square's. A place
// closed with none of them on now (a maintenance, an older school without the square's) has no time to say.
import { schoolParts } from '../school/time'

/** How far the school's clock may run ahead of the browser's before a closure it says is on now looks still to come. */
export const CLOCK_SKEW_MS = 60_000

export type Closures = [number, number][]

let known: { club: Closures | null; square: Closures | null } = { club: null, square: null }

/** The closures the timeline last read; null for one the school did not give. */
export function setClosures(club: Closures | null, square: Closures | null): void {
  known = { club, square }
}

/**
 * When the closure on at `now` ends, closures that touch read as one; null when none is on. One starting within a
 * minute of now counts as on (the school's clock a little ahead).
 */
export function closedUntil(closures: Closures | null, now: number): number | null {
  if (!closures) return null
  const sorted = [...closures].sort((a, b) => a[0] - b[0])
  let until: number | null = null
  for (const [from, to] of sorted) {
    if (until === null ? from - now <= CLOCK_SKEW_MS && now < to : from <= until) until = Math.max(until ?? to, to)
  }
  return until
}

/** When the doudizhu club or the square opens again, closed now: 07:00; null when there is no time to say. */
export function reopensAt(place: 'club' | 'square', now: number = Date.now()): string | null {
  const t = closedUntil(known[place], now)
  return t === null ? null : schoolParts(new Date(t)).clock
}
