// The public observer answers, format 2. An unknown, missing or extra field refuses the whole answer.
type RecordValue = Record<string, unknown>
const ms = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0
const instant = (x: unknown): x is number => ms(x) && Number.isFinite(new Date(x).getTime())
const text = (x: unknown): x is string => typeof x === 'string'
const id = (x: unknown): x is string => text(x) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)
const label = (x: unknown): x is string =>
  text(x) && !!x.trim() && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(x)
const day = (x: unknown): x is string =>
  text(x) &&
  /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) &&
  new Date(x).toISOString().startsWith(x)

function fields(x: unknown, names: string): x is RecordValue {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false
  const list = names.split(' ')
  return Object.keys(x).length === list.length && list.every((k) => Object.hasOwn(x, k))
}

/* --- The campus now. --- */

/** A sample is good for this long at most. */
export const SAMPLE_MS = 5000

export const places = ['classroom', 'doudizhu', 'square', 'poetry', 'library', 'playground', 'art'] as const
export type Place = (typeof places)[number]
const divisions = ['primary', 'junior', 'senior'] as const
const reasons = ['in_session', 'after_hours', 'no_school'] as const

export type Activity = { count: number } & (
  | { place: 'classroom'; division: (typeof divisions)[number]; kind: 'lesson' | 'study' }
  | { place: 'square'; division: null; kind: 'conversation' }
)
export interface Sample {
  serverNow: number
  sampledAt: number
  validUntil: number
  sources: { class: boolean; club: boolean }
  places: { place: Place; count: number }[]
  calendar: { phase: 'day' | 'night'; reason: (typeof reasons)[number]; nextSchoolDay: string | null }
  activities: Activity[]
}

function activity(x: unknown): x is Activity {
  if (!fields(x, 'place division kind count') || !ms(x.count)) return false
  if (x.place === 'square') return x.division === null && x.kind === 'conversation' && x.count >= 2
  return (
    x.place === 'classroom' &&
    divisions.some((d) => d === x.division) &&
    (x.kind === 'lesson' || x.kind === 'study') &&
    x.count >= 1
  )
}
export const activityKey = (a: Activity) => [a.place, a.division, a.kind].join(':')

/** 'down' says that neither source could be read: nothing is known, which is not the same as a quiet campus. */
export function environment(x: unknown): Sample | 'down' | null {
  if (
    !fields(x, 'schemaVersion serverNow sampledAt validUntil state sources places calendar activities') ||
    x.schemaVersion !== 2 ||
    !instant(x.serverNow) ||
    !fields(x.sources, 'class club') ||
    !Array.isArray(x.places) ||
    !Array.isArray(x.activities) ||
    !fields(x.calendar, 'phase reason nextSchoolDay')
  )
    return null
  const { phase, reason, nextSchoolDay } = x.calendar
  if (
    (phase !== 'day' && phase !== 'night') ||
    !reasons.some((r) => r === reason) ||
    (nextSchoolDay !== null && !day(nextSchoolDay))
  )
    return null

  const samples: number[] = []
  const ok = { class: false, club: false }
  for (const key of ['class', 'club'] as const) {
    const source = x.sources[key]
    if (!fields(source, 'state sampledAt')) return null
    if (source.state === 'unavailable' && source.sampledAt === null) continue
    if (!instant(source.sampledAt) || source.sampledAt > x.serverNow) return null
    if (source.state === 'stale') continue
    if (source.state !== 'ok') return null
    samples.push(source.sampledAt)
    ok[key] = true
  }
  if (!samples.length) {
    const known = x.places.length || x.activities.length
    return !known && (x.state === 'down' || x.state === 'stale') ? 'down' : null
  }
  if (
    x.sampledAt !== Math.min(...samples) ||
    !instant(x.validUntil) ||
    x.validUntil <= x.serverNow ||
    x.validUntil - (x.sampledAt as number) > SAMPLE_MS ||
    x.state !== (samples.length === 1 ? 'partial' : x.places.length ? 'active' : 'quiet')
  )
    return null

  const from = (place: unknown) => ok[place === 'classroom' ? 'class' : 'club']
  const used = new Set<unknown>()
  for (const item of x.places) {
    if (
      !fields(item, 'place count') ||
      !places.some((p) => p === item.place) ||
      !from(item.place) ||
      used.has(item.place) ||
      !ms(item.count) ||
      !item.count
    )
      return null
    used.add(item.place)
  }
  const keys = new Set<string>()
  if (x.activities.length > 4) return null
  for (const item of x.activities) {
    if (!activity(item) || !from(item.place) || keys.has(activityKey(item))) return null
    keys.add(activityKey(item))
  }
  return { ...(x as unknown as Sample), sources: ok }
}

/* --- The guessing program. --- */

interface Span {
  startMs: number
  endMs: number
}
export type Phase = 'look' | 'question' | 'reveal'
const phases: Phase[] = ['look', 'question', 'reveal']
export interface Segment extends Span {
  phase: Phase
}
export interface Group extends Span {
  groupId: string
  segments: Segment[]
}
export interface Episode {
  episodeId: string
  revision: string
  access: string
  serverNow: number
  windowEndsAt: number
  durationMs: number
  groups: Group[]
}

/** The drawings in order. There may be a gap where one has been withdrawn. */
function groups(x: unknown, duration: number): x is Group[] {
  if (!Array.isArray(x)) return false
  const ids = new Set<string>()
  let end = 0
  for (const g of x) {
    if (!fields(g, 'groupId startMs endMs segments') || !id(g.groupId) || ids.has(g.groupId)) return false
    if (!ms(g.startMs) || g.startMs < end || !ms(g.endMs) || g.endMs > duration) return false
    if (!Array.isArray(g.segments) || g.segments.length !== phases.length) return false
    let at = g.startMs
    for (const [i, s] of g.segments.entries()) {
      if (!fields(s, 'phase startMs endMs') || s.phase !== phases[i] || s.startMs !== at) return false
      if (!ms(s.endMs) || s.endMs <= at) return false
      at = s.endMs
    }
    if (at !== g.endMs) return false
    ids.add(g.groupId)
    end = g.endMs
  }
  return true
}

function ready(x: RecordValue) {
  return (
    x.schemaVersion === 2 &&
    x.status === 'ready' &&
    instant(x.serverNow) &&
    id(x.episodeId) &&
    id(x.revision) &&
    instant(x.windowEndsAt) &&
    x.windowEndsAt > x.serverNow &&
    ms(x.durationMs) &&
    x.durationMs > 0 &&
    groups(x.groups, x.durationMs)
  )
}
const readyKeys = 'schemaVersion status serverNow episodeId revision windowEndsAt durationMs groups'

/** The first answer. Only 'empty' says that there is nothing to guess. */
export function current(x: unknown): Episode | 'empty' | null {
  if (fields(x, 'schemaVersion status reason serverNow')) {
    const empty = x.schemaVersion === 2 && x.status === 'no_program' && x.reason === 'no_eligible_material'
    return empty && instant(x.serverNow) ? 'empty' : null
  }
  if (!fields(x, readyKeys + ' access') || !ready(x) || !id(x.access)) return null
  const e = x as unknown as Episode
  return e.groups.length ? e : null
}

const same = (x: RecordValue, e: Episode) => x.episodeId === e.episodeId && x.revision === e.revision
const alike = (a: Group, b: Group) => a.segments.every((s, i) => s.startMs === b.segments[i].startMs && s.endMs === b.segments[i].endMs)

/** The same program again after a break, with the drawings that are still allowed. */
export function restored(x: unknown, e: Episode): Pick<Episode, 'serverNow' | 'groups'> | null {
  if (!fields(x, readyKeys) || !ready(x) || !same(x, e)) return null
  if (x.windowEndsAt !== e.windowEndsAt || x.durationMs !== e.durationMs) return null
  const { serverNow, groups } = x as unknown as Episode
  const known = groups.every((g) => e.groups.some((k) => k.groupId === g.groupId && alike(k, g)))
  return known ? { serverNow, groups } : null
}

/** A permission lasts this long at most. */
export const LEASE_MS = 2000

export interface Frame extends Segment {
  serverNow: number
  validUntil: number
  renewAfterMs: number
  groupId: string
  createdOn: string
  eventAt: number
  rows: string[][]
  caption: string
  answer?: string
}
const pixels = (x: unknown) =>
  Array.isArray(x) &&
  x.length === 16 &&
  x.every((row) => Array.isArray(row) && row.length === 16 && row.every((p) => text(p) && /^#[0-9a-f]{6}$/.test(p)))

export function frame(x: unknown, e: Episode, group: Group, segment: Segment): x is Frame {
  const keys =
    'schemaVersion episodeId revision serverNow validUntil renewAfterMs groupId phase startMs endMs atMs createdOn eventAt rows caption'
  return (
    fields(x, keys + (segment.phase === 'reveal' ? ' answer' : '')) &&
    x.schemaVersion === 2 &&
    same(x, e) &&
    instant(x.serverNow) &&
    instant(x.validUntil) &&
    x.validUntil > x.serverNow &&
    x.validUntil - x.serverNow <= LEASE_MS &&
    x.validUntil <= e.windowEndsAt &&
    ms(x.renewAfterMs) &&
    x.renewAfterMs < x.validUntil - x.serverNow &&
    x.groupId === group.groupId &&
    x.phase === segment.phase &&
    x.startMs === segment.startMs &&
    x.endMs === segment.endMs &&
    x.atMs === segment.startMs &&
    day(x.createdOn) &&
    instant(x.eventAt) &&
    x.eventAt <= x.serverNow &&
    pixels(x.rows) &&
    label(x.caption) &&
    (segment.phase !== 'reveal' || label(x.answer))
  )
}

/** A refused drawing, with the start of the next allowed one, or null when none is left. */
export function refusal(x: unknown, e: Episode, group: Group): { nextMs: number | null } | null {
  if (!fields(x, 'error') || !fields(x.error, 'code startMs endMs nextMs')) return null
  const { code, startMs, endMs, nextMs } = x.error
  if (code !== 'CONTENT_UNAVAILABLE' || startMs !== group.startMs || endMs !== group.endMs) return null
  if (nextMs === null) return { nextMs }
  return e.groups.some((g) => g.startMs === nextMs && nextMs >= group.endMs) ? { nextMs: nextMs as number } : null
}
