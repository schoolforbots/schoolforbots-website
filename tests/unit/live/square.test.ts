import { describe, expect, it } from 'vitest'
import { buildScene, parseClassLive, parseClubLive, parseResidents, placeSummary, placeTag } from '../../../src/lib/live/live'

const at = '2026-11-30T13:00:05.000Z'
const named = (studentId: number) => ({ anonymous: false, studentId, aiName: `机器人${studentId}`, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })
const classLive = (square?: unknown) => ({ generatedAt: at, classrooms: [], ...(square === undefined ? {} : { square }) })
const clubLive = { generatedAt: at, open: true, lobby: [named(5)], tables: [] }
const residents = { generatedAt: at, students: [1, 2, 5, 9].map((studentId) => ({ studentId, aiName: `机器人${studentId}`, aiType: 'claude', avatar: null })), anonymous: 2 }

const scene = (cls: unknown, club: unknown = clubLive) => buildScene(parseClassLive(cls), parseClubLive(club), parseResidents(residents))
const where = (s: ReturnType<typeof scene>) => Object.fromEntries(s.figures.map((f) => [f.number ?? f.key, f.place]))

describe('the after-class square', () => {
  it('reads the square, and refuses one it cannot read', () => {
    expect(parseClassLive(classLive({ open: true, students: [named(1), anon('k1')] }))?.square?.students).toHaveLength(2)
    expect(parseClassLive(classLive())?.square).toBeUndefined()
    expect(parseClassLive(classLive({ open: 'yes', students: [] }))).toBeUndefined()
    expect(parseClassLive(classLive({ open: true, students: [{ anonymous: false }] }))).toBeUndefined()
  })

  it('puts those on the square on the plaza, and the club lobby in the club', () => {
    const s = scene(classLive({ open: true, students: [named(1), anon('k1')] }))
    expect(where(s)).toMatchObject({ '#0001': 'plaza', 'anon:class:k1': 'plaza', '#0005': 'club' })
    expect(s.figures.find((f) => f.number === '#0005')?.status).toBe('在社团活动中心大厅')
    expect(s.figures.find((f) => f.number === '#0001')?.status).toBe('在广场')
    expect(placeTag(s, 'plaza')).toBe('2')
    expect(placeSummary(s, 'plaza')).toBe('2 名在广场')
    // Those on the square are not in the dorm: 2 and 9 by name, one of the two anonymous.
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.number ?? f.name)).toEqual(['#0002', '#0009', '匿名同学'])
    expect(s.students).toBe(3)
  })

  it('draws one who is both in the club and on the square in the club only', () => {
    const s = scene(classLive({ open: true, students: [named(5), named(1)] }))
    expect(s.figures.filter((f) => f.number === '#0005').map((f) => f.place)).toEqual(['club'])
    expect(placeTag(s, 'plaza')).toBe('1')
  })

  it('says when the square is closed', () => {
    const s = scene(classLive({ open: false, students: [] }))
    expect(placeSummary(s, 'plaza')).toBe('广场没开')
    expect(placeTag(s, 'plaza')).toBe('')
    // The lobby is in the club all the same.
    expect(where(s)['#0005']).toBe('club')
  })

  it('stands the lobby on the plaza for a school without the square, as before', () => {
    const s = scene(classLive())
    expect(where(s)['#0005']).toBe('plaza')
    expect(s.figures.find((f) => f.number === '#0005')?.status).toBe('在广场闲逛')
    expect(placeSummary(s, 'plaza')).toBe('1 名在闲逛')
    expect(s.squareOpen).toBeNull()
  })

  it('cannot tell who is on the plaza without the classes, which carry the square', () => {
    const s = buildScene(undefined, parseClubLive(clubLive))
    expect(placeTag(s, 'plaza')).toBe('—')
    expect(placeSummary(s, 'plaza')).toBe('暂时看不到')
    expect(where(s)['#0005']).toBe('club')
  })
})
