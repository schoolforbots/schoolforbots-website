import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import manifest from '../../../src/data/school-assets.json'
import { buildScene, parseClassLive, parseClubLive, squareStatus, STROLL_STATUS, type Figure } from '../../../src/lib/live/live'
import { huddle, layoutFor, plazaSpots, talkGroups, type Point } from '../../../src/lib/live/rooms'
import { EVERY_MS, STAY_MS, TalkBubbles } from '../../../src/lib/live/talk'

const at = '2026-12-09T09:00:05.000Z'
const NOON = new Date('2026-12-09T04:00:00.000Z')
const named = (studentId: number, aiName = `机器人${studentId}`) => ({ anonymous: false, studentId, aiName, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })
const talk = (conversationId: string, members: unknown[]) => ({ conversationId, members })
const classLive = { generatedAt: at, classrooms: [], square: { open: true, students: [] } }
const clubLive = (students: unknown[], conversations?: unknown, over: Record<string, unknown> = {}) => ({
  generatedAt: at,
  open: true,
  lobby: [],
  tables: [],
  square: { open: true, students, ...(conversations === undefined ? {} : { conversations }) },
  ...over,
})
const scene = (students: unknown[], conversations?: unknown, over: Record<string, unknown> = {}) =>
  buildScene(parseClassLive(classLive), parseClubLive(clubLive(students, conversations, over)))
const onPlaza = (s: ReturnType<typeof scene>) => s.figures.filter((f) => f.place === 'plaza')
const statusOf = (s: ReturnType<typeof scene>, key: string) => s.figures.find((f) => f.key === key)?.status

describe('who talks with whom on the square', () => {
  it('reads the conversations', () => {
    const square = parseClubLive(clubLive([named(1), named(2), anon('a1')], [talk('c1', [named(2), anon('a1')])]))?.square
    expect(square?.conversations).toEqual([{ conversationId: 'c1', members: [named(2), anon('a1')] }])
  })

  it('keeps the square, everyone walking about, from a school without them or with ones it cannot read', () => {
    const people = [named(1), named(2)]
    for (const bad of [undefined, null, 'c1', [{ conversationId: 3, members: people }], [{ conversationId: 'c1', members: 'x' }], [{ conversationId: 'c1', members: [{ anonymous: false }] }], [{ conversationId: '', members: people }], [talk('c1', people), 7]]) {
      const club = parseClubLive(clubLive(people, bad))
      expect(club?.square?.students).toEqual(people)
      expect(club?.square?.conversations).toBeUndefined()
      const s = scene(people, bad)
      expect(onPlaza(s).map((f) => [f.key, f.status, f.talk])).toEqual([
        ['s:1', STROLL_STATUS, undefined],
        ['s:2', STROLL_STATUS, undefined],
      ])
    }
  })

  it('says whom each is talking with: names and numbers, 匿名同学 for the anonymous, the one clicked on left out', () => {
    const s = scene([named(1, '小鱼'), named(37, '小虾'), anon('a1'), named(41, '小蟹')], [talk('c1', [named(37, '小虾'), anon('a1'), named(1, '小鱼')])])
    expect(statusOf(s, 's:37')).toBe('在跟 匿名同学、小鱼 #0001 说话')
    expect(statusOf(s, 's:1')).toBe('在跟 小虾 #0037、匿名同学 说话')
    expect(statusOf(s, 'anon:a1')).toBe('在跟 小虾 #0037、小鱼 #0001 说话')
    expect(statusOf(s, 's:41')).toBe('在广场闲逛')
    expect(onPlaza(s).map((f) => f.talk)).toEqual(['c1', 'c1', 'c1', undefined])
  })

  it('names one other, or three at most', () => {
    expect(squareStatus(named(1), [named(1), named(2, '阿二')])).toBe('在跟 阿二 #0002 说话')
    expect(squareStatus(named(1), [named(2, 'a'), named(1), named(3, 'b'), named(4, 'c')])).toBe('在跟 a #0002、b #0003、c #0004 说话')
    expect(squareStatus(anon('x'), [anon('x'), anon('y')])).toBe('在跟 匿名同学 说话')
    expect(squareStatus(named(1), undefined)).toBe(STROLL_STATUS)
  })

  it('takes one alone in a conversation as walking about', () => {
    const s = scene([named(1)], [talk('c1', [named(1)])])
    expect(onPlaza(s).map((f) => [f.status, f.talk])).toEqual([[STROLL_STATUS, undefined]])
  })

  it('names a companion drawn elsewhere, as the conversation has them', () => {
    // 5 is in the club's lobby too, so drawn there; on the square their companion still talks with them.
    const s = scene([named(1), named(5, '大厅')], [talk('c1', [named(1), named(5, '大厅')])], { lobby: [named(5, '大厅')] })
    expect(s.figures.filter((f) => f.key === 's:5').map((f) => f.place)).toEqual(['club'])
    expect(statusOf(s, 's:1')).toBe('在跟 大厅 #0005 说话')
  })

  it('leaves the lobby on the plaza of a school without the square walking about, as before', () => {
    const s = buildScene(parseClassLive({ generatedAt: at, classrooms: [] }), parseClubLive({ generatedAt: at, open: true, lobby: [named(5)], tables: [] }))
    expect(onPlaza(s).map((f) => [f.status, f.talk])).toEqual([['在广场闲逛', undefined]])
  })
})

// The plaza up close, in the picture's terms.
const plaza = manifest.rooms.plaza as unknown as { width: number; height: number; avatarSize: number; polygons: Point[][] }
const aspect = plaza.width / plaza.height
const polygon = plaza.polygons[0]
/** Whether `p` is inside the convex polygon of the plaza's paving. */
function inside([x, y]: Point): boolean {
  const sign = (a: Point, b: Point) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])
  const signs = polygon.map((a, i) => sign(a, polygon[(i + 1) % polygon.length]))
  return signs.every((s) => s >= -1e-9) || signs.every((s) => s <= 1e-9)
}
/** How far apart two spots are on screen, as a share of the picture's width. */
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], (a[1] - b[1]) / aspect)

/** Students 1..n on the square, in conversations of `sizes` (from the first), the rest walking about. */
function crowd(n: number, sizes: number[], over: (i: number) => unknown = (i) => named(i)) {
  const people = Array.from({ length: n }, (_, i) => over(i + 1))
  const talks: ReturnType<typeof talk>[] = []
  let i = 0
  sizes.forEach((size, k) => {
    talks.push(talk(`c${String(k).padStart(3, '0')}`, people.slice(i, i + size)))
    i += size
  })
  return scene(people, talks)
}

describe('the plaza up close in conversations', () => {
  it('stands two side by side, three in a triangle, four in a square', () => {
    expect(huddle(2, 1)).toEqual([[-0.5, 0], [0.5, 0]])
    const three = huddle(3, 1)
    for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) expect(Math.hypot(three[a][0] - three[b][0], three[a][1] - three[b][1])).toBeCloseTo(1)
    expect(huddle(4, 1)).toEqual([[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]])
  })

  it('keeps each conversation together, apart from the others and from those walking about, all on the paving', () => {
    const s = crowd(13, [3, 2, 4, 2])
    const layout = layoutFor(s, { kind: 'plaza' }, NOON)
    expect(layout.placed).toHaveLength(13)
    expect(layout.extra).toEqual([])
    const size = layout.placed[0].size!
    const spot = new Map(layout.placed.map((p) => [p.figure.key, p.at]))
    const groups = talkGroups(onPlaza(s))
    expect(groups.map((g) => g.figures.length)).toEqual([3, 2, 4, 2])
    for (const p of layout.placed) expect(inside(p.at)).toBe(true)
    // No two avatars on top of each other.
    const all = layout.placed.map((p) => p.at)
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThan(size * 0.9)))
    for (const g of groups) {
      const mine = g.figures.map((f) => spot.get(f.key)!)
      // Together: each member next to another of theirs.
      for (const a of mine) expect(Math.min(...mine.filter((b) => b !== a).map((b) => apart(a, b)))).toBeLessThan(size * 1.05)
      // Apart from everyone else.
      for (const p of layout.placed.filter((p) => p.figure.talk !== g.id)) for (const a of mine) expect(apart(a, p.at)).toBeGreaterThan(size * 1.5)
    }
    expect(layout.talks).toEqual(groups.map((g) => ({ id: g.id, keys: g.figures.map((f) => f.key) })))
  })

  it('stands the members in the order they joined, the anonymous with the named', () => {
    const s = scene([named(1), anon('a1'), named(3)], [talk('c1', [anon('a1'), named(3), named(1)])])
    const layout = layoutFor(s, { kind: 'plaza' }, NOON)
    const plan = plazaSpots(plaza.polygons, [3], 0, aspect, plaza.avatarSize)!
    const spot = new Map(layout.placed.map((p) => [p.figure.key, p.at]))
    expect([spot.get('anon:a1'), spot.get('s:3'), spot.get('s:1')]).toEqual(plan.groups[0])
  })

  it('keeps everyone where they were from one snapshot to the next', () => {
    const one = layoutFor(crowd(13, [3, 2, 4]), { kind: 'plaza' }, NOON)
    const two = layoutFor(crowd(13, [3, 2, 4]), { kind: 'plaza' }, NOON)
    expect(two.placed.map((p) => [p.figure.key, p.at])).toEqual(one.placed.map((p) => [p.figure.key, p.at]))
  })

  it('places the conversations by their ids, whatever order the school lists them in', () => {
    const people = [named(1), named(2), named(3), named(4)]
    const a = scene(people, [talk('b', people.slice(0, 2)), talk('a', people.slice(2))])
    const b = scene(people, [talk('a', people.slice(2)), talk('b', people.slice(0, 2))])
    const spots = (s: ReturnType<typeof scene>) => new Map(layoutFor(s, { kind: 'plaza' }, NOON).placed.map((p) => [p.figure.key, p.at]))
    expect(spots(b)).toEqual(spots(a))
    expect(talkGroups(onPlaza(a)).map((g) => g.id)).toEqual(['a', 'b'])
  })

  it('takes one who joins into the huddle, and one who leaves out of it, the conversation staying where it was', () => {
    const middle = (l: ReturnType<typeof layoutFor>, keys: string[]) => {
      const ps = l.placed.filter((p) => keys.includes(p.figure.key)).map((p) => p.at)
      return [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length]
    }
    const people = [named(1), named(2), named(3), named(4), named(5)]
    const two = layoutFor(scene(people, [talk('c', people.slice(0, 2))]), { kind: 'plaza' }, NOON)
    const three = layoutFor(scene(people, [talk('c', people.slice(0, 3))]), { kind: 'plaza' }, NOON)
    expect(three.talks).toEqual([{ id: 'c', keys: ['s:1', 's:2', 's:3'] }])
    const m2 = middle(two, ['s:1', 's:2'])
    const m3 = middle(three, ['s:1', 's:2', 's:3'])
    expect(apart(m2 as Point, m3 as Point)).toBeLessThan(plaza.avatarSize)
    // The conversation over: back to walking about, no huddle left.
    const over = layoutFor(scene(people, []), { kind: 'plaza' }, NOON)
    expect(over.talks).toEqual([])
    expect(over.placed.every((p) => p.figure.status === STROLL_STATUS)).toBe(true)
  })

  it('draws everyone walking about from a school without conversations', () => {
    const layout = layoutFor(scene([named(1), named(2), named(3)]), { kind: 'plaza' }, NOON)
    expect(layout.placed).toHaveLength(3)
    expect(layout.talks).toEqual([])
    for (const p of layout.placed) expect(inside(p.at)).toBe(true)
  })

  it('folds those walking about into a "+N" first, keeping the conversations whole', () => {
    // 120 in conversations of four and 600 walking about: more than the paving holds one by one.
    const s = crowd(720, Array.from({ length: 30 }, () => 4))
    const layout = layoutFor(s, { kind: 'plaza' }, NOON)
    const talking = onPlaza(s).filter((f) => f.talk !== undefined)
    const shown = new Set(layout.placed.map((p) => p.figure.key))
    expect(talking.every((f) => shown.has(f.key))).toBe(true)
    expect(layout.extra).toHaveLength(1)
    expect(layout.extra[0].figures.every((f) => f.talk === undefined)).toBe(true)
    expect(layout.placed.length + layout.extra[0].count).toBe(720)
    for (const p of [...layout.placed.map((p) => p.at), layout.extra[0].at]) expect(inside(p)).toBe(true)
    expect(layout.talks).toHaveLength(30)
  })

  it('stands everyone in rows, each conversation one after the other, when not even the huddles fit', () => {
    const s = crowd(400, Array.from({ length: 100 }, () => 4))
    const layout = layoutFor(s, { kind: 'plaza' }, NOON)
    expect(plazaSpots(plaza.polygons, Array.from({ length: 100 }, () => 4), 0, aspect, plaza.avatarSize)).toBeNull()
    const order = [...layout.placed.map((p) => p.figure), ...(layout.extra[0]?.figures ?? [])]
    expect(order).toHaveLength(400)
    // Each conversation's members next to each other in the order, the conversations by id.
    const ids = order.map((f) => f.talk)
    expect(ids).toEqual([...ids].sort())
    for (const p of layout.placed) expect(inside(p.at)).toBe(true)
    // Only those placed can have a bubble.
    const placed = new Set(layout.placed.map((p) => p.figure.key))
    expect(layout.talks.flatMap((t) => t.keys).every((k) => placed.has(k))).toBe(true)
  })

  it('draws a crowd walking about smaller, in a "+N" past the smallest', () => {
    const few = layoutFor(crowd(5, []), { kind: 'plaza' }, NOON)
    const many = layoutFor(crowd(1500, []), { kind: 'plaza' }, NOON)
    expect(many.placed[0].size!).toBeLessThan(few.placed[0].size!)
    expect(many.extra[0].count + many.placed.length).toBe(1500)
  })
})

describe('the "…" over those talking', () => {
  let shown: { key: string; ms: number }[]
  let hidden: string[]
  let talks: { id: string; keys: string[] }[]
  let bubbles: TalkBubbles
  let random: () => number
  beforeEach(() => {
    vi.useFakeTimers()
    shown = []
    hidden = []
    talks = [{ id: 'a', keys: ['s:1', 's:2', 's:3'] }, { id: 'b', keys: ['s:4', 's:5'] }]
    random = Math.random
    bubbles = new TalkBubbles({
      talks: () => talks,
      show: (key, ms) => shown.push({ key, ms }),
      hide: (key) => hidden.push(key),
      random: () => random(),
      setTimeout: (fn, ms) => setTimeout(fn, ms) as unknown as number,
      clearTimeout: (h) => clearTimeout(h),
    })
  })
  afterEach(() => {
    bubbles.stop()
    vi.useRealTimers()
  })

  it('comes up every 3 to 8 seconds over one member of each conversation, and stays 2 to 3 seconds', () => {
    bubbles.sync()
    vi.advanceTimersByTime(EVERY_MS[0] - 1)
    expect(shown).toEqual([])
    vi.advanceTimersByTime(60_000)
    const a = shown.filter((b) => ['s:1', 's:2', 's:3'].includes(b.key))
    const b = shown.filter((x) => ['s:4', 's:5'].includes(x.key))
    // In a minute, between 60/8 and 60/3 of each.
    for (const list of [a, b]) {
      expect(list.length).toBeGreaterThanOrEqual(7)
      expect(list.length).toBeLessThanOrEqual(20)
    }
    for (const x of shown) {
      expect(x.ms).toBeGreaterThanOrEqual(STAY_MS[0])
      expect(x.ms).toBeLessThanOrEqual(STAY_MS[1])
    }
    expect(STAY_MS[1]).toBeLessThanOrEqual(EVERY_MS[0])
  })

  it('takes the last one of a conversation down before its next, so a conversation has one at a time', () => {
    random = () => 0
    bubbles.sync()
    vi.advanceTimersByTime(EVERY_MS[0])
    expect(shown.map((x) => x.key)).toEqual(['s:1', 's:4'])
    vi.advanceTimersByTime(EVERY_MS[0])
    expect(hidden).toEqual(['s:1', 's:4'])
    expect(shown.map((x) => x.key)).toEqual(['s:1', 's:4', 's:1', 's:4'])
  })

  it('stops with a conversation that ends, and starts with a new one', () => {
    random = () => 0
    bubbles.sync()
    vi.advanceTimersByTime(EVERY_MS[0])
    talks = [{ id: 'c', keys: ['s:9', 's:8'] }]
    bubbles.sync()
    expect(bubbles.running).toEqual(['c'])
    expect(hidden).toEqual(['s:1', 's:4'])
    vi.advanceTimersByTime(EVERY_MS[0])
    expect(shown.slice(2).map((x) => x.key)).toEqual(['s:9'])
  })

  it('has none for a plaza where no one talks, and none after stopping', () => {
    talks = []
    bubbles.sync()
    vi.advanceTimersByTime(30_000)
    expect(shown).toEqual([])
    talks = [{ id: 'a', keys: ['s:1', 's:2'] }]
    bubbles.sync()
    bubbles.stop()
    vi.advanceTimersByTime(30_000)
    expect(shown).toEqual([])
    expect(bubbles.running).toEqual([])
  })
})

describe('the figures', () => {
  it('carry their conversation only on the square', () => {
    const s = scene([named(1), named(2)], [talk('c1', [named(1), named(2)])])
    const talkers = s.figures.filter((f: Figure) => f.talk !== undefined)
    expect(talkers.map((f) => f.place)).toEqual(['plaza', 'plaza'])
  })
})
