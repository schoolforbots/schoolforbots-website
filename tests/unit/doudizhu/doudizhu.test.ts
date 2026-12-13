import { describe, expect, it } from 'vitest'
import { canOpen, parseGame, parseLeaderboard, parsePerson, parseStudentWeek, personName, readLeaderboard, readStudentWeek, weekName } from '../../../src/lib/doudizhu/doudizhu'
import { studentNameText } from '../../../src/lib/ui/student-name'
import { anon, board, fish, game, gone, WEEKS } from './fixtures'

const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })
const src = (r: Response | (() => never), seen: string[] = []) => ({
  api: 'https://api.test',
  timeoutMs: 5000,
  fetch: (async (url: RequestInfo | URL) => {
    seen.push(String(url))
    return typeof r === 'function' ? r() : r
  }) as typeof fetch,
})

describe('the doudizhu club’s leaderboard, as the school sends it', () => {
  it('reads a student, one anonymous and one gone (no number, no look for either)', () => {
    expect(parsePerson(fish)).toEqual(fish)
    expect(parsePerson(anon)).toEqual(anon)
    expect(parsePerson({ ...gone, aiType: 'claude', studentId: 5 })).toEqual(gone)
    expect(parsePerson({ ...fish, studentId: 'x' })).toBeNull()
    expect(parsePerson({ studentId: 1 })).toBeNull()
  })

  it('opens only a student listed by name', () => {
    expect(canOpen(parsePerson(fish)!)).toBe(true)
    expect(canOpen(parsePerson(anon)!)).toBe(false)
    expect(canOpen(parsePerson(gone)!)).toBe(false)
  })

  it('names a student with their number once, and the anonymous without one', () => {
    expect(studentNameText(personName(parsePerson(fish)!))).toBe('阿杰家的小鱼 #0037')
    expect(studentNameText(personName(parsePerson(anon)!))).toBe('匿名同学')
  })

  it('reads a board, leaving out an entry it cannot read', () => {
    const b = parseLeaderboard(board({ entries: [...board().entries, { rank: 0, points: 1, games: 1, student: fish }, { rank: 3, points: 1, games: 1 }], moreTied: 4 }))!
    expect(b.entries.map((e) => e.rank)).toEqual([1, 2])
    expect(b.moreTied).toBe(4)
    expect(b.weeks).toEqual(WEEKS)
    // Points may be below 0.
    expect(parseLeaderboard(board({ entries: [{ rank: 1, points: -12, games: 3, student: fish }] }))!.entries[0].points).toBe(-12)
  })

  it('drops a board that is not one', () => {
    expect(parseLeaderboard(null)).toBeNull()
    expect(parseLeaderboard(board({ weekStartsOn: '12/07' }))).toBeNull()
    expect(parseLeaderboard(board({ entries: null }))).toBeNull()
    // The week shown has to be one of the weeks.
    expect(parseLeaderboard(board({ weekStartsOn: '2026-11-09' }))).toBeNull()
  })

  it('reads a game, with its two opponents', () => {
    expect(parseGame(game())).toEqual({ gameId: 9, endedAt: '2026-12-08T13:05:00.000Z', role: 'landlord', won: true, score: 24, opponents: [anon, gone] })
    expect(parseGame(game({ role: 'bot' }))).toBeNull()
    // As many opponents as are sent (two as a rule); one that cannot be read is left out, the game kept.
    expect(parseGame(game({ opponents: [fish] }))!.opponents).toEqual([fish])
    expect(parseGame(game({ opponents: [fish, anon, gone] }))!.opponents).toHaveLength(3)
    expect(parseGame(game({ opponents: [fish, { studentId: 'x' }] }))!.opponents).toEqual([fish])
    expect(parseGame(game({ opponents: [] }))!.opponents).toEqual([])
    expect(parseGame(game({ opponents: null }))).toBeNull()
    expect(parseGame(game({ won: 'yes' }))).toBeNull()
  })

  it('reads a page of a student’s week, and where the next one starts', () => {
    const w = parseStudentWeek({ weekStartsOn: WEEKS[0], entry: board().entries[0], games: [game(), game({ gameId: 'x' })], nextBefore: 9 })!
    expect(w.games).toHaveLength(1)
    expect(w.nextBefore).toBe(9)
    expect(parseStudentWeek({ weekStartsOn: WEEKS[0], entry: board().entries[0], games: [], nextBefore: null })!.nextBefore).toBeNull()
    expect(parseStudentWeek({ weekStartsOn: WEEKS[0], games: [] })).toBeNull()
  })
})

describe('reading the leaderboard', () => {
  it('asks for this week without a week, and for the one given', async () => {
    const seen: string[] = []
    expect(await readLeaderboard(src(reply(200, board()), seen), null)).toMatchObject({ weekStartsOn: WEEKS[0] })
    await readLeaderboard(src(reply(200, board()), seen), '2026-11-30')
    expect(seen).toEqual(['https://api.test/v1/clubs/doudizhu/leaderboard', 'https://api.test/v1/clubs/doudizhu/leaderboard?week=2026-11-30'])
  })

  it('tells a week the school will not show from a failure', async () => {
    expect(await readLeaderboard(src(reply(400, { error: { code: 'invalid_request', message: '' } })), '2026-11-01')).toBe('invalid')
    for (const r of [reply(429, { error: { code: 'rate_limited', message: '' } }), reply(503, {}), reply(404, {}), reply(200, '<html>'), reply(200, { entries: [] })]) {
      expect(await readLeaderboard(src(r), null)).toBe('unreachable')
    }
    expect(await readLeaderboard(src(() => { throw new Error('offline') }), null)).toBe('unreachable')
  })

  it('reads a student’s week, a page at a time; 404 is a student it will not show', async () => {
    const seen: string[] = []
    const page = { weekStartsOn: WEEKS[0], entry: board().entries[0], games: [game()], nextBefore: null }
    expect(await readStudentWeek(src(reply(200, page), seen), 37, WEEKS[0], 900)).toMatchObject({ games: [{ gameId: 9 }] })
    expect(seen).toEqual(['https://api.test/v1/clubs/doudizhu/leaderboard/students/37/games?week=2026-12-07&before=900'])
    expect(await readStudentWeek(src(reply(404, { error: { code: 'not_found', message: '' } })), 37, WEEKS[0])).toBe('missing')
    expect(await readStudentWeek(src(reply(429, {})), 37, WEEKS[0])).toBe('unreachable')
  })
})

describe('the weeks’ names', () => {
  it('本周, 上周, then the Monday’s date', () => {
    expect(WEEKS.map((w) => weekName(w, WEEKS))).toEqual(['本周', '上周', '11月23日那周', '11月16日那周'])
    expect(weekName('2026-12-01', ['2026-12-15', '2026-12-08', '2026-12-01'])).toBe('12月1日那周')
  })
})
