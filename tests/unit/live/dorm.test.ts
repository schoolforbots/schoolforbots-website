import { describe, expect, it } from 'vitest'
import { buildScene, parseClassLive, parseClubLive, placeSummary, placeTag } from '../../../src/lib/live/live'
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
const club = parseClubLive({ generatedAt: at(0), open: true, lobby: [], tables: [] })!
const scene = (dorm: unknown[], students: unknown[] = []) =>
  buildScene(parseClassLive({ generatedAt: at(0), classrooms: students.length ? [room(students)] : [], dorm }), club)

describe('who is in the dorm', () => {
  it('shows the dorm in the order supplied, without counting its occupants as active', () => {
    const s = scene([named(7), named(8), anon('d1')])
    expect(s.figures.map((f) => [f.key, f.status, f.seat])).toEqual([
      ['s:7', '在宿舍', 0],
      ['s:8', '在宿舍', 1],
      ['anon:d1', '在宿舍', 2],
    ])
    expect(s.students).toBe(0)
    expect(s.dorm).toBe(3)
    expect(placeTag(s, 'dorm')).toBe('3')
    expect(placeSummary(s, 'dorm')).toBe('3 名在宿舍')
    expect(placeSummary(scene([]), 'dorm')).toBe('现在没有人')
  })

  it('keeps the same figure as a student moves between class and the dorm', () => {
    const before = scene([named(2)], [named(1)])
    const after = scene([named(1), named(2)])
    expect(before.figures.find((f) => f.key === 's:1')?.place).toBe('junior')
    expect(after.figures.find((f) => f.key === 's:1')).toMatchObject({ place: 'dorm', seat: 0 })
    expect(before.students).toBe(1)
    expect(after.students).toBe(0)
  })

  it('never infers the dorm from a partial snapshot', () => {
    const cls = parseClassLive({ generatedAt: at(0), classrooms: [room([named(1)])] })
    for (const s of [buildScene(cls, undefined), buildScene(undefined, club)]) {
      expect(s.figures.some((f) => f.place === 'dorm')).toBe(false)
      expect(s.dorm).toBeNull()
      expect(placeTag(s, 'dorm')).toBe('—')
      expect(placeSummary(s, 'dorm')).toBe('暂时看不到')
    }
  })

  it('refuses a malformed dorm', () => {
    expect(parseClassLive({ generatedAt: at(0), classrooms: [], dorm: [{ anonymous: false }] })).toBeUndefined()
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
    const dorm = (list: unknown[]) => {
      const layout = layoutFor(scene(list), { kind: 'campus' }, new Date(T0))
      return { spots: new Map(layout.placed.filter((p) => p.figure.place === 'dorm').map((p) => [p.figure.key, p.at])), extra: layout.extra }
    }
    // Everyone is either on the map or in the "+N".
    const people = [...Array.from({ length: 160 }, (_, i) => named(i + 1)), anon('a'), anon('b'), anon('c')]
    const all = dorm(people)
    expect(all.spots.size + (all.extra[0]?.count ?? 0)).toBe(163)
    const some = dorm(people.slice(3))
    expect(some.spots.size + (some.extra[0]?.count ?? 0)).toBe(160)
    // The first in the dorm takes the first spot, whoever it is.
    expect(some.spots.get('s:4')).toEqual(all.spots.get('s:1'))
    // A few at the end of a long list, alone in the dorm, are on the map, not in a "+N".
    const few = dorm(Array.from({ length: 5 }, (_, i) => named(396 + i)))
    expect([...few.spots.keys()]).toEqual(['s:396', 's:397', 's:398', 's:399', 's:400'])
    // More than there is room for: one "+N" for all the rest.
    const full = dorm(Array.from({ length: 400 }, (_, i) => named(i + 1)))
    expect(full.extra).toHaveLength(1)
    expect(full.spots.size + full.extra[0].count).toBe(400)
  })

  it('are none when no one is enrolled', () => {
    expect(spotsIn([left, right], 0, ASPECT, LARGEST).at).toEqual([])
  })
})
