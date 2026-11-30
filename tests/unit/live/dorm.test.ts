import { describe, expect, it } from 'vitest'
import { buildScene, parseClassLive, parseClubLive, parseResidents, placeSummary, placeTag } from '../../../src/lib/live/live'
import { CampusReader, RESIDENTS_EVERY_MS, RESIDENTS_RETRY_MS } from '../../../src/lib/live/residents'
import { DORM_CLOSEST, DORM_SMALLEST, spotsIn, layoutFor, type Point } from '../../../src/lib/live/rooms'

const T0 = Date.parse('2026-11-29T04:00:00.000Z')
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString()
const named = (studentId: number) => ({ anonymous: false, studentId, aiName: `机器人${studentId}`, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })

const room = (students: unknown[]) => ({
  division: 'junior',
  slot: 'afternoon',
  classNo: 1,
  teacher: { name: '李老师' },
  kind: 'lesson',
  title: null,
  step: { name: 'opening', segment: null, segments: 4 },
  startsAt: at(0),
  endsAt: at(1800),
  students,
})
const classLive = (students: unknown[], seconds = 0) => ({ generatedAt: at(seconds), classrooms: students.length ? [room(students)] : [] })
const clubLive = (over: Record<string, unknown> = {}, seconds = 0) => ({ generatedAt: at(seconds), open: true, lobby: [], tables: [], ...over })
// As the school sends it: no `anonymous` and no `anonId`.
const residents = (ids: number[], anonymous = 0, seconds = 0) => ({
  generatedAt: at(seconds),
  students: ids.map((studentId) => ({ studentId, aiName: `机器人${studentId}`, aiType: 'claude', avatar: null })),
  anonymous,
})

const scene = (cls: unknown, club: unknown, list: unknown) => buildScene(parseClassLive(cls), parseClubLive(club), parseResidents(list))
const inDorm = (s: ReturnType<typeof scene>) => s.figures.filter((f) => f.place === 'dorm').map((f) => f.number ?? f.name)

describe('who is in the dorm', () => {
  it('reads the list of the enrolled and refuses a malformed one', () => {
    expect(parseResidents(residents([1, 2], 3))).toMatchObject({ anonymous: 3, students: [{ anonymous: false, studentId: 1 }, { studentId: 2 }] })
    expect(parseResidents({ ...residents([1]), anonymous: -1 })).toBeUndefined()
    expect(parseResidents({ ...residents([]), students: [{ aiName: 'x' }] })).toBeUndefined()
    expect(parseResidents({ error: 'not_found' })).toBeUndefined()
  })

  it('is everyone enrolled who is not in class, nor anywhere in the club', () => {
    const table = {
      tableId: 't1',
      table: 1,
      playing: true,
      gamesPlayed: 0,
      seats: [
        { seat: 0, player: { bot: false, person: named(3) }, online: false },
        { seat: 1, player: { bot: true, name: '陪练' }, online: true },
        { seat: 2, player: null, online: false },
      ],
      waiting: [named(4)],
      spectators: [anon('b')],
    }
    const s = scene(classLive([named(1), anon('a')]), clubLive({ lobby: [named(2)], tables: [table] }), residents([1, 2, 3, 4, 5, 6], 3))
    expect(inDorm(s)).toEqual(['#0005', '#0006', '匿名同学'])
    expect(s.dorm).toBe(3)
    // Those in the dorm are not counted as in class or in the club.
    expect(s.students).toBe(6)
    expect(placeTag(s, 'dorm')).toBe('3')
    expect(placeSummary(s, 'dorm')).toBe('3 名在宿舍')
    // Nothing says they are connected, and no one anonymous has a number, type or colours.
    expect(s.figures.filter((f) => f.place === 'dorm').every((f) => f.status === '在宿舍')).toBe(true)
    expect(s.figures.find((f) => f.place === 'dorm' && f.kind === 'anonymous')).toMatchObject({ number: null, aiType: null, avatar: null })
  })

  it('never takes more anonymous students out than there are', () => {
    expect(inDorm(scene(classLive([anon('a'), anon('b')]), clubLive(), residents([1], 1)))).toEqual(['#0001'])
  })

  it('counts a student in class by a name the list does not have as one of its anonymous', () => {
    expect(inDorm(scene(classLive([named(9)]), clubLive(), residents([1], 1)))).toEqual(['#0001'])
  })

  it('keeps a student the same figure on the way from class to the dorm, and every bed in its place', () => {
    const before = scene(classLive([named(1)]), clubLive(), residents([1, 2]))
    const after = scene(classLive([]), clubLive(), residents([1, 2]))
    expect(before.figures.find((f) => f.key === 's:1')?.place).toBe('junior')
    expect(after.figures.find((f) => f.key === 's:1')).toMatchObject({ place: 'dorm', seat: 0 })
    const bed = (s: typeof before) => s.figures.find((f) => f.key === 's:2')?.seat
    expect(bed(before)).toBe(1)
    expect(bed(after)).toBe(1)
  })

  it('cannot be told when any of the three answers is missing; the other places still show', () => {
    const all = [classLive([named(1)]), clubLive({ lobby: [named(2)] }), residents([1, 2, 3])]
    for (const missing of [0, 1, 2]) {
      const [cls, club, list] = all.map((x, i) => (i === missing ? null : x))
      const s = scene(cls, club, list)
      expect(inDorm(s)).toEqual([])
      expect(s.dorm).toBeNull()
      expect(placeTag(s, 'dorm')).toBe('—')
      expect(placeSummary(s, 'dorm')).toBe('暂时看不到')
      expect(s.students).toBe(missing === 2 ? 2 : 1)
    }
  })
})

describe('reading the campus', () => {
  const school = () => {
    const answers: Record<string, unknown> = { '/v1/class/live': classLive([]), '/v1/club/live': clubLive(), '/v1/school/residents': residents([1, 2], 1) }
    const asked: string[] = []
    let now = T0
    const fetch = (async (url: RequestInfo | URL) => {
      const path = new URL(String(url)).pathname
      asked.push(path)
      const answer = answers[path]
      return typeof answer === 'number' ? new Response('{}', { status: answer }) : new Response(JSON.stringify(answer))
    }) as typeof globalThis.fetch
    const reader = new CampusReader({ api: 'https://api.test', timeoutMs: 1000, fetch }, () => now)
    return {
      setClass: (answer: unknown) => (answers['/v1/class/live'] = answer),
      setClub: (answer: unknown) => (answers['/v1/club/live'] = answer),
      setResidents: (answer: unknown) => (answers['/v1/school/residents'] = answer),
      /** How many times the list was read. */
      lists: () => asked.filter((path) => path === '/v1/school/residents').length,
      read: (seconds: number) => {
        now = T0 + seconds * 1000
        return reader.read()
      },
    }
  }

  it('reads the list about once a minute', async () => {
    const s = school()
    for (let t = 0; t < RESIDENTS_EVERY_MS / 1000; t += 5) expect((await s.read(t)).dorm).toBe(3)
    expect(s.lists()).toBe(1)
    await s.read(RESIDENTS_EVERY_MS / 1000)
    expect(s.lists()).toBe(2)
  })

  it('does not know the dorm from a school without the list, and tries again now and then', async () => {
    const s = school()
    s.setResidents(404)
    expect((await s.read(0)).dorm).toBeNull()
    await s.read(5)
    expect(s.lists()).toBe(1)
    s.setResidents(residents([1, 2], 1))
    expect((await s.read(RESIDENTS_RETRY_MS / 1000)).dorm).toBe(3)
  })

  it('forgets the list when a later read of it fails', async () => {
    const s = school()
    await s.read(0)
    s.setResidents(503)
    expect((await s.read(RESIDENTS_EVERY_MS / 1000)).dorm).toBeNull()
  })

  it('does not put a student just made anonymous in the dorm by name, waiting for a list as new as the change', async () => {
    const s = school()
    s.setClass(classLive([named(1)]))
    expect(inDorm(await s.read(0))).toEqual(['#0002', '匿名同学'])
    // Student 1 goes on in class as an anonymous one; the school's list, kept for a few seconds, still has the name.
    s.setClass(classLive([anon('x')], 10))
    s.setResidents(residents([1, 2], 1, 8))
    expect(inDorm(await s.read(10))).toEqual(['#0002'])
    expect(s.lists()).toBe(2)
    expect(inDorm(await s.read(15))).toEqual(['#0002'])
    s.setResidents(residents([2], 2, 20))
    expect(inDorm(await s.read(20))).toEqual(['#0002', '匿名同学'])
    expect(s.lists()).toBe(4)
    // Up to date: no more reading before the minute is up.
    await s.read(25)
    expect(s.lists()).toBe(4)
  })

  it('reads the list again for a newcomer it does not have', async () => {
    const s = school()
    await s.read(0)
    s.setClub(clubLive({ lobby: [named(7)] }, 10))
    s.setResidents(residents([1, 2, 7], 0, 10))
    expect(inDorm(await s.read(10))).toEqual(['#0001', '#0002'])
    expect(s.lists()).toBe(2)
  })

  it('moves those who leave class to the dorm at once', async () => {
    const s = school()
    s.setClass(classLive([named(1)]))
    await s.read(0)
    s.setClass(classLive([], 5))
    expect(inDorm(await s.read(5))).toEqual(['#0001', '#0002', '匿名同学'])
    expect(s.lists()).toBe(1)
  })
})

describe('the spots of a place on the campus', () => {
  const ASPECT = 1.6
  const LARGEST = 0.022
  const left: Point[] = [
    [0.4669, 0.7048],
    [0.491, 0.724],
    [0.491, 0.9154],
    [0.3936, 0.9933],
    [0.3696, 0.974],
    [0.3696, 0.7827],
  ]
  // The mirror image, so its corners go round the other way.
  const right = left.map(([x, y]): Point => [1.0216 - x, y])

  // How far inside `polygon` a point is, as a share of the width; negative outside it.
  const inside = (polygon: Point[], p: Point) => {
    const middle: Point = [polygon.reduce((a, [x]) => a + x, 0) / polygon.length, polygon.reduce((a, [, y]) => a + y, 0) / polygon.length]
    return Math.min(
      ...polygon.map(([x, y], i) => {
        const [x2, y2] = polygon[(i + 1) % polygon.length]
        const [dx, dy] = [x2 - x, (y2 - y) / ASPECT]
        const from = (q: Point) => (dx * ((q[1] - y) / ASPECT) - dy * (q[0] - x)) / Math.hypot(dx, dy)
        return from(p) * Math.sign(from(middle))
      }),
    )
  }
  const nearest = (spots: Point[]) => {
    let min = Infinity
    spots.forEach((p, i) => spots.slice(i + 1).forEach((q) => (min = Math.min(min, Math.hypot(p[0] - q[0], (p[1] - q[1]) / ASPECT)))))
    return min
  }

  it('keep the middle of every avatar inside a building, and are shared between the buildings', () => {
    for (const n of [1, 2, 60, 163, 400]) {
      const spots = spotsIn([left, right], n, ASPECT, LARGEST)
      for (const p of spots.at) expect(Math.max(inside(left, p), inside(right, p))).toBeGreaterThanOrEqual(-1e-9)
      const onLeft = spots.at.filter((p) => inside(left, p) > 0).length
      // Each building takes its share, by how many it holds; the two, slanting opposite ways, do not hold quite the same.
      if (n > 1) expect(Math.min(onLeft, spots.at.length - onLeft)).toBeGreaterThan(0)
    }
  })

  it('are large and apart for a few, smaller for more, then overlap by a quarter at most, then run out', () => {
    const few = spotsIn([left, right], 60, ASPECT, LARGEST)
    expect(few.at).toHaveLength(60)
    expect(few.size).toBe(LARGEST)
    expect(nearest(few.at)).toBeGreaterThanOrEqual(LARGEST - 1e-9)
    const more = spotsIn([left, right], 163, ASPECT, LARGEST)
    expect(more.at).toHaveLength(163)
    expect(more.size).toBe(DORM_SMALLEST)
    const full = spotsIn([left, right], 400, ASPECT, LARGEST)
    expect(full.at.length).toBeLessThan(400)
    expect(full.size).toBe(DORM_SMALLEST)
    expect(nearest(full.at)).toBeGreaterThanOrEqual(DORM_SMALLEST * DORM_CLOSEST - 1e-9)
  })

  it('in the dorm go to those in it, in the order of the list, so no one is always out of sight', () => {
    const ids = Array.from({ length: 160 }, (_, i) => i + 1)
    const dorm = (inClass: number[], list = residents(ids, 3)) => {
      const layout = layoutFor(scene(classLive(inClass.map(named)), clubLive(), list), { kind: 'campus' }, new Date(T0))
      return { spots: new Map(layout.placed.filter((p) => p.figure.place === 'dorm').map((p) => [p.figure.key, p.at])), extra: layout.extra }
    }
    // Everyone is either on the map or in the "+N".
    const all = dorm([])
    expect(all.spots.size + (all.extra[0]?.count ?? 0)).toBe(163)
    const some = dorm([1, 2, 3])
    expect(some.spots.size + (some.extra[0]?.count ?? 0)).toBe(160)
    // The first in the dorm takes the first spot, whoever it is.
    expect(some.spots.get('s:4')).toEqual(all.spots.get('s:1'))
    // A few at the end of a long list, alone in the dorm, are on the map, not in a "+N".
    const few = dorm(Array.from({ length: 395 }, (_, i) => i + 1), residents(Array.from({ length: 400 }, (_, i) => i + 1)))
    expect([...few.spots.keys()]).toEqual(['s:396', 's:397', 's:398', 's:399', 's:400'])
    // More than there is room for: one "+N" for all the rest.
    const full = dorm([], residents(Array.from({ length: 400 }, (_, i) => i + 1)))
    expect(full.extra).toHaveLength(1)
    expect(full.spots.size + full.extra[0].count).toBe(400)
  })

  it('are none when no one is enrolled', () => {
    expect(spotsIn([left, right], 0, ASPECT, LARGEST).at).toEqual([])
  })
})

describe('reading the campus from a school that says who is in the dorm', () => {
  it('stops reading the list of the enrolled', async () => {
    const asked: string[] = []
    const fetch = (async (url: RequestInfo | URL) => {
      const path = new URL(String(url)).pathname
      asked.push(path)
      const answers: Record<string, unknown> = {
        '/v1/class/live': { ...classLive([]), dorm: [named(4), named(5)] },
        '/v1/club/live': clubLive(),
        '/v1/school/residents': residents([4, 5, 6]),
      }
      return new Response(JSON.stringify(answers[path]))
    }) as typeof globalThis.fetch
    const reader = new CampusReader({ api: 'https://api.test', timeoutMs: 1000, fetch }, () => T0)
    expect(inDorm(await reader.read())).toEqual(['#0004', '#0005'])
    expect(inDorm(await reader.read())).toEqual(['#0004', '#0005'])
    // The first read may ask for the list, before the school is known to have a dorm; never after.
    expect(asked.filter((p) => p === '/v1/school/residents').length).toBeLessThanOrEqual(1)
    expect(asked.slice(3).filter((p) => p === '/v1/school/residents')).toEqual([])
  })
})
