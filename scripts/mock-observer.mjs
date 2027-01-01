// The observer's three public answers, format 2, from made-up records. What the campus is like and which drawings are
// withdrawn is set here or by the test that holds the object, never from a viewer's address.
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'

const HOUR = 3_600_000
const LEASE_MS = 2000
const SAMPLE_MS = 5000
/** With only one source left a sample is good for this long. */
const PARTIAL_MS = 1000
const WINDOW_MS = 180_000
const RENEW_WINDOW_MS = 90_000
const DRAWING_MS = 13_000
const parts = [
  ['look', 0, 3000, '看看这幅画'],
  ['question', 3000, 9000, '猜猜画的是什么？'],
  ['reveal', 9000, DRAWING_MS, '答案揭晓'],
]

const disc = (r) =>
  Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => Number((x - 7.5) ** 2 + (y - 7.5) ** 2 < r)))
const candle = Array.from({ length: 16 }, (_, y) =>
  Array.from({ length: 16 }, (_, x) => {
    if (y >= 2 && y < 6 && Math.abs(x - 7.5) < (y === 2 ? 1 : 2)) return 1
    return y >= 6 && y < 14 && Math.abs(x - 7.5) < 3 ? 2 : 0
  }),
)
const boat = Array.from({ length: 16 }, (_, y) =>
  Array.from({ length: 16 }, (_, x) => {
    if (y >= 2 && y < 10 && x >= 8 && x < 8 + (y - 1) / 1.5) return 1
    return y >= 11 && y < 14 && x >= y - 9 && x < 24 - y ? 2 : 0
  }),
)
const paint = (cells, colors) => cells.map((row) => row.map((c) => colors[c]))
/** Every drawing differs in picture, day and answer, and none was made on the day it is watched. */
export const drawings = [
  { answer: '蜡烛', createdOn: '2027-01-10', revealed: '2027-01-11T20:00:00+08:00', rows: paint(candle, ['#fff8dc', '#ffba31', '#b84d2a']) },
  { answer: '太阳', createdOn: '2027-01-08', revealed: '2027-01-09T20:00:00+08:00', rows: paint(disc(34), ['#bfe3f7', '#ff9f2e']) },
  { answer: '小船', createdOn: '2027-01-05', revealed: '2027-01-06T20:00:00+08:00', rows: paint(boat, ['#e8f4fa', '#f4f4f4', '#8a4b23']) },
]

const lesson = { place: 'classroom', division: 'primary', kind: 'lesson', count: 8 }
const talk = { place: 'square', division: null, kind: 'conversation', count: 3 }
const crowd = [
  { place: 'classroom', count: 8 },
  { place: 'square', count: 4 },
]
const day = { clock: '2027-01-14T10:00:00+08:00', calendar: { reason: 'in_session', nextSchoolDay: '2027-01-14' } }
/** What each scenario changes in a quiet midnight with two drawings. */
export const scenarios = {
  guess: {},
  one: { drawings: 1 },
  three: { drawings: 3 },
  empty: { drawings: 0 },
  presence: { places: [{ place: 'library', count: 1 }] },
  partial: { missing: 'club' },
  down: { missing: 'both' },
  holiday: { calendar: { reason: 'no_school', nextSchoolDay: null } },
  night: { places: crowd, activities: [lesson, talk] },
  day: { ...day, places: crowd, activities: [lesson, talk] },
  lesson: { ...day, places: crowd.slice(0, 1), activities: [lesson] },
  single: { ...day, places: crowd.slice(0, 1), activities: [lesson], missing: 'club' },
  crowded: {
    ...day,
    places: [{ place: 'classroom', count: 36 }, ...crowd.slice(1)],
    activities: [
      lesson,
      { place: 'classroom', division: 'junior', kind: 'lesson', count: 24 },
      { place: 'classroom', division: 'senior', kind: 'study', count: 4 },
      talk,
    ],
  },
  sitting: { ...day, places: [{ place: 'classroom', count: 2 }, { place: 'library', count: 1 }] },
  pending: { program: 'PROGRAM_PENDING' },
  old: { old: true },
}

export function createObserver(name = 'guess', now = Date.now) {
  if (!Object.hasOwn(scenarios, name)) throw Error(`no observer scenario ${name}`)
  const began = now()
  const state = {
    clock: '2027-01-15T00:00:05+08:00',
    calendar: { reason: 'after_hours', nextSchoolDay: '2027-01-15' },
    drawings: 2,
    places: [],
    activities: [],
    missing: null,
    program: null,
    old: false,
    /** The newest sample is this old when it is asked for. */
    age: 400,
    /** How long an answer takes there and back, and up to how much longer, now and then. */
    delay: 0,
    jitter: 0,
    /** No sample outlasts the next multiple of this, counted from the start. 0 for never. */
    cut: 0,
    ...structuredClone(scenarios[name]),
  }
  let episode
  const revoked = new Set()
  /** When each drawing stops being public by itself, by its place in `drawings`. */
  const deadlines = new Map()
  let trips = 0
  const time = () => Date.parse(state.clock) + now() - began
  const usable = (index) => !revoked.has(index) && !(deadlines.get(index) <= time())

  const span = (i) => ({ startMs: i * DRAWING_MS, endMs: (i + 1) * DRAWING_MS })
  function publish(serverNow) {
    const chosen = drawings.slice(0, state.drawings).filter((_, i) => usable(i)).slice(0, 2)
    episode = {
      episodeId: randomUUID(),
      revision: randomUUID(),
      access: randomUUID(),
      windowEndsAt: serverNow + WINDOW_MS,
      durationMs: chosen.length * DRAWING_MS,
      drawings: chosen.map((d, i) => ({ ...d, index: drawings.indexOf(d), groupId: randomUUID(), ...span(i) })),
    }
  }
  const allowed = () => episode.drawings.filter((d) => usable(d.index))
  const describe = () =>
    allowed().map(({ groupId, startMs, endMs }) => ({
      groupId,
      startMs,
      endMs,
      segments: parts.map(([phase, from, to]) => ({ phase, startMs: startMs + from, endMs: startMs + to })),
    }))
  const error = (status, code, extra) => [status, { error: { code, ...extra } }]

  function environment(serverNow) {
    const sampledAt = serverNow - state.age
    const source = (key) =>
      state.missing === 'both' || state.missing === key
        ? { state: 'unavailable', sampledAt: null }
        : { state: 'ok', sampledAt }
    const sources = { class: source('class'), club: source('club') }
    const known = (x) => sources[x.place === 'classroom' ? 'class' : 'club'].state === 'ok'
    const places = state.places.filter(known)
    const hour = new Date(serverNow + 8 * HOUR).getUTCHours()
    const down = state.missing === 'both'
    const cut = state.cut ? serverNow + state.cut - ((now() - began) % state.cut) : Infinity
    return [
      200,
      {
        schemaVersion: 2,
        serverNow,
        sampledAt: down ? null : sampledAt,
        validUntil: down ? serverNow : Math.min(sampledAt + SAMPLE_MS, cut, state.missing ? serverNow + PARTIAL_MS : Infinity),
        state: down ? 'down' : state.missing ? 'partial' : places.length ? 'active' : 'quiet',
        sources,
        places,
        calendar: { phase: hour >= 18 || hour < 6 ? 'night' : 'day', ...state.calendar },
        activities: state.activities.filter(known),
      },
    ]
  }

  /** The status and the body for one GET, as the school answers it. */
  function answer(route, query, access) {
    if (state.old || !['environment', 'current', 'frame'].includes(route)) return [404, {}]
    const serverNow = time()
    const keys = [...query.keys()].sort().join()
    if (route === 'environment') return keys || access ? error(400, 'INVALID_POSITION') : environment(serverNow)
    if (query.get('format') !== '2') return error(406, 'UNSUPPORTED_FORMAT')
    if (route === 'current' && keys === 'format' && !access) {
      if (state.program) return error(503, state.program)
      const current = episode && allowed().length && episode.windowEndsAt - serverNow >= RENEW_WINDOW_MS
      if (!current) publish(serverNow)
      if (!allowed().length) {
        return [200, { schemaVersion: 2, status: 'no_program', reason: 'no_eligible_material', serverNow }]
      }
    } else if (keys !== (route === 'current' ? 'episodeId,format,revision' : 'atMs,episodeId,format,revision')) {
      return error(400, 'INVALID_POSITION')
    } else {
      const mine = episode && access === episode.access && query.get('episodeId') === episode.episodeId
      if (!mine || serverNow >= episode.windowEndsAt) return error(410, 'EPISODE_EXPIRED')
      if (query.get('revision') !== episode.revision) return error(409, 'REVISION_CHANGED')
    }
    const { episodeId, revision, windowEndsAt, durationMs } = episode
    const identity = { schemaVersion: 2, episodeId, revision, serverNow }
    if (route === 'current') {
      const first = keys === 'format' ? { access: episode.access } : {}
      return [200, { ...identity, status: 'ready', ...first, windowEndsAt, durationMs, groups: describe() }]
    }
    const atMs = Number(query.get('atMs'))
    const drawing = episode.drawings.find((d) => atMs >= d.startMs && atMs < d.endMs)
    if (!/^\d+$/.test(query.get('atMs')) || !drawing) return error(400, 'INVALID_POSITION')
    if (!usable(drawing.index)) {
      const next = allowed().find((d) => d.startMs >= drawing.endMs)
      const { startMs, endMs } = drawing
      return error(410, 'CONTENT_UNAVAILABLE', { startMs, endMs, nextMs: next?.startMs ?? null })
    }
    const [phase, from, to, caption] = parts.find(([, , to]) => atMs - drawing.startMs < to)
    const validUntil = Math.min(serverNow + LEASE_MS, windowEndsAt, deadlines.get(drawing.index) ?? Infinity)
    return [
      200,
      {
        ...identity,
        validUntil,
        renewAfterMs: validUntil - serverNow === LEASE_MS ? 1000 : Math.floor((validUntil - serverNow) / 2),
        groupId: drawing.groupId,
        phase,
        startMs: drawing.startMs + from,
        endMs: drawing.startMs + to,
        atMs,
        createdOn: drawing.createdOn,
        eventAt: Date.parse(drawing.revealed),
        rows: drawing.rows,
        caption,
        ...(phase === 'reveal' ? { answer: drawing.answer } : {}),
      },
    ]
  }

  return {
    state,
    answer,
    /** One way of the next answer's trip, in ms. The jitter differs each time, but not from run to run. */
    trip: () => (state.delay + state.jitter * ((++trips * 0.618) % 1)) / 2,
    /** Withdraws a drawing, by its place in `drawings`. This shows how a page reacts, not that a school withdraws. */
    revoke: (index) => revoked.add(index),
    /** Lets one drawing run out by itself: until then its permissions are cut short, from then on it is refused. */
    lapse: (index, ms) => deadlines.set(index, time() + ms),
    /** Ends the program that is running; the next visitor gets a new one. */
    expire: () => episode && (episode.windowEndsAt = time()),
  }
}

/** Answers a request to /v1/observer/… on a node server, with the school's headers. */
export async function serveObserver(observer, req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost')
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*')
  res.setHeader('Access-Control-Expose-Headers', 'Retry-After')
  res.setHeader('Vary', 'Origin')
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET')
    res.setHeader('Access-Control-Allow-Headers', 'X-Observer-Access')
    res.setHeader('Access-Control-Max-Age', '600')
    return res.writeHead(204).end()
  }
  const trip = observer.trip()
  if (trip) await setTimeout(trip)
  const [status, body] =
    req.method === 'GET'
      ? observer.answer(pathname.split('/').at(-1), searchParams, req.headers['x-observer-access'])
      : [404, {}]
  if (trip) await setTimeout(trip)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}
