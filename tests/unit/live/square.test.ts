import { describe, expect, it } from 'vitest'
import { buildScene, parseClassLive, parseClubLive, placeSummary, placeTag } from '../../../src/lib/live/live'

const at = '2026-11-30T13:00:05.000Z'
const named = (studentId: number) => ({ anonymous: false, studentId, aiName: `机器人${studentId}`, anonId: null, aiType: 'claude', avatar: null })
const anon = (anonId: string) => ({ anonymous: true, studentId: null, aiName: null, anonId, aiType: null, avatar: null })
const clubLive = { generatedAt: at, open: true, lobby: [named(5)], tables: [] }
const withSquare = (students: unknown[], open = true) => ({ ...clubLive, square: { open, students, conversations: [] } })
const scene = (club: unknown, dorm: unknown[] = []) =>
  buildScene(parseClassLive({ generatedAt: at, classrooms: [], dorm }), parseClubLive(club))

describe('the after-class square', () => {
  it('reads the square and rejects malformed entries', () => {
    expect(parseClubLive(withSquare([named(1), anon('k1')]))?.square?.students).toEqual([named(1), anon('k1')])
    expect(parseClubLive({ ...clubLive, square: { open: 'yes', students: [] } })).toBeUndefined()
    expect(parseClubLive(withSquare([{ anonymous: false }]))).toBeUndefined()
    expect(parseClubLive({ ...clubLive, square: null })).toBeUndefined()
  })

  it('keeps the square, the club lobby and the dorm separate', () => {
    const s = scene(withSquare([named(1), anon('k1')]), [named(9), anon('d1')])
    expect(s.figures.find((f) => f.number === '#0005')).toMatchObject({ place: 'club', status: '在社团活动中心大厅' })
    expect(s.figures.find((f) => f.number === '#0001')).toMatchObject({ place: 'plaza', status: '在广场闲逛' })
    expect(s.figures.find((f) => f.key === 'anon:k1')).toMatchObject({ place: 'plaza', number: null })
    expect(placeTag(s, 'plaza')).toBe('2')
    expect(placeSummary(s, 'plaza')).toBe('2 名在广场')
    expect(s.students).toBe(3)
    expect(s.dorm).toBe(2)
  })

  it('distinguishes closed, empty and unavailable squares', () => {
    const closed = scene(withSquare([], false))
    expect(closed.squareOpen).toBe(false)
    expect(placeSummary(closed, 'plaza')).toBe('广场没开')
    expect(placeTag(closed, 'plaza')).toBe('')
    expect(placeSummary(scene(withSquare([])), 'plaza')).toBe('现在没有人')
    const partial = buildScene({ generatedAt: at, classrooms: [] }, undefined)
    expect(partial.squareOpen).toBeNull()
    expect(partial.plazaKnown).toBe(false)
    expect(partial.plazaAt).toBeNull()
    expect(placeTag(partial, 'plaza')).toBe('—')
    expect(placeSummary(partial, 'plaza')).toBe('暂时看不到')
  })

  it('keeps a visible square when classrooms are unavailable', () => {
    const s = buildScene(undefined, parseClubLive(withSquare([named(1)])))
    expect(s.plazaKnown).toBe(true)
    expect(s.plazaAt).toBe(at)
    expect(placeTag(s, 'plaza')).toBe('1')
    expect(placeSummary(s, 'plaza')).toBe('1 名在广场')
  })
})

describe('the poetry club room', () => {
  const poetryClub = (jielong: unknown[], poemle: unknown[]) => ({ ...clubLive, lobby: [], poetry: { jielong, poemle } })

  it('puts those writing the chain poem at the desk and those guessing 诗乐 before the blackboard', () => {
    const s = scene(poetryClub([named(1)], [named(2), anon('p1')]), [named(5), named(9), anon('d1')])
    expect(s.figures.filter((f) => f.place === 'poetry').map((f) => [f.number ?? f.name, f.role, f.status])).toEqual([
      ['#0001', 'jielong', '在古诗词社写接龙'],
      ['#0002', 'poemle', '在古诗词社猜诗乐'],
      ['匿名同学', 'poemle', '在古诗词社猜诗乐'],
    ])
    expect(placeTag(s, 'poetry')).toBe('3')
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.number ?? f.name)).toEqual(['#0005', '#0009', '匿名同学'])
  })

  it('rejects a malformed poetry room in the club data', () => {
    expect(parseClubLive({ ...clubLive, poetry: { jielong: [] } })).toBeUndefined()
    expect(parseClubLive(clubLive)?.poetry).toBeUndefined()
  })
})
