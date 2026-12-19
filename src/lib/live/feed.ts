import {
  buildScene, classKey, isObject, isStudent, isTime, parseClassLive, parseClubLive, personKey, read,
  type LiveSources, type Scene, type Square,
} from './live'
import { poll } from './poll'
import { sampleTime, STALE_MS } from './facts'

// null is explicitly missing. undefined is an invalid response, never an empty location.
function sampledAt(source: unknown): string | null | undefined {
  if (!isObject(source)) return undefined
  if (source.state === 'unavailable' && source.sampledAt === null) return null
  if (!isTime(source.sampledAt)) return undefined
  if (source.state === 'stale') return null
  if (source.state === 'ok') return source.sampledAt
}

function unique(keys: (string | number)[]) {
  return new Set(keys).size === keys.length
}

// A conversation may name an existing figure only once. Never show a second identity in a caption.
function consistentGroups(square: Square) {
  const groups = square.conversations
  if (!groups || !unique(groups.map(g => g.conversationId))) return false
  const present = new Map(square.students.map(p => [personKey(p), p]))
  const seen = new Set<string>()
  for (const { members } of groups) {
    for (const member of members) {
      const key = personKey(member)
      const p = present.get(key)
      if (seen.has(key) || !p || p.aiName !== member.aiName || p.aiType !== member.aiType ||
          p.avatar?.background !== member.avatar?.background || p.avatar?.border !== member.avatar?.border) return false
      seen.add(key)
    }
  }
  return true
}

/** Decode the only wire format consumed by the homepage, map and location switch. */
export function parseSnapshot(body: unknown): Scene | undefined {
  if (!isObject(body) || body.schemaVersion !== 1 || !isTime(body.generatedAt) || !isObject(body.sources)) return undefined
  const classAt = sampledAt(body.sources.class)
  const clubAt = sampledAt(body.sources.club)
  if (classAt === undefined || clubAt === undefined || (!classAt && !clubAt)) return undefined
  if ((classAt === null) !== (body.classrooms === null) || (clubAt === null) !== (body.club === null)) return undefined
  const complete = classAt !== null && clubAt !== null
  if (complete ? !Array.isArray(body.dorm) : body.dorm !== null || body.activeCount !== null) return undefined

  const cls = classAt ? parseClassLive({
    generatedAt: classAt, classrooms: body.classrooms, dorm: complete ? body.dorm : undefined,
  }) : undefined
  const club = clubAt && isObject(body.club) ? parseClubLive({ ...body.club, generatedAt: clubAt }) : undefined
  if (classAt && (!cls || !unique(cls.classrooms.map(classKey)))) return undefined
  if (clubAt && (!club?.poetry || !club.library || !club.art || !club.playground || !club.square ||
      !consistentGroups(club.square) || !unique(club.tables.map(t => t.tableId)) || !unique(club.tables.map(t => t.table)))) return undefined
  const scene = buildScene(cls, club)
  if (!unique(scene.figures.map(f => f.key)) || (complete && scene.students !== body.activeCount)) return undefined
  return { ...scene, generatedAt: body.generatedAt }
}

// Drop the expired half, including its zoom targets and the dorm. Never move its students elsewhere.
function visible(scene: Scene, classes: boolean, clubs: boolean): Scene {
  if (classes === scene.classReached && clubs === scene.clubReached) return scene
  const figures = scene.figures.filter(f => f.place !== 'dorm' && (f.room !== null ? classes : clubs))
  return {
    ...scene, figures, students: figures.filter(isStudent).length, dorm: null,
    classReached: classes, classAt: classes ? scene.classAt : null, classrooms: classes ? scene.classrooms : [],
    clubReached: clubs, clubAt: clubs ? scene.clubAt : null, tables: clubs ? scene.tables : [],
    clubOpen: clubs ? scene.clubOpen : null, plazaKnown: clubs, plazaAt: clubs ? scene.plazaAt : null,
    squareOpen: clubs ? scene.squareOpen : null, playgroundKnown: clubs, artKnown: clubs,
  }
}

/** One reader per page. A cached round cannot extend a sample's lifetime or replay a transition. */
export function watchCampus(src: LiveSources, everyMs: number, render: (scene: Scene) => void) {
  let current: Scene | undefined
  let generated = -Infinity
  let classTime = -Infinity
  let clubTime = -Infinity
  let expiry: number | undefined
  let stopped = false

  function show(scene: Scene) {
    window.clearTimeout(expiry)
    const now = Date.now()
    const fresh = (at: string | null, previous: number) => {
      const time = sampleTime(at, now)
      return time !== null && time >= previous
    }
    const next = visible(scene, fresh(scene.classAt, classTime), fresh(scene.clubAt, clubTime))
    if (next.classAt) classTime = Date.parse(next.classAt)
    if (next.clubAt) clubTime = Date.parse(next.clubAt)
    const deadlines = [next.classAt, next.clubAt].flatMap(at => at ? [Date.parse(at) + STALE_MS + 1] : [])
    if (deadlines.length) expiry = window.setTimeout(revalidate, Math.min(...deadlines) - now)
    if (next === current) return
    current = next
    render(next)
  }

  function revalidate() {
    if (current) show(current)
  }

  const stop = poll(everyMs, async () => {
    revalidate()
    const scene = await read(src, '/v1/live', parseSnapshot)
    if (stopped) return
    if (!scene) return show(buildScene(undefined, undefined))
    const at = Date.parse(scene.generatedAt!)
    // A skewed response must not set a watermark that blocks later healthy rounds.
    if (at > Date.now() + STALE_MS) return show({ ...buildScene(undefined, undefined), generatedAt: scene.generatedAt })
    if (at < generated || scene.generatedAt === current?.generatedAt) return
    generated = at
    show(scene)
  })
  return () => {
    stopped = true
    stop()
    window.clearTimeout(expiry)
  }
}
