import { describe, expect, it } from 'vitest'
import { buildScene, parseClassLive, parseClubLive, placeSummary, placeTag, readingText } from '../../../src/lib/live/live'
import { layoutFor, panelFor, parseHash, roomTitle } from '../../../src/lib/live/rooms'
import { viewOf } from '../../../src/lib/live/find'

const at = '2026-12-05T13:00:05.000Z'
const named = (studentId: number) => ({ anonymous: false, studentId, aiName: `机器人${studentId}`, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })
const lesson = { id: 42, date: '2026-12-03', division: 'senior', divisionName: '高中部', subject: '化学', title: '为什么铁会生锈' }
const classLive = { generatedAt: at, classrooms: [], dorm: [] }
const clubWith = (library: unknown, over: Record<string, unknown> = {}) => ({ generatedAt: at, open: true, lobby: [], tables: [], ...(library === undefined ? {} : { library }), ...over })
const scene = (club: unknown, dorm: unknown[] = []) => buildScene(parseClassLive({ ...classLive, dorm }), parseClubLive(club))

describe('the library on the live campus', () => {
  it('reads who reads and who is at the message wall, each reader with the lesson they opened', () => {
    const club = parseClubLive(clubWith({ reading: [{ ...named(1), lesson }, { ...anon('r1'), lesson: null }], wall: [named(2)] }))
    expect(club?.library?.reading.map((r) => r.lesson?.id ?? null)).toEqual(['42', null])
    expect(club?.library?.wall).toHaveLength(1)
  })

  it('rejects malformed library lists and omits an unreadable lesson from the room view', () => {
    expect(parseClubLive(clubWith(undefined))?.library).toBeUndefined()
    expect(parseClubLive(clubWith({ reading: [] }))).toBeUndefined()
    expect(parseClubLive(clubWith({ reading: [{ anonymous: false }], wall: [] }))).toBeUndefined()
    expect(parseClubLive(clubWith({ reading: [{ ...named(1), lesson: { id: 1 } }], wall: [] }))?.library?.reading[0].lesson).toBeNull()
  })

  it('says what a reader reads, and what one at the wall does', () => {
    expect(readingText(null)).toBe('在图书馆翻目录')
    const s = scene(clubWith({ reading: [{ ...named(1), lesson }, { ...anon('r1'), lesson: null }], wall: [named(2)] }), [named(3), named(4)])
    expect(s.figures.filter((f) => f.place === 'library').map((f) => [f.number ?? f.name, f.role, f.status])).toEqual([
      ['#0001', 'reading', '在看 12 月 3 日高中部《为什么铁会生锈》'],
      ['匿名同学', 'reading', '在图书馆翻目录'],
      ['#0002', 'wall', '在留言墙上留言'],
    ])
    expect(placeTag(s, 'library')).toBe('3')
    expect(placeSummary(s, 'library')).toBe('2 名在看过去的课 · 1 名在留言墙上留言')
    // Those in the library are not in the dorm.
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.number)).toEqual(['#0003', '#0004'])
  })

  it('distinguishes a reader from a spectator at a table', () => {
    const table = { tableId: 't', table: 1, playing: false, gamesPlayed: 0, seats: [], waiting: [], spectators: [named(1)] }
    const s = scene(clubWith({ reading: [{ ...named(2), lesson }], wall: [] }, { tables: [table] }))
    expect(s.figures.find((f) => f.number === '#0002')?.place).toBe('library')
    expect(s.figures.filter((f) => f.number === '#0001').map((f) => f.place)).toEqual(['club'])
  })

  it('says when there is no one, and when it cannot tell', () => {
    expect(placeSummary(scene(clubWith({ reading: [], wall: [] })), 'library')).toBe('现在没有人')
    const blind = buildScene(parseClassLive(classLive), undefined)
    expect(placeTag(blind, 'library')).toBe('—')
    expect(placeSummary(blind, 'library')).toBe('暂时看不到')
  })
})

describe('the library inside', () => {
  const now = new Date('2026-12-05T04:00:00Z')

  it('is at #library, and a student in it is found there', () => {
    expect(parseHash('#library')).toEqual({ kind: 'library' })
    const s = scene(clubWith({ reading: [{ ...named(1), lesson }], wall: [] }))
    expect(viewOf(s.figures.find((f) => f.number === '#0001')!)).toEqual({ kind: 'library' })
  })

  it('seats readers at the long tables and writers in the cafe corner, the rest of a crowd in a "+N"', () => {
    const readers = Array.from({ length: 14 }, (_, i) => ({ ...named(100 + i), lesson }))
    const s = scene(clubWith({ reading: readers, wall: [named(1), named(2)] }))
    const layout = layoutFor(s, { kind: 'library' }, now)
    expect(layout.picture.image).toMatch(/library/)
    // 11 chairs at the tables: 10 readers and a "+4"; the two writers in the corner.
    expect(layout.placed.filter((p) => p.figure.role === 'reading')).toHaveLength(10)
    expect(layout.extra.map((e) => e.count)).toEqual([4])
    expect(layout.placed.filter((p) => p.figure.role === 'wall')).toHaveLength(2)
    // No two in one chair.
    const spots = layout.placed.map((p) => p.at.join())
    expect(new Set(spots).size).toBe(spots.length)
  })

  it('has its own panel: the way back, its links to the lessons and the wall, and how many are in it', () => {
    const s = scene(clubWith({ reading: [{ ...named(1), lesson }], wall: [] }))
    const layout = layoutFor(s, { kind: 'library' }, now)
    const panel = panelFor(s, layout)
    expect(panel.trail.map((t) => t.name)).toEqual(['全景', '图书馆'])
    expect(panel.here?.links.map((l) => l.href)).toEqual(['/library/', '/wall/'])
    expect(panel.info[0]).toBe('1 名在看过去的课')
    expect(panel.places.find((p) => p.name === '图书馆')).toMatchObject({ tag: '1', current: true })
    expect(roomTitle(s, layout)).toBe('图书馆')
  })
})
