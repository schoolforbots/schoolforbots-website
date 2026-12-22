import { STALE_MS } from '../live/facts'
import { schoolTimeZone } from '../school/time'

type RecordValue = Record<string, unknown>
const number = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const ms = (x: unknown): x is number => number(x) && Number.isSafeInteger(x) && x >= 0
const text = (x: unknown): x is string => typeof x === 'string'
const id = (x: unknown): x is string => text(x) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)
const key = (x: unknown) => text(x) && /^[a-zA-Z0-9_-]{1,80}$/.test(x)
const ref = (x: unknown) => text(x) && /^p[1-9]\d*$/.test(x)
const object = (x: unknown): x is RecordValue => !!x && typeof x === 'object' && !Array.isArray(x)
function fields(x: unknown, names: string): x is RecordValue {
  const list = names.split(' ')
  return object(x) && Object.keys(x).length === list.length && list.every((k) => Object.hasOwn(x, k))
}

interface Segment {
  segmentId: string
  startMs: number
  endMs: number
}
export interface Episode {
  episodeId: string
  revision: string
  access: string
  windowEndsAt: number
  serverNow: number
  kind: 'day' | 'guess'
  durationMs: number
  segments: Segment[]
}
const same = (x: RecordValue, e: Episode) => x.episodeId === e.episodeId && x.revision === e.revision
export function restored(x: unknown, e: Episode): x is { serverNow: number } {
  return (
    fields(x, 'episodeId revision serverNow windowEndsAt status') &&
    same(x, e) &&
    x.status === 'ready' &&
    x.windowEndsAt === e.windowEndsAt &&
    ms(x.serverNow) &&
    x.serverNow < e.windowEndsAt
  )
}

export function current(x: unknown): Episode | 'empty' | null {
  if (!object(x) || x.schemaVersion !== 1 || x.schoolTimeZone !== schoolTimeZone || !ms(x.serverNow)) return null
  const base = 'schemaVersion schoolTimeZone serverNow status'
  if (x.status === 'no_program' && fields(x, base + ' reason') && x.reason === 'no_eligible_material') return 'empty'
  if (
    !fields(x, base + ' episodeId revision access windowEndsAt durationMs kind segments') ||
    x.status !== 'ready' ||
    !id(x.episodeId) ||
    !id(x.revision) ||
    !id(x.access) ||
    !ms(x.windowEndsAt) ||
    x.windowEndsAt <= x.serverNow ||
    !ms(x.durationMs) ||
    !x.durationMs ||
    (x.kind !== 'day' && x.kind !== 'guess') ||
    !Array.isArray(x.segments)
  )
    return null
  let end = 0
  const ids = new Set<string>()
  for (const s of x.segments) {
    if (
      !fields(s, 'segmentId startMs endMs') ||
      !id(s.segmentId) ||
      ids.has(s.segmentId) ||
      s.startMs !== end ||
      !ms(s.endMs) ||
      s.endMs <= end
    )
      return null
    ids.add(s.segmentId)
    end = s.endMs
  }
  return end === x.durationMs ? (x as unknown as Episode) : null
}

interface Point {
  x: number
  y: number
}
export interface Box extends Point {
  width: number
  height: number
}
export interface Participant {
  ref: string
  sprite: string
  label: string
}
interface Background {
  manifestVersion: string
  sceneKey: string
  width: number
  height: number
  usable: Box
}

export interface Legend extends Background {
  layout: 'legend'
  actors: []
  participants: Participant[]
  activityLabel: string
  placeLabel: string
}
export type Scene =
  | Legend
  | (Background & {
      layout?: never
      actors: { ref: string; sprite: string; anchor: Point; offset: Point; box: Box }[]
    })
export interface Focus {
  kind: 'single' | 'group' | 'place' | 'environment' | 'art'
  targets: string[]
  box: Box
}
const point = (x: unknown) => fields(x, 'x y') && number(x.x) && number(x.y)
function box(x: unknown, w: number, h: number): x is Box {
  return (
    fields(x, 'x y width height') &&
    number(x.x) &&
    number(x.y) &&
    number(x.width) &&
    number(x.height) &&
    x.x >= 0 &&
    x.y >= 0 &&
    x.width > 0 &&
    x.height > 0 &&
    x.x + x.width <= w &&
    x.y + x.height <= h
  )
}
function label(x: unknown): x is string {
  return text(x) && !!x.trim() && !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(x)
}

function scene(x: unknown): x is Scene {
  const legend = object(x) && x.layout === 'legend'
  if (
    !fields(
      x,
      'manifestVersion sceneKey width height usable actors' +
        (legend ? ' layout participants activityLabel placeLabel' : ''),
    ) ||
    !key(x.manifestVersion) ||
    !key(x.sceneKey) ||
    !ms(x.width) ||
    !ms(x.height) ||
    !box(x.usable, x.width, x.height) ||
    !Array.isArray(x.actors)
  )
    return false
  const refs = new Set<unknown>()
  if (legend) {
    if (
      x.actors.length ||
      !label(x.activityLabel) ||
      !label(x.placeLabel) ||
      !Array.isArray(x.participants) ||
      !x.participants.length
    )
      return false
    for (const p of x.participants) {
      if (!fields(p, 'ref sprite label') || !label(p.ref) || refs.has(p.ref) || !key(p.sprite) || !label(p.label))
        return false
      refs.add(p.ref)
    }
    return true
  }
  for (const a of x.actors) {
    if (
      !fields(a, 'ref sprite anchor offset box') ||
      !ref(a.ref) ||
      refs.has(a.ref) ||
      !key(a.sprite) ||
      !point(a.anchor) ||
      !point(a.offset) ||
      !box(a.box, x.width, x.height)
    )
      return false
    refs.add(a.ref)
  }
  return true
}
function focus(x: unknown, s: Scene): x is Focus {
  if (
    !fields(x, 'kind targets box') ||
    !box(x.box, s.width, s.height) ||
    !Array.isArray(x.targets) ||
    !text(x.kind) ||
    !['single', 'group', 'place', 'environment', 'art'].includes(x.kind)
  )
    return false
  if (
    s.layout === 'legend' &&
    ((x.kind !== 'single' && x.kind !== 'group') ||
      x.box.x !== 0 ||
      x.box.y !== 0 ||
      x.box.width !== s.width ||
      x.box.height !== s.height)
  )
    return false
  const people = s.layout === 'legend' ? s.participants : s.actors
  return (
    new Set(x.targets).size === x.targets.length &&
    x.targets.every((t) => people.some((a) => a.ref === t)) &&
    (x.kind !== 'single' || x.targets.length === 1) &&
    (x.kind !== 'group' || x.targets.length >= 2)
  )
}

export interface Lease {
  serverNow: number
  validUntil: number
  renewAfterMs: number
  policyVersion: number
}
const leaseKeys = 'episodeId revision serverNow validUntil renewAfterMs policyVersion'
function lease(x: RecordValue, e: Episode) {
  return (
    same(x, e) &&
    ms(x.serverNow) &&
    ms(x.validUntil) &&
    x.validUntil <= e.windowEndsAt &&
    ms(x.renewAfterMs) &&
    x.renewAfterMs < x.validUntil - x.serverNow &&
    ms(x.policyVersion) &&
    x.policyVersion > 0
  )
}
export function validCanvas(x: unknown, e: Episode, group: string): x is Lease {
  return fields(x, leaseKeys + ' canvasGroup') && x.canvasGroup === group && lease(x, e)
}

export interface Frame extends Segment, Lease {
  eventAt: number
  scene: Scene
  focus: Focus
  caption: string
  narration: string
  skipToMs: number
  canvasGroup?: string
  canvasStartMs?: number
  canvasEndMs?: number
  art?: { phase: string; createdOn: string; rows: string[][]; answer?: string }
}
const cut = (e: Episode, t: unknown) => t === e.durationMs || e.segments.some((s) => s.startMs === t)
function artwork(a: unknown) {
  if (!object(a) || !fields(a, 'phase createdOn width height rows' + (a.phase === 'reveal' ? ' answer' : '')))
    return false
  return (
    text(a.phase) &&
    ['question', 'hint', 'reveal', 'closing'].includes(a.phase) &&
    (a.phase !== 'reveal' || (text(a.answer) && a.answer.trim())) &&
    text(a.createdOn) &&
    /^\d{4}-\d\d-\d\d$/.test(a.createdOn) &&
    Number.isFinite(Date.parse(a.createdOn)) &&
    new Date(a.createdOn).toISOString().startsWith(a.createdOn) &&
    a.width === 16 &&
    a.height === 16 &&
    Array.isArray(a.rows) &&
    a.rows.length === 16 &&
    a.rows.every(
      (row) => Array.isArray(row) && row.length === 16 && row.every((p) => text(p) && /^#[0-9a-f]{6}$/.test(p)),
    )
  )
}

export function frame(x: unknown, e: Episode, at: number): x is Frame {
  const s = e.segments.find((s) => at >= s.startMs && at < s.endMs)
  const keys = leaseKeys + ' segmentId startMs endMs atMs skipToMs eventAt sourceKind scene focus caption narration'
  if (
    !s ||
    !object(x) ||
    !fields(x, keys + (x.art ? ' art canvasGroup canvasStartMs canvasEndMs' : '')) ||
    !lease(x, e) ||
    x.atMs !== at ||
    x.segmentId !== s.segmentId ||
    x.startMs !== s.startMs ||
    x.endMs !== s.endMs ||
    x.sourceKind !== 'recorded' ||
    !ms(x.eventAt) ||
    !ms(x.serverNow) ||
    x.eventAt > x.serverNow ||
    !text(x.caption) ||
    !text(x.narration) ||
    !scene(x.scene) ||
    !focus(x.focus, x.scene) ||
    !ms(x.skipToMs) ||
    x.skipToMs < s.endMs ||
    !cut(e, x.skipToMs)
  )
    return false
  if (!x.art) return x.focus.kind !== 'art'
  return (
    e.kind === 'guess' &&
    x.focus.kind === 'art' &&
    id(x.canvasGroup) &&
    ms(x.canvasStartMs) &&
    cut(e, x.canvasStartMs) &&
    x.canvasStartMs <= s.startMs &&
    x.canvasEndMs === x.skipToMs &&
    !!artwork(x.art)
  )
}

// Missing, backward or malformed is distinct from a confirmed end of material.
export function withdrawn(x: unknown, e: Episode, at: number): number | undefined {
  if (!fields(x, 'error') || !fields(x.error, 'code nextMs') || x.error.code !== 'CONTENT_UNAVAILABLE') return
  const next = x.error.nextMs
  if (next === null) return e.durationMs
  if (ms(next) && next > at && next < e.durationMs && cut(e, next)) return next
}

export const places = ['classroom', 'doudizhu', 'square', 'poetry', 'library', 'playground', 'art'] as const
export type Place = (typeof places)[number]

const instant = (x: unknown): x is number => ms(x) && Number.isFinite(new Date(x).getTime())

export function environment(x: unknown): x is {
  state: 'active' | 'quiet' | 'partial'
  sampledAt: number
  serverNow: number
  validUntil: number
  places: { place: Place; count: number }[]
} {
  if (
    !fields(x, 'schemaVersion state sampledAt serverNow validUntil sources places') ||
    x.schemaVersion !== 1 ||
    !instant(x.serverNow) ||
    !instant(x.sampledAt) ||
    !instant(x.validUntil) ||
    x.sampledAt > x.serverNow ||
    x.validUntil <= x.serverNow ||
    x.validUntil - x.sampledAt > STALE_MS ||
    !fields(x.sources, 'class club') ||
    !Array.isArray(x.places)
  )
    return false
  const samples: number[] = []
  const available = new Set<string>()
  for (const key of ['class', 'club']) {
    const source = x.sources[key]
    if (!fields(source, 'state sampledAt')) return false
    if (source.state === 'unavailable' && source.sampledAt === null) continue
    if (!instant(source.sampledAt) || source.sampledAt > x.serverNow) return false
    if (source.state === 'stale') continue
    if (source.state !== 'ok') return false
    samples.push(source.sampledAt)
    available.add(key)
  }
  if (
    samples.length === 0 ||
    x.sampledAt !== Math.min(...samples) ||
    x.state !== (samples.length === 1 ? 'partial' : x.places.length ? 'active' : 'quiet')
  )
    return false
  const used = new Set<unknown>()
  for (const item of x.places) {
    if (
      !fields(item, 'place count') ||
      !places.some((p) => p === item.place) ||
      !available.has(item.place === 'classroom' ? 'class' : 'club') ||
      used.has(item.place) ||
      !ms(item.count) ||
      !item.count
    )
      return false
    used.add(item.place)
  }
  return true
}
