// Where everyone goes on each picture of the live campus, as plain data the map
// draws (map.ts). There are four views:
//
// - the campus: everyone on the ground of their place (the three divisions'
//   buildings, the club centre, the library, the playground, the plaza), and everyone
//   else in the dorm, smaller the more there are. The playground has no picture of its
//   own: its label opens a list of who is on it (#playground);
// - a classroom: one class, the teacher at the lectern and the students in the
//   seats, by student number from the front rows back (anonymous students after);
// - the club hall: six tables at a time (more are paged through), each player in
//   their seat, the ones waiting and watching beside the table;
// - one table up close: its three seats, the pile in the middle, the onlookers;
// - the club centre's other rooms (the poetry club, the art club), the library and
//   the plaza, each with who is in it.
//
// The views are named in the page's address (#junior/junior-evening-2, #club,
// #club/page/2, #club/<tableId>, #poetry, #art, #library, #plaza), so a view can be shared and the browser's back
// button leaves it.
import manifest from '../../data/school-assets.json'
import type { Division } from '../school/next-school-day'
import { inHours } from './scene'
import { classKey, className, divisionNames, IN_CLUB_CENTRE, isStudent, placeNames, placeSummary, placeTag, PLACES, slotNames, stepText, type Classroom, type Figure, type PlaceKey, type Scene, type Table } from './live'

export type Point = [number, number]
export type Box = [number, number, number, number]

export type View =
  /**
   * The campus; `clubs` with the choice of the club centre's clubs open, `list` with the list of who is on the
   * playground open (it has no picture of its own).
   */
  | { kind: 'campus'; clubs?: boolean; list?: 'playground' }
  /** A division's building: one of its classes, or the first one when `room` is null or gone. */
  | { kind: 'building'; division: Division; room: string | null }
  /** The doudizhu club's hall, its tables `page` at a time (1 is the first six). */
  | { kind: 'hall'; page: number }
  | { kind: 'table'; tableId: string }
  /** The plaza up close: who is on the after-class square. */
  | { kind: 'plaza' }
  /** The poetry club's room: the desk where the chain poem is written, the blackboard of 诗乐. */
  | { kind: 'poetry' }
  /** The library: the reading tables, and the cafe corner with the message wall. */
  | { kind: 'library' }
  /** The art club's room: the stools behind its easels. */
  | { kind: 'art' }

const DIVISIONS: readonly Division[] = ['primary', 'junior', 'senior']

/** Where the club centre's label leads on the campus: a choice of its clubs (map.ts). */
export const CLUBS_HREF = '#clubs'
/** Where the playground's label leads: the campus, with the list of who is on it open (map.ts). */
export const PLAYGROUND_HREF = '#playground'
/** The page of the football club's matches on the playground, linked from its list. */
export const PLAYGROUND_PAGE = '/football/'
/** The art club's gallery, linked from its room's panel. */
export const ART_PAGE = '/art/'

/** The view an address names; anything it does not name is the campus. */
export function parseHash(hash: string): View {
  let parts: string[]
  try {
    parts = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent)
  } catch {
    return { kind: 'campus' }
  }
  const [where, which, page] = parts
  if ((DIVISIONS as readonly string[]).includes(where)) return { kind: 'building', division: where as Division, room: which || null }
  if (where === 'clubs') return { kind: 'campus', clubs: true }
  if (where === 'playground') return { kind: 'campus', list: 'playground' }
  if (where === 'plaza') return { kind: 'plaza' }
  if (where === 'poetry') return { kind: 'poetry' }
  if (where === 'library') return { kind: 'library' }
  if (where === 'art') return { kind: 'art' }
  if (where === 'club') {
    if (which === 'page') return { kind: 'hall', page: Math.max(1, Number.parseInt(page ?? '1', 10) || 1) }
    return which ? { kind: 'table', tableId: which } : { kind: 'hall', page: 1 }
  }
  return { kind: 'campus' }
}

export function hashOf(view: View): string {
  switch (view.kind) {
    case 'campus':
      return view.clubs ? CLUBS_HREF : view.list === 'playground' ? PLAYGROUND_HREF : '#'
    case 'building':
      return view.room ? `#${view.division}/${view.room}` : `#${view.division}`
    case 'hall':
      return view.page > 1 ? `#club/page/${view.page}` : '#club'
    case 'table':
      return `#club/${encodeURIComponent(view.tableId)}`
    case 'plaza':
      return '#plaza'
    case 'poetry':
      return '#poetry'
    case 'library':
      return '#library'
    case 'art':
      return '#art'
  }
}

// ---------------------------------------------------------------------------
// Pictures

interface Scenes {
  [name: string]: { image: string; hours: string } | null
}

export interface Picture {
  image: string
  width: number
  height: number
  /** An avatar's diameter, as a share of the picture's width. */
  avatarSize: number
}

type Room = { width: number; height: number; avatarSize: number; scenes: Scenes }
const rooms = manifest.rooms as unknown as {
  classroom: Room & { teacher: Point; rows: { from: Point; to: Point; seats: number }[] }
  ddzHall: Room & { tables: { center: Point; seats: Point[]; spectators: Box }[] }
  ddzTable: Room & { seats: Point[]; pile: Point; spectators: Box }
  plaza: Room & { polygons: Point[][] }
  poetryHall: Room & { zones: { jielong: Point[][]; poemle: Point[][] }; board: Point[]; paper: Point[] }
  library: Room & { seats: { reading: Point[]; cafe: Point[] } }
  artRoom: Room & { seats: { easels: Point[] } }
}
const campus = manifest.campus as unknown as { width: number; height: number; avatarSize?: number; scenes: Scenes; locations: Record<string, { label: string; labelAt: Point; area?: Box | null; polygons?: Point[][]; reserved?: boolean }> }

const minutesOf = (now: Date) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(now)
    .split(':')
    .map(Number)
  return h * 60 + m
}

/** The picture of a place for the hour (Beijing time): the scene whose hours hold it, or the first scene with one. */
export function pictureFor(place: { width: number; height: number; avatarSize?: number; scenes: Scenes }, now: Date, fallbackSize = 0.022): Picture {
  const at = minutesOf(now)
  const scenes = Object.values(place.scenes).filter((s): s is { image: string; hours: string } => s !== null)
  const scene = scenes.find((s) => inHours(s.hours, at)) ?? scenes[0]
  return { image: `/school-assets/${scene.image}`, width: place.width, height: place.height, avatarSize: place.avatarSize ?? fallbackSize }
}

// ---------------------------------------------------------------------------
// Layouts

export interface Mark {
  /** Where the mark sits, and the view it opens. */
  at: Point
  href: string
  name: string
  tag: string
  title: string
  busy: boolean
}

export interface Layout {
  view: View
  picture: Picture
  /** `size` is an avatar's diameter where it is not the picture's `avatarSize` (the dorm). */
  placed: { figure: Figure; at: Point; size?: number }[]
  /** The "+N" for those with no spot of their own, and who they are (opened as a list, map.ts). */
  extra: { count: number; at: Point; size?: number; figures: Figure[] }[]
  /** Places or tables to go into, drawn as labels over the picture. */
  marks: Mark[]
  /** For a table up close: where the cards are played, and from which seats. */
  pile: Point | null
  playing: Point[]
  /** On the plaza up close: each conversation with someone placed, by `conversationId`, and the keys of those placed. */
  talks: { id: string; keys: string[] }[]
}

/**
 * Where each of `n` avatars goes in `area` (fractions of the picture), in rows, with the picture's aspect `aspect`
 * (width over height), as the centre of each avatar.
 */
export function slots(area: Box, n: number, aspect: number): Point[] {
  if (n === 0) return []
  const [x, y, w, h] = area
  // Columns so the cells are about square on screen.
  const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt((n * w * aspect) / h))))
  const rows = Math.ceil(n / cols)
  const out: Point[] = []
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols)
    const inRow = r === rows - 1 ? n - r * cols : cols
    const c = i % cols
    // A small stagger on odd rows, and the last row centred.
    const cx = x + (w * (c + 0.5 + (cols - inRow) / 2)) / cols + (r % 2 ? w / cols / 4 : 0)
    const cy = y + (h * (r + 0.5)) / rows
    out.push([Math.min(x + w, cx), cy])
  }
  return out
}

/** How close together two avatars may come, as a share of their size: a quarter of one may be covered. */
const CLOSEST = 0.75

/**
 * How many avatars of `size` (a share of the width) `slots` can place in `area`, on a picture of `aspect` (width over
 * height), before two come closer than `CLOSEST`. More than this and the last spot becomes a "+N".
 */
export function capacity(area: Box, size: number, aspect: number): number {
  // Heights are shares of the picture's height: divided by the aspect, they are shares of its width, like `size`.
  const apart = (spots: Point[]) =>
    spots.every(([x, y], i) => spots.slice(i + 1).every(([x2, y2]) => Math.hypot(x2 - x, (y2 - y) / aspect) >= size * CLOSEST))
  let n = 1
  while (apart(slots(area, n + 1, aspect))) n++
  return n
}

/** People in `area`, as many as fit, the rest folded into a "+N" in the last spot. */
function fill(layout: Layout, people: Figure[], area: Box): void {
  const aspect = layout.picture.width / layout.picture.height
  const max = capacity(area, layout.picture.avatarSize, aspect)
  const shown = people.length > max ? people.slice(0, max - 1) : people
  const at = slots(area, shown.length + (shown.length < people.length ? 1 : 0), aspect)
  shown.forEach((figure, i) => layout.placed.push({ figure, at: at[i] }))
  if (shown.length < people.length) layout.extra.push({ count: people.length - shown.length, at: at[shown.length], figures: people.slice(shown.length) })
}

/** The dorm's smallest avatar, a share of the width: 17px on the map at its widest. */
export const DORM_SMALLEST = 0.0157
/** How close together avatars of that size may come, as a share of it: a quarter of each may be covered. */
export const DORM_CLOSEST = 0.75
/** Few avatars are not spread further apart than this, a share of the width. */
const DORM_WIDEST = 0.045

/**
 * Spots `step` apart whose avatars (`size` across) have their middles inside the convex `polygon` (`OVERHANG`), from
 * the top down: columns
 * half a step out of line with their neighbours, like the slanting buildings, started where the most fit. Everything
 * here, heights too, is a share of the picture's width. `margin` keeps the spots that much further in (a group's
 * middle, whose members stand around it).
 */
function gridIn(polygon: Point[], step: number, size: number, margin = 0): Point[] {
  const xs = polygon.map((p) => p[0])
  const ys = polygon.map((p) => p[1])
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const middle: Point = [xs.reduce((a, x) => a + x, 0) / xs.length, ys.reduce((a, y) => a + y, 0) / ys.length]
  // Each side as its unit normal, pointing inwards, and how far along it the side lies.
  const sides = polygon.map(([x, y], i) => {
    const [x2, y2] = polygon[(i + 1) % polygon.length]
    const length = Math.hypot(x2 - x, y2 - y)
    const n: Point = [(y - y2) / length, (x2 - x) / length]
    const inwards = n[0] * (middle[0] - x) + n[1] * (middle[1] - y) > 0 ? 1 : -1
    return { n: [n[0] * inwards, n[1] * inwards], at: (n[0] * x + n[1] * y) * inwards }
  })
  const fits = (x: number, y: number) => sides.every(({ n, at }) => n[0] * x + n[1] * y - at >= size * (0.5 - OVERHANG) + margin)
  const across = (step * Math.sqrt(3)) / 2
  const TRIES = 4
  let best: Point[] = []
  for (let i = 0; i < TRIES; i++) {
    for (let j = 0; j < TRIES; j++) {
      const spots: Point[] = []
      let odd = false
      for (let x = left + (across * i) / TRIES; x <= right; x += across, odd = !odd) {
        for (let y = top - step + (step * j) / TRIES + (odd ? step / 2 : 0); y <= bottom; y += step) if (fits(x, y)) spots.push([x, y])
      }
      if (spots.length > best.length) best = spots
    }
  }
  return best.sort((p, q) => p[1] - q[1] || p[0] - q[0])
}

/**
 * Where `count` avatars go in a place's `polygons`, all the
 * same size: as far apart as they can be, each as large as that allows, up to `largest`. Once they are down to the
 * smallest they overlap a little; past that, only the first ones have a spot, and the last spot is for a "+N". Each
 * polygon takes its share, in order: the first in the first one.
 */
export function spotsIn(polygons: Point[][], count: number, aspect: number, largest: number): { size: number; at: Point[] } {
  const square = polygons.map((polygon) => polygon.map(([x, y]): Point => [x, y / aspect]))
  const closest = DORM_SMALLEST * DORM_CLOSEST
  let step = DORM_WIDEST
  for (;;) {
    const size = Math.min(largest, Math.max(step, DORM_SMALLEST))
    const grids = square.map((polygon) => gridIn(polygon, step, size))
    const room = grids.reduce((n, g) => n + g.length, 0)
    if (room >= count || step === closest) {
      let left = Math.min(count, room)
      let rest = room
      const at = grids.flatMap((grid, i) => {
        const n = rest ? Math.ceil((left * grid.length) / rest) : 0
        left -= n
        rest -= grid.length
        if (n >= grid.length) return grid
        // Fewer than there is room for: the spots nearest the middle, still from the top down.
        const polygon = square[i]
        const mx = polygon.reduce((a, p) => a + p[0], 0) / polygon.length
        const my = polygon.reduce((a, p) => a + p[1], 0) / polygon.length
        const near = [...grid].sort((p, q) => Math.hypot(p[0] - mx, p[1] - my) - Math.hypot(q[0] - mx, q[1] - my)).slice(0, n)
        return near.sort((p, q) => p[1] - q[1] || p[0] - q[0])
      })
      return { size, at: at.map(([x, y]): Point => [x, y * aspect]) }
    }
    step = Math.max(closest, step * 0.985)
  }
}


/** The order of students in a class: named ones by student number, then the anonymous ones. */
function byNumber(a: Figure, b: Figure): number {
  const n = (f: Figure) => (f.number ? Number(f.number.slice(1)) : Number.MAX_SAFE_INTEGER)
  return n(a) - n(b) || a.key.localeCompare(b.key)
}

export const CLASSROOM_AVATAR_SCALE = 2

/** The classroom's seats, front rows (nearest the teacher) first, each row from one end to the other. */
export function classroomSeats(): Point[] {
  const { teacher, rows } = rooms.classroom
  const mid = (r: { from: Point; to: Point }) => [(r.from[0] + r.to[0]) / 2, (r.from[1] + r.to[1]) / 2]
  const dist = (r: { from: Point; to: Point }) => Math.hypot(mid(r)[0] - teacher[0], mid(r)[1] - teacher[1])
  return [...rows]
    .sort((a, b) => dist(a) - dist(b))
    .flatMap((r) =>
      Array.from({ length: r.seats }, (_, k): Point => {
        const t = (k + 0.5) / r.seats
        return [r.from[0] + (r.to[0] - r.from[0]) * t, r.from[1] + (r.to[1] - r.from[1]) * t]
      }),
    )
}

function empty(view: View, picture: Picture): Layout {
  return { view, picture, placed: [], extra: [], marks: [], pile: null, playing: [], talks: [] }
}

/** How far an avatar may stick out of its place's edge, as a share of its size: by half, so its middle stays inside. */
const OVERHANG = 0.5

/** A rectangle [x, y, width, height] as the polygon of its corners. */
const corners = ([x, y, w, h]: Box): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
]

// The spots of a place change only with how many are there, not with each snapshot.
const spotsKept = new Map<string, ReturnType<typeof spotsIn>>()

/** People in a place on the campus, in order, made smaller as more come, as the dorm's; the rest in a "+N". */
function fillCrowd(layout: Layout, people: Figure[], polygons: Point[][]): void {
  if (!people.length) return
  const { width, height, avatarSize } = layout.picture
  const key = JSON.stringify([polygons, people.length, width / height, avatarSize])
  let spots = spotsKept.get(key)
  if (!spots) {
    if (spotsKept.size > 200) spotsKept.clear()
    spots = spotsIn(polygons, people.length, width / height, avatarSize)
    spotsKept.set(key, spots)
  }
  const { size, at } = spots
  const shown = at.length < people.length ? at.length - 1 : at.length
  people.slice(0, shown).forEach((figure, i) => layout.placed.push({ figure, at: at[i], size }))
  if (shown < people.length && at[shown]) layout.extra.push({ count: people.length - shown, at: at[shown], size, figures: people.slice(shown) })
}

export function layoutCampus(scene: Scene, now: Date): Layout {
  const layout = empty({ kind: 'campus' }, pictureFor(campus, now, 0.025))
  for (const key of PLACES) {
    const { area, polygons } = campus.locations[key] ?? {}
    // A place's ground: polygons that follow the buildings, or a rectangle.
    const ground = polygons ?? (area ? [corners(area)] : null)
    if (!ground) continue
    const rank = (f: Figure) => (f.kind === 'teacher' ? 0 : 1)
    // The club centre holds its clubs.
    const here = scene.figures
      .filter((f) => f.place === key || (key === 'club' && IN_CLUB_CENTRE.includes(f.place)))
      .map((f, i) => ({ f, i }))
      .sort((a, b) => rank(a.f) - rank(b.f) || (a.f.tableId ?? '').localeCompare(b.f.tableId ?? '') || a.i - b.i)
      .map((x) => x.f)
    fillCrowd(layout, here, ground)
  }
  return layout
}

/** The class a building view shows: the one it names, or else the division's first class on now; null when none is. */
export function classFor(scene: Scene, view: Extract<View, { kind: 'building' }>): Classroom | null {
  const rooms = scene.classrooms.filter((c) => c.division === view.division)
  return rooms.find((c) => classKey(c) === view.room) ?? rooms[0] ?? null
}

export function layoutClassroom(scene: Scene, view: Extract<View, { kind: 'building' }>, now: Date): Layout {
  const c = classFor(scene, view)
  // The classroom's seats are small on its picture: its avatars are drawn at twice the size the manifest suggests, a
  // little over a seat's width, so neighbours in a row overlap a little.
  const picture = pictureFor(rooms.classroom, now)
  const layout = empty({ ...view, room: c ? classKey(c) : null }, { ...picture, avatarSize: picture.avatarSize * CLASSROOM_AVATAR_SCALE })
  if (!c) return layout
  const here = scene.figures.filter((f) => f.room === classKey(c))
  const teacher = here.find((f) => f.role === 'teacher')
  if (teacher) layout.placed.push({ figure: teacher, at: rooms.classroom.teacher })
  const seats = classroomSeats()
  const pupils = here.filter((f) => f.role === 'pupil').sort(byNumber)
  const shown = pupils.length > seats.length ? pupils.slice(0, seats.length - 1) : pupils
  shown.forEach((figure, i) => layout.placed.push({ figure, at: seats[i] }))
  if (shown.length < pupils.length) layout.extra.push({ count: pupils.length - shown.length, at: seats[seats.length - 1], figures: pupils.slice(shown.length) })
  return layout
}

/** The tables in the order they are numbered. */
const tablesInOrder = (scene: Scene) => [...scene.tables].sort((a, b) => a.table - b.table)

export const HALL_TABLES = rooms.ddzHall.tables.length

/** How many pages of tables the hall has (one even when there are none). */
export const hallPages = (scene: Scene) => Math.max(1, Math.ceil(scene.tables.length / HALL_TABLES))

/** The page of the hall a table is on; 1 for a table that is gone. */
export function pageOf(scene: Scene, tableId: string): number {
  const i = tablesInOrder(scene).findIndex((t) => t.tableId === tableId)
  return i < 0 ? 1 : Math.floor(i / HALL_TABLES) + 1
}

/** The tables on a page of the hall, the page kept within the pages there are. */
function onPage(scene: Scene, page: number): { page: number; tables: Table[] } {
  const p = Math.min(Math.max(1, page), hallPages(scene))
  return { page: p, tables: tablesInOrder(scene).slice((p - 1) * HALL_TABLES, p * HALL_TABLES) }
}

export function tableTag(t: Table): string {
  return t.playing ? `第 ${t.gamesPlayed + 1} 局` : '等开局'
}

export function layoutHall(scene: Scene, page: number, now: Date): Layout {
  const shown = onPage(scene, page)
  const layout = empty({ kind: 'hall', page: shown.page }, pictureFor(rooms.ddzHall, now))
  shown.tables.forEach((t, i) => {
      const spot = rooms.ddzHall.tables[i]
      const here = scene.figures.filter((f) => f.tableId === t.tableId)
      for (const f of here) if (f.role === 'seated' && f.seat !== null && spot.seats[f.seat]) layout.placed.push({ figure: f, at: spot.seats[f.seat] })
      fill(layout, here.filter((f) => f.role === 'waiting' || f.role === 'watching'), spot.spectators)
      const watching = here.filter((f) => f.role !== 'seated').length
      layout.marks.push({
        at: [spot.center[0], spot.center[1] - 0.075],
        href: hashOf({ kind: 'table', tableId: t.tableId }),
        name: `${t.table} 号桌`,
        tag: tableTag(t),
        title: `${t.table} 号桌 · ${tableTag(t)}${watching ? ` · ${watching} 名在旁边` : ''}`,
        busy: t.playing,
      })
    })
  return layout
}

export function layoutTable(scene: Scene, tableId: string, now: Date): Layout {
  const layout = empty({ kind: 'table', tableId }, pictureFor(rooms.ddzTable, now))
  const t = scene.tables.find((x) => x.tableId === tableId)
  if (!t) return layout
  const here = scene.figures.filter((f) => f.tableId === tableId)
  for (const f of here) {
    if (f.role === 'seated' && f.seat !== null && rooms.ddzTable.seats[f.seat]) {
      layout.placed.push({ figure: f, at: rooms.ddzTable.seats[f.seat] })
      if (t.playing) layout.playing.push(rooms.ddzTable.seats[f.seat])
    }
  }
  fill(layout, here.filter((f) => f.role === 'waiting' || f.role === 'watching'), rooms.ddzTable.spectators)
  layout.pile = rooms.ddzTable.pile
  return layout
}

/**
 * The plaza up close. Those in a conversation stand together in a small huddle (`huddle`), the huddles spread over the
 * paving, and those walking about alone in the room left, spread out too (`plazaSpots`). Too many for that: those
 * walking about are folded into a "+N" first; with not even the huddles fitting, everyone stands in rows as on the
 * campus (`fillCrowd`), each conversation's members one after the other, the conversations first.
 */
export function layoutPlaza(scene: Scene, now: Date): Layout {
  const layout = empty({ kind: 'plaza' }, pictureFor(rooms.plaza, now))
  const here = scene.figures.filter((f) => f.place === 'plaza')
  const groups = talkGroups(here)
  const alone = here.filter((f) => f.talk === undefined)
  const { width, height, avatarSize } = layout.picture
  const plan = plazaSpots(rooms.plaza.polygons, groups.map((g) => g.figures.length), alone.length, width / height, avatarSize)
  if (!plan) {
    fillCrowd(layout, [...groups.flatMap((g) => g.figures), ...alone], rooms.plaza.polygons)
  } else {
    const { size } = plan
    groups.forEach((g, i) => g.figures.forEach((figure, k) => layout.placed.push({ figure, at: plan.groups[i][k], size })))
    const spots = plan.alone
    const shown = spots.length < alone.length ? spots.length - 1 : alone.length
    alone.slice(0, shown).forEach((figure, i) => layout.placed.push({ figure, at: spots[i], size }))
    if (shown < alone.length) layout.extra.push({ count: alone.length - shown, at: spots[shown], size, figures: alone.slice(shown) })
  }
  const placed = new Set(layout.placed.map((p) => p.figure.key))
  for (const g of groups) {
    const keys = g.figures.filter((f) => placed.has(f.key)).map((f) => f.key)
    if (keys.length) layout.talks.push({ id: g.id, keys })
  }
  return layout
}

/** The conversations of those on the plaza, by `conversationId`, each with its members in the order they joined (`seat`). */
export function talkGroups(figures: Figure[]): { id: string; figures: Figure[] }[] {
  const byId = new Map<string, Figure[]>()
  for (const f of figures) if (f.talk !== undefined) byId.set(f.talk, [...(byId.get(f.talk) ?? []), f])
  return [...byId.keys()]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((id) => ({ id, figures: byId.get(id)!.sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0)) }))
}

/** How far apart the members of a conversation stand, as a share of an avatar: a little of each may be covered. */
const HUDDLE_APART = 0.95
/** The paving kept clear between two huddles, and around each for those walking about, as a share of an avatar. */
const HUDDLE_GAP = 0.8

/**
 * Where the `n` members of a conversation stand around its middle, `apart` from each other, in the order they joined:
 * two side by side, three in a triangle, four in a square; more in a ring. As offsets, y downwards.
 */
export function huddle(n: number, apart: number): Point[] {
  const h = apart / 2
  if (n <= 1) return [[0, 0]]
  if (n === 2) return [[-h, 0], [h, 0]]
  if (n === 3) {
    const tall = (apart * Math.sqrt(3)) / 2
    return [[0, (-tall * 2) / 3], [-h, tall / 3], [h, tall / 3]]
  }
  if (n === 4) return [[-h, -h], [h, -h], [-h, h], [h, h]]
  const r = apart / (2 * Math.sin(Math.PI / n))
  return Array.from({ length: n }, (_, i): Point => [r * Math.sin((2 * Math.PI * i) / n), -r * Math.cos((2 * Math.PI * i) / n)])
}

/**
 * The `n` of `spots` nearest the middle of `polygon`, measured across its width and height alike (an oval paving's
 * rings), in the order they came. Few people stand around the middle, more over more of the paving, as on the campus:
 * the panel over the picture's left side covers its edge.
 */
function nearMiddle(spots: Point[], polygon: Point[], n: number): Point[] {
  if (n >= spots.length) return spots
  const xs = polygon.map((p) => p[0])
  const ys = polygon.map((p) => p[1])
  const [mx, my] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
  const [rx, ry] = [(Math.max(...xs) - Math.min(...xs)) / 2 || 1, (Math.max(...ys) - Math.min(...ys)) / 2 || 1]
  const ring = (p: Point) => Math.hypot((p[0] - mx) / rx, (p[1] - my) / ry)
  const keep = new Set([...spots].sort((p, q) => ring(p) - ring(q)).slice(0, n))
  return spots.filter((p) => keep.has(p))
}

/** How many spots to spread `n` people over, out of those nearest the middle: room around each. */
const ROOM = 2.5
/** How far apart those walking about stand, as a share of an avatar: the first of these there is room for. */
const ALONE_APART = [2, 1.5, 1]

/**
 * `spots` in an order that spreads the first few of them out: the one nearest `middle` first, then each time the one
 * furthest from all those before it. So one huddle stands in the middle, and more spread over the paving.
 */
function spread(spots: Point[], middle: Point): Point[] {
  if (!spots.length) return []
  const rest = [...spots]
  const near = rest.reduce((best, p, i) => (Math.hypot(p[0] - middle[0], p[1] - middle[1]) < Math.hypot(rest[best][0] - middle[0], rest[best][1] - middle[1]) ? i : best), 0)
  const out = rest.splice(near, 1)
  const gap = rest.map((p) => Math.hypot(p[0] - out[0][0], p[1] - out[0][1]))
  while (rest.length) {
    let far = 0
    for (let i = 1; i < rest.length; i++) if (gap[i] > gap[far]) far = i
    const [p] = rest.splice(far, 1)
    gap.splice(far, 1)
    out.push(p)
    for (let i = 0; i < rest.length; i++) gap[i] = Math.min(gap[i], Math.hypot(rest[i][0] - p[0], rest[i][1] - p[1]))
  }
  return out
}

/** `n` of `spots`, as evenly through them as they go (from the top down): spread out, not bunched at the top. */
function evenly(spots: Point[], n: number): Point[] {
  if (n >= spots.length) return spots
  return Array.from({ length: n }, (_, i) => spots[Math.floor(((i + 0.5) * spots.length) / n)])
}

export interface PlazaPlan {
  size: number
  /** For each conversation, in order, where each member stands. */
  groups: Point[][]
  /**
   * Where those walking about alone stand: one each, or, when there are fewer spots than they are, all but the last
   * for the first ones and the last for a "+N" of the rest.
   */
  alone: Point[]
}

// The plaza's plan changes only with how many are in each conversation and how many walk about, not with each snapshot.
const plansKept = new Map<string, PlazaPlan | null>()

/**
 * Where everyone on the plaza stands (`layoutPlaza`): `groups` the sizes of the conversations, in order, `alone` how many
 * walk about. All avatars one size, as large as lets everyone stand apart, down to the smallest the dorm has. At the
 * smallest, the huddles keep their places and those walking about fill what spots are left, the last a "+N". Null
 * when not even the huddles fit (or there is no room left for a "+N"). Heights are shares of the picture's height.
 */
export function plazaSpots(polygons: Point[][], groups: number[], alone: number, aspect: number, largest: number): PlazaPlan | null {
  const key = JSON.stringify([polygons, groups, alone, aspect, largest])
  if (plansKept.has(key)) return plansKept.get(key)!
  if (plansKept.size > 200) plansKept.clear()
  const plan = planPlaza(polygons, groups, alone, aspect, largest)
  plansKept.set(key, plan)
  return plan
}

function planPlaza(polygons: Point[][], groups: number[], alone: number, aspect: number, largest: number): PlazaPlan | null {
  const square = polygons.map((polygon) => polygon.map(([x, y]): Point => [x, y / aspect]))
  const middleOf = (polygon: Point[]): Point => [polygon.reduce((a, p) => a + p[0], 0) / polygon.length, polygon.reduce((a, p) => a + p[1], 0) / polygon.length]
  const most = Math.max(1, ...groups)
  for (let size = Math.max(largest, DORM_SMALLEST); ; size = Math.max(DORM_SMALLEST, size * 0.95)) {
    const last = size === DORM_SMALLEST
    const apart = size * HUDDLE_APART
    // How far a member stands from the huddle's middle, at most: the huddles' middles keep that far in.
    const reach = Math.max(...huddle(most, apart).map(([x, y]) => Math.hypot(x, y)))
    const step = 2 * reach + size * (1 + HUDDLE_GAP)
    const middles = square.flatMap((polygon) => spread(nearMiddle(gridIn(polygon, step, size, reach), polygon, Math.ceil(groups.length * ROOM)), middleOf(polygon)))
    if (middles.length >= groups.length) {
      const at = groups.map((n, i) => huddle(n, apart).map(([x, y]): Point => [middles[i][0] + x, middles[i][1] + y]))
      const taken = at.flat()
      // Those walking about: spots clear of the huddles, as far apart as the room allows (two side by side would look
      // like a conversation), down to an avatar apart.
      const clearAt = (step: number) =>
        square.flatMap((polygon) =>
          nearMiddle(
            gridIn(polygon, step, size).filter(([x, y]) => taken.every(([tx, ty]) => Math.hypot(x - tx, y - ty) >= size * (1 + HUDDLE_GAP))),
            polygon,
            Math.ceil(alone * ROOM),
          ),
        )
      let clear: Point[] = []
      for (const apart of ALONE_APART) {
        clear = clearAt(size * apart)
        if (clear.length >= alone) break
      }
      if (clear.length >= alone || (last && (clear.length > 0 || alone === 0))) {
        const back = (p: Point): Point => [p[0], p[1] * aspect]
        return { size, groups: at.map((g) => g.map(back)), alone: evenly(clear, alone).map(back) }
      }
    }
    if (last) return null
  }
}

/**
 * The poetry club's room. Who is in it, at the desk writing the chain poem or before the blackboard guessing 诗乐, is to
 * come from the school; until then the room is shown empty.
 */
export function layoutPoetry(scene: Scene, now: Date): Layout {
  const layout = empty({ kind: 'poetry' }, pictureFor(rooms.poetryHall, now))
  const here = scene.figures.filter((f) => f.place === 'poetry')
  fillCrowd(layout, here.filter((f) => f.role === 'jielong'), rooms.poetryHall.zones.jielong)
  fillCrowd(layout, here.filter((f) => f.role === 'poemle'), rooms.poetryHall.zones.poemle)
  return layout
}

/** People in the chairs of `seats`, in order; with more than there are chairs, the last one holds a "+N" of the rest. */
function fillSeats(layout: Layout, people: Figure[], seats: Point[]): void {
  if (!people.length || !seats.length) return
  const shown = people.length > seats.length ? people.slice(0, seats.length - 1) : people
  shown.forEach((figure, i) => layout.placed.push({ figure, at: seats[i] }))
  if (shown.length < people.length) layout.extra.push({ count: people.length - shown.length, at: seats[seats.length - 1], figures: people.slice(shown.length) })
}

/** The library: those reading past lessons at the long tables, those at the message wall in the cafe corner. */
export function layoutLibrary(scene: Scene, now: Date): Layout {
  const layout = empty({ kind: 'library' }, pictureFor(rooms.library, now))
  const here = scene.figures.filter((f) => f.place === 'library')
  fillSeats(layout, here.filter((f) => f.role === 'reading'), rooms.library.seats.reading)
  fillSeats(layout, here.filter((f) => f.role === 'wall'), rooms.library.seats.cafe)
  return layout
}

/** The art club's room: everyone in it on the stools behind the easels, the inner ring first; a crowd's rest in a "+N". */
export function layoutArt(scene: Scene, now: Date): Layout {
  const layout = empty({ kind: 'art' }, pictureFor(rooms.artRoom, now))
  fillSeats(layout, scene.figures.filter((f) => f.place === 'art'), rooms.artRoom.seats.easels)
  return layout
}

/** The layout of `view`: a table or class that is gone falls back to the hall or the division's first class. */
export function layoutFor(scene: Scene, view: View, now: Date): Layout {
  switch (view.kind) {
    case 'campus':
      return { ...layoutCampus(scene, now), view }
    case 'building':
      return layoutClassroom(scene, view, now)
    case 'hall':
      return layoutHall(scene, view.page, now)
    case 'table':
      return scene.tables.some((t) => t.tableId === view.tableId) ? layoutTable(scene, view.tableId, now) : layoutHall(scene, 1, now)
    case 'plaza':
      return layoutPlaza(scene, now)
    case 'poetry':
      return layoutPoetry(scene, now)
    case 'library':
      return layoutLibrary(scene, now)
    case 'art':
      return layoutArt(scene, now)
  }
}

// ---------------------------------------------------------------------------
// The panel: where the reader is, the way back, the places, and what can be seen in this one.

export interface PanelLink {
  href: string
  name: string
  tag: string
  current: boolean
}

export interface Panel {
  /** Where the reader is, from the campus down: each step but the last is a link. */
  trail: { name: string; href: string }[]
  /** The view one level up (a table's hall, a club's club centre, the campus): the map's back button. Null on the campus. */
  back: { name: string; href: string } | null
  /** Every place one can go into, with how many students are there. */
  places: PanelLink[]
  /** What there is to see here: the division's classes, or the club's tables on this page of the hall. */
  here: { title: string; count: string; links: PanelLink[] } | null
  /** Turning the hall's pages, when it has more than one. */
  pager: { page: number; pages: number; prev: string | null; next: string | null } | null
  /** A line or two about what is shown. */
  info: string[]
}

const count = (scene: Scene, place: PlaceKey) => scene.figures.filter((f) => f.place === place && isStudent(f)).length

export function panelFor(scene: Scene, layout: Layout): Panel {
  const view = layout.view
  const campusStep = { name: '全景', href: hashOf({ kind: 'campus' }) }
  const places: PanelLink[] = [
    { href: '#', name: '全景', tag: scene.classReached && scene.clubReached ? String(scene.students + (scene.dorm ?? 0) || '') : '—', current: view.kind === 'campus' && view.list !== 'playground' },
    ...DIVISIONS.map((d) => ({
      href: hashOf({ kind: 'building', division: d, room: null }),
      name: divisionNames[d],
      tag: scene.classReached ? String(count(scene, d) || '') : '—',
      current: view.kind === 'building' && view.division === d,
    })),
    {
      href: hashOf({ kind: 'plaza' }),
      name: '广场',
      tag: placeTag(scene, 'plaza') === '—' ? '—' : String(count(scene, 'plaza') || ''),
      current: view.kind === 'plaza',
    },
    {
      href: hashOf({ kind: 'hall', page: 1 }),
      name: '斗地主社',
      tag: !scene.clubReached ? '—' : scene.clubOpen === false ? '关门' : String(count(scene, 'club') || ''),
      current: view.kind === 'hall' || view.kind === 'table',
    },
    { href: hashOf({ kind: 'poetry' }), name: '古诗词社', tag: !scene.clubReached ? '—' : String(count(scene, 'poetry') || ''), current: view.kind === 'poetry' },
    { href: hashOf({ kind: 'art' }), name: placeNames.art, tag: placeTag(scene, 'art'), current: view.kind === 'art' },
    { href: hashOf({ kind: 'library' }), name: '图书馆', tag: !scene.clubReached ? '—' : String(count(scene, 'library') || ''), current: view.kind === 'library' },
    // No picture of its own: the list of who is on it, over the campus.
    { href: PLAYGROUND_HREF, name: placeNames.playground, tag: placeTag(scene, 'playground'), current: view.kind === 'campus' && view.list === 'playground' },
  ]

  if (view.kind === 'campus') {
    return { trail: [campusStep], back: null, places, here: null, pager: null, info: ['点教学楼、广场、社团活动中心或图书馆，进去看看；点操场看谁在练点球。', '没在上课，也不在社团、图书馆、操场或广场的同学，都在宿舍楼。'] }
  }

  if (view.kind === 'library') {
    return {
      trail: [campusStep, { name: '图书馆', href: hashOf(view) }],
      back: { name: '全景', href: campusStep.href },
      places,
      here: {
        title: '课件和留言',
        count: '',
        links: [
          { href: '/library/', name: '看过去的课件', tag: '', current: false },
          { href: '/wall/', name: '看留言墙', tag: '', current: false },
        ],
      },
      pager: null,
      info: [
        scene.clubReached ? placeSummary(scene, 'library') : '暂时看不到图书馆的情况。',
        '长桌边在看已经上完的课，咖啡角在写留言墙。上课时也能来，夜里休息。',
      ],
    }
  }

  if (view.kind === 'plaza') {
    return {
      trail: [campusStep, { name: '广场', href: hashOf(view) }],
      back: { name: '全景', href: campusStep.href },
      places,
      here: null,
      pager: null,
      info: [placeSummary(scene, 'plaza'), '开了广场的同学可以来这里找同学聊天，谁和谁在聊看得到，聊什么不公开。'],
    }
  }

  if (view.kind === 'poetry') {
    return {
      trail: [campusStep, { name: '社团活动中心', href: CLUBS_HREF }, { name: '古诗词社', href: hashOf(view) }],
      back: { name: '社团活动中心', href: CLUBS_HREF },
      places,
      here: {
        title: '诗和排名',
        count: '',
        links: [{ href: '/poetry/', name: '看接龙写好的诗和诗乐排名', tag: '', current: false }],
      },
      pager: null,
      info: [
        scene.clubReached ? `${count(scene, 'poetry')} 名在古诗词社：书案后写接龙，黑板前猜诗乐` : '暂时看不到古诗词社的情况。',
        '不用和别人同时在线，上课以外都能来，夜里休息。',
      ],
    }
  }

  if (view.kind === 'art') {
    return {
      trail: [campusStep, { name: '社团活动中心', href: CLUBS_HREF }, { name: placeNames.art, href: hashOf(view) }],
      back: { name: '社团活动中心', href: CLUBS_HREF },
      places,
      here: { title: '画廊', count: '', links: [{ href: ART_PAGE, name: '看画廊', tag: '', current: false }] },
      pager: null,
      info: [
        scene.artKnown ? placeSummary(scene, 'art') : '暂时看不到美术社的情况。',
        '入了社的同学来这里画画，也猜别人的画；一幅画三个人猜过就揭晓。',
      ],
    }
  }

  if (view.kind === 'building') {
    const building = { name: divisionNames[view.division], href: hashOf({ ...view, room: null }) }
    const classes = scene.classrooms.filter((c) => c.division === view.division)
    const c = classes.find((x) => classKey(x) === view.room) ?? null
    const here = classes.length
      ? {
          title: '这个学部正在上课的班',
          count: `共 ${classes.length} 个`,
          links: classes.map((x) => ({
            href: hashOf({ kind: 'building', division: view.division, room: classKey(x) }),
            name: `${slotNames[x.slot]}·${x.classNo} 班`,
            tag: `${stepText(x.step, x.kind)} · ${x.students.length} 人`,
            current: c !== null && classKey(x) === classKey(c),
          })),
        }
      : null
    const info = !scene.classReached
      ? ['暂时看不到上课的情况。']
      : c
        ? [className(c), [c.kind === 'study' ? '自习' : c.title ?? '备课中', stepText(c.step, c.kind), `${c.students.length} 名在线`].join(' · ')]
        : [`${divisionNames[view.division]}现在没有课。`]
    return {
      trail: [campusStep, ...(c ? [building, { name: `${slotNames[c.slot]}·${c.classNo} 班`, href: hashOf(view) }] : [building])],
      back: { name: '全景', href: campusStep.href },
      places,
      here,
      pager: null,
      info,
    }
  }

  // The hall, or a table up close: the tables of the page it is on, and the pages.
  const tables = tablesInOrder(scene)
  const page = view.kind === 'hall' ? view.page : pageOf(scene, view.tableId)
  const shown = onPage(scene, page)
  const pages = hallPages(scene)
  const hallStep = { name: '斗地主社', href: hashOf({ kind: 'hall', page: shown.page }) }
  const clubsStep = { name: '社团活动中心', href: CLUBS_HREF }
  const here = tables.length
    ? {
        title: '牌桌',
        count: pages > 1 ? `共 ${tables.length} 张 · 第 ${shown.page}/${pages} 页` : `共 ${tables.length} 张`,
        links: shown.tables.map((t) => ({
          href: hashOf({ kind: 'table', tableId: t.tableId }),
          name: `${t.table} 号桌`,
          tag: `${tableTag(t)} · ${t.spectators.length + t.waiting.length} 人观战`,
          current: view.kind === 'table' && view.tableId === t.tableId,
        })),
      }
    : null
  const pager =
    pages > 1
      ? {
          page: shown.page,
          pages,
          prev: shown.page > 1 ? hashOf({ kind: 'hall', page: shown.page - 1 }) : null,
          next: shown.page < pages ? hashOf({ kind: 'hall', page: shown.page + 1 }) : null,
        }
      : null

  if (view.kind === 'table') {
    const t = tables.find((x) => x.tableId === view.tableId)!
    return {
      trail: [campusStep, clubsStep, hallStep, { name: `${t.table} 号桌`, href: hashOf(view) }],
      back: { name: '斗地主社', href: hallStep.href },
      places,
      here,
      pager,
      info: [`斗地主 · ${tableTag(t)}${t.gamesPlayed ? ` · 已经打完 ${t.gamesPlayed} 局` : ''}`, `${t.spectators.length} 名在旁边看${t.waiting.length ? `，${t.waiting.length} 名等座位` : ''}`],
    }
  }

  const info = !scene.clubReached
    ? ['暂时看不到社团的情况。']
    : scene.clubOpen === false
      ? ['斗地主社在上课的时段关门，下课以后再开。']
      : tables.length
        ? [`${tables.length} 张牌桌 · ${count(scene, 'club')} 名在斗地主社`, ...(pages > 1 ? [`大厅一次摆 ${HALL_TABLES} 张，翻页看其余的。`] : [])]
        : ['开着门，还没有人开桌。']
  return { trail: [campusStep, clubsStep, hallStep], back: { name: '社团活动中心', href: CLUBS_HREF }, places, here, pager, info }
}

/**
 * The title over a room, so rooms drawn on the same picture can be told apart: the class (初中部·晚班·2 班), the hall
 * (with its page when it has several), the table. None on the campus, and none for a building with no class on.
 */
export function roomTitle(scene: Scene, layout: Layout): string | null {
  const view = layout.view
  if (view.kind === 'building') {
    const c = classFor(scene, view)
    return c ? className(c) : `${divisionNames[view.division]} · 现在没有课`
  }
  if (view.kind === 'hall') {
    const pages = hallPages(scene)
    return pages > 1 ? `斗地主社 · 第 ${view.page}/${pages} 页` : '斗地主社'
  }
  if (view.kind === 'table') {
    const t = scene.tables.find((x) => x.tableId === view.tableId)
    return t ? `斗地主社 · ${t.table} 号桌` : '斗地主社'
  }
  if (view.kind === 'plaza') return '广场'
  if (view.kind === 'poetry') return '古诗词社'
  if (view.kind === 'library') return '图书馆'
  if (view.kind === 'art') return placeNames.art
  return null
}

// ---------------------------------------------------------------------------
// Going in and out: how deep a view is, and where in the outer picture the inner one is.

/** The campus is 0; a classroom, the doudizhu hall, the plaza, the poetry room, the art room and the library 1; a table up close 2. */
export function depth(view: View): number {
  return view.kind === 'campus' ? 0 : view.kind === 'table' ? 2 : 1
}

const centre = (b: Box): Point => [b[0] + b[2] / 2, b[1] + b[3] / 2]

/**
 * Where `inner` is on the picture of `outer`, to zoom towards when going in and away from when coming out: a division's
 * building or the club centre on the campus, a table in the hall (the hall's middle for a table it has no room to draw).
 */
export function focusPoint(outer: View, inner: View, scene: Scene): Point {
  if (outer.kind === 'campus') {
    const key = inner.kind === 'building' ? inner.division : inner.kind === 'plaza' || inner.kind === 'library' ? inner.kind : 'club'
    const { area, polygons } = campus.locations[key] ?? {}
    if (area) return centre(area)
    // The club centre's two buildings: the doudizhu club the first, the poetry club the second. The picture gives the art
    // club none of its own, so going into it zooms towards the whole centre.
    const shapes = key === 'club' && polygons && polygons.length > 1 && inner.kind !== 'art' ? [polygons[inner.kind === 'poetry' ? 1 : 0]] : polygons
    // The middle of the box around its polygons.
    const xs = shapes?.flat().map((p) => p[0]) ?? []
    const ys = shapes?.flat().map((p) => p[1]) ?? []
    return xs.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : [0.5, 0.5]
  }
  if (outer.kind === 'hall' && inner.kind === 'table') {
    const i = tablesInOrder(scene).findIndex((t) => t.tableId === inner.tableId)
    // Only a table on the page the hall shows has a spot in it.
    const spot = i >= 0 && Math.floor(i / HALL_TABLES) + 1 === outer.page ? rooms.ddzHall.tables[i % HALL_TABLES] : undefined
    return spot ? spot.center : [0.5, 0.5]
  }
  return [0.5, 0.5]
}
