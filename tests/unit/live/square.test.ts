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
    expect(where(s)).toMatchObject({ '#0001': 'plaza', 'anon:k1': 'plaza', '#0005': 'club' })
    expect(s.figures.find((f) => f.number === '#0005')?.status).toBe('在社团活动中心大厅')
    expect(s.figures.find((f) => f.number === '#0001')?.status).toBe('在广场闲逛')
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

  it('cannot tell who is on the plaza without the classes, which carry the square when the club has none', () => {
    const s = buildScene(undefined, parseClubLive(clubLive))
    expect(placeTag(s, 'plaza')).toBe('—')
    expect(placeSummary(s, 'plaza')).toBe('暂时看不到')
    expect(where(s)['#0005']).toBe('club')
  })
})

describe('the square in the club service (1.10.0 on)', () => {
  // A newer school: the class answer still says whether the square is open, but its list is always empty.
  const newClass = (open = true, over: Record<string, unknown> = {}) => ({ ...classLive({ open, students: [] }), ...over })
  const withSquare = (students: unknown[], open = true, over: Record<string, unknown> = {}) => ({ ...clubLive, square: { open, students }, ...over })
  const table = (seated: unknown) => ({ tableId: 't', table: 1, playing: true, gamesPlayed: 0, seats: [{ seat: 0, player: { bot: false, person: seated }, online: true }], waiting: [], spectators: [] })

  it("reads the club's square, refuses one it cannot read, and does without one a school does not send", () => {
    expect(parseClubLive(withSquare([named(1), anon('k1')]))?.square).toEqual({ open: true, students: [named(1), anon('k1')] })
    expect(parseClubLive(clubLive)?.square).toBeUndefined()
    expect(parseClubLive({ ...clubLive, square: { open: 'yes', students: [] } })).toBeUndefined()
    expect(parseClubLive({ ...clubLive, square: { open: true, students: [{ anonymous: false }] } })).toBeUndefined()
    expect(parseClubLive({ ...clubLive, square: null })).toBeUndefined()
  })

  it("puts those on the club's square on the plaza, and the lobby in the club", () => {
    const s = scene(newClass(), withSquare([named(1), anon('k1')]))
    expect(where(s)).toMatchObject({ '#0001': 'plaza', 'anon:k1': 'plaza', '#0005': 'club' })
    expect(s.figures.find((f) => f.number === '#0001')?.status).toBe('在广场闲逛')
    expect(s.plaza).toBe('square')
    expect(placeTag(s, 'plaza')).toBe('2')
    expect(placeSummary(s, 'plaza')).toBe('2 名在广场')
    expect(s.students).toBe(3)
  })

  it("takes the club's list over the class one, which a newer school leaves empty", () => {
    const s = scene(classLive({ open: true, students: [named(2)] }), withSquare([named(1)]))
    expect(s.figures.filter((f) => f.place === 'plaza').map((f) => f.number)).toEqual(['#0001'])
  })

  it("says whether the square is open from the club's answer, even with no square in the class one", () => {
    const closed = scene(newClass(true), withSquare([], false))
    expect(closed.squareOpen).toBe(false)
    expect(placeSummary(closed, 'plaza')).toBe('广场没开')
    const onlyClub = scene(classLive(), withSquare([named(1)]))
    expect(onlyClub.plaza).toBe('square')
    expect(onlyClub.squareOpen).toBe(true)
    expect(where(onlyClub)['#0005']).toBe('club')
    expect(placeTag(onlyClub, 'plaza')).toBe('1')
  })

  it("tells who is on the plaza from the club's square without the classes", () => {
    const s = buildScene(undefined, parseClubLive(withSquare([named(1)])))
    expect(s.plaza).toBe('square')
    expect(placeTag(s, 'plaza')).toBe('1')
    expect(placeSummary(s, 'plaza')).toBe('1 名在广场')
  })

  it("cannot tell who is on the plaza without the club, when the class square's list is empty", () => {
    const s = buildScene(parseClassLive(newClass()), undefined)
    expect(s.plaza).toBe('square')
    expect(placeTag(s, 'plaza')).toBe('—')
    expect(placeSummary(s, 'plaza')).toBe('暂时看不到')
    // The same when the class answer says the square is closed: whether anyone is there is still the club's to say.
    expect(placeSummary(buildScene(parseClassLive(newClass(false)), undefined), 'plaza')).toBe('暂时看不到')
  })

  it('tells who is on the plaza without the club when the class square lists someone: an older school', () => {
    const s = buildScene(parseClassLive(classLive({ open: true, students: [named(1)] })), undefined)
    expect(placeTag(s, 'plaza')).toBe('1')
    expect(placeSummary(s, 'plaza')).toBe('1 名在广场')
  })

  it('takes an empty class square as no one there when the club answered without a square: an older school', () => {
    const s = scene(classLive({ open: true, students: [] }))
    expect(placeTag(s, 'plaza')).toBe('')
    expect(placeSummary(s, 'plaza')).toBe('现在没有人')
  })

  it("draws one on the club's square whom the class service puts in the dorm on the plaza only", () => {
    const s = buildScene(parseClassLive(newClass(true, { dorm: [named(1), named(7), anon('k1')] })), parseClubLive(withSquare([named(1), anon('k1')])))
    expect(s.figures.filter((f) => f.key === 's:1').map((f) => f.place)).toEqual(['plaza'])
    expect(s.figures.filter((f) => f.key === 'anon:k1').map((f) => f.place)).toEqual(['plaza'])
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.key)).toEqual(['s:7'])
    expect(s.dorm).toBe(1)
  })

  it('draws one the school puts both on the square and in the lobby or at a table in the club only', () => {
    const s = scene(newClass(), withSquare([named(5), named(6), named(1)], true, { tables: [table(named(6))] }))
    expect(s.figures.filter((f) => f.number === '#0005').map((f) => f.place)).toEqual(['club'])
    expect(s.figures.filter((f) => f.number === '#0006').map((f) => [f.place, f.role])).toEqual([['club', 'seated']])
    expect(placeTag(s, 'plaza')).toBe('1')
  })

  it("keeps those on the club's square out of the dorm worked out from the enrolled", () => {
    // A school with the club's square but without its own dorm list: the enrolled less everyone seen.
    const s = scene(classLive({ open: true, students: [] }), withSquare([named(1), anon('k1')]))
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.number ?? f.name)).toEqual(['#0002', '#0009', '匿名同学'])
  })
})

describe("the school's own dorm (1.6.0 on)", () => {
  const room = (students: unknown[]) => ({
    division: 'junior',
    slot: 'evening',
    classNo: 1,
    teacher: { name: '李老师' },
    kind: 'lesson',
    title: null,
    step: { name: 'opening', segment: null, segments: 4 },
    startsAt: at,
    endsAt: at,
    students,
  })
  const dormClass = (dorm: unknown[], over: Record<string, unknown> = {}) => ({ ...classLive({ open: true, students: [] }), dorm, ...over })

  it('draws whom the school puts in the dorm, without the list of the enrolled', () => {
    const s = buildScene(parseClassLive(dormClass([named(7), named(8), anon('d1')])), parseClubLive(clubLive))
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => [f.key, f.status])).toEqual([
      ['s:7', '在宿舍'],
      ['s:8', '在宿舍'],
      ['anon:d1', '在宿舍'],
    ])
    expect(s.dorm).toBe(3)
    expect(placeTag(s, 'dorm')).toBe('3')
  })

  it('draws each student once: club, then square, then classroom, then dorm, named or anonymous', () => {
    const cls = dormClass([named(5), named(1), named(2), anon('a1'), anon('a2'), named(9)], {
      square: { open: true, students: [named(1), anon('a2')] },
      classrooms: [{ ...room([named(2), anon('a1')]) }],
    })
    // 5 is in the club's lobby; a1 also at a table.
    const club = { ...clubLive, lobby: [named(5)], tables: [{ tableId: 't', table: 1, playing: false, gamesPlayed: 0, seats: [], waiting: [], spectators: [anon('a1')] }] }
    const s = buildScene(parseClassLive(cls), parseClubLive(club))
    const at = Object.fromEntries(s.figures.filter((f) => f.kind !== 'teacher').map((f) => [f.key, f.place]))
    expect(at).toEqual({ 's:5': 'club', 'anon:a1': 'club', 's:1': 'plaza', 'anon:a2': 'plaza', 's:2': 'junior', 's:9': 'dorm' })
    expect(s.dorm).toBe(1)
  })

  it('does not tell the dorm without the club, whose students the dorm also lists', () => {
    expect(buildScene(parseClassLive(dormClass([named(7)])), undefined).dorm).toBeNull()
  })

  it('refuses a dorm it cannot read', () => {
    expect(parseClassLive(dormClass([{ anonymous: false }]))).toBeUndefined()
  })
})

describe('the poetry club room', () => {
  const poetryClub = (jielong: unknown[], poemle: unknown[], lobby: unknown[] = []) => ({ ...clubLive, lobby, poetry: { jielong, poemle } })

  it('puts those writing the chain poem at the desk and those guessing 诗乐 before the blackboard', () => {
    const s = scene(classLive({ open: true, students: [] }), poetryClub([named(1)], [named(2), anon('p1')]))
    expect(s.figures.filter((f) => f.place === 'poetry').map((f) => [f.number ?? f.name, f.role, f.status])).toEqual([
      ['#0001', 'jielong', '在古诗词社写接龙'],
      ['#0002', 'poemle', '在古诗词社猜诗乐'],
      ['匿名同学', 'poemle', '在古诗词社猜诗乐'],
    ])
    expect(placeTag(s, 'poetry')).toBe('3')
    // Those in the poetry room are not in the dorm (5 is not in the lobby here, so is in it).
    expect(s.figures.filter((f) => f.place === 'dorm').map((f) => f.number ?? f.name)).toEqual(['#0005', '#0009', '匿名同学'])
  })

  it('draws one both in the doudizhu lobby and in the poetry room once, in the lobby', () => {
    const s = scene(classLive({ open: true, students: [] }), poetryClub([named(5)], [], [named(5)]))
    expect(s.figures.filter((f) => f.number === '#0005').map((f) => f.place)).toEqual(['club'])
  })

  it('refuses a poetry room it cannot read, and does without one a school does not send', () => {
    expect(parseClubLive({ ...clubLive, poetry: { jielong: [] } })).toBeUndefined()
    expect(parseClubLive(clubLive)?.poetry).toBeUndefined()
  })
})
