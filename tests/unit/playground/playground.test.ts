import { describe, expect, it, vi } from 'vitest'
import {
  isMatchDay,
  matchDayAfter,
  matchDayBefore,
  matchDayName,
  parseResults,
  readResults,
  howDecided,
  kickRoundName,
  pairingName,
  playerFound,
  playerNumber,
  playerQuery,
  recentMatchDays,
  wentToExtraRounds,
} from '../../../src/lib/playground/playground'
import { captionText, endText, roundName, shootoutFrames } from '../../../src/lib/playground/shootout'
import { anon, bean, coin, day, extra, fish, plain, sparring } from './fixtures'

const src = (res: Response | Error) => ({
  api: 'https://api.example',
  timeoutMs: 1000,
  fetch: vi.fn(() => (res instanceof Error ? Promise.reject(res) : Promise.resolve(res))) as unknown as typeof fetch,
})
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('reading a day', () => {
  it('reads every field of PublicPlaygroundResults', () => {
    expect(parseResults(JSON.parse(JSON.stringify(day)))).toEqual(day)
  })

  it('leaves out rows it cannot read, a match with a bad kick whole, and the sparring partner from the standings', () => {
    const raw = JSON.parse(JSON.stringify(day))
    raw.matches[0].kicks[0].shot = 'X'
    raw.matches.push({ id: 'x' })
    raw.standings.push({ ...raw.standings[0], player: { ...raw.standings[0].player, sparring: true, displayName: '陪练' } })
    raw.standings.push({ rank: 0 })
    const parsed = parseResults(raw)!
    expect(parsed.matches.map((m) => m.id)).toEqual([102, 103])
    expect(parsed.standings).toHaveLength(3)
  })

  it('a division unknown to the page is no division', () => {
    const raw = JSON.parse(JSON.stringify(day))
    raw.standings[0].player.division = 'college'
    expect(parseResults(raw)!.standings[0].player).toMatchObject({ division: null, divisionName: null })
  })

  it('reads a named student’s look; the sparring partner and the anonymous have none, and a look it cannot read is the default', () => {
    const raw = JSON.parse(JSON.stringify(day))
    expect(parseResults(raw)!.standings[0].player).toMatchObject({ aiType: 'claude', avatar: { background: 'blue', border: null } })
    raw.standings[0].player.avatar = 'blue'
    raw.standings[0].player.aiType = 7
    expect(parseResults(raw)!.standings[0].player).toMatchObject({ aiType: null, avatar: null })
    raw.standings[0].player = { ...raw.standings[0].player, anonymous: true, aiType: 'claude', avatar: { background: 'red', border: 'red' } }
    expect(parseResults(raw)!.standings[0].player).toMatchObject({ aiType: null, avatar: null })
    // A school before the looks: no fields, the default.
    delete raw.matches[0].a.aiType
    delete raw.matches[0].a.avatar
    expect(parseResults(raw)!.matches[0].a).toMatchObject({ aiType: null, avatar: null })
  })

  it('reads what chose each shot and dive: a rule, an item of the list, or null when the school cannot say or sends something else', () => {
    const raw = JSON.parse(JSON.stringify(day))
    const k = raw.matches[0].kicks
    k[0].shotBy = { rule: 2 }
    k[0].diveBy = { list: 3 }
    k[1].shotBy = null
    delete k[1].diveBy
    k[2].shotBy = { rule: 0 }
    k[2].diveBy = { pick: 1 }
    const kicks = parseResults(raw)!.matches[0].kicks
    expect(kicks[0]).toMatchObject({ shotBy: { rule: 2 }, diveBy: { list: 3 } })
    expect(kicks[1]).toMatchObject({ shotBy: null, diveBy: null })
    // Only for the commentary: the kick stays, and so does the match.
    expect(kicks[2]).toMatchObject({ shotBy: null, diveBy: null, shot: 'L' })
  })

  it('is not results without the three fields', () => {
    expect(parseResults({ date: '2026-12-03', standings: [] })).toBeNull()
    expect(parseResults({ date: 'yesterday', standings: [], matches: [] })).toBeNull()
  })

  it('asks for the latest day without a date, and for a day with one', async () => {
    const s = src(json(day))
    await readResults(s, null)
    expect(s.fetch).toHaveBeenCalledWith('https://api.example/v1/clubs/football/results', expect.anything())
    const t = src(json(day))
    expect(await readResults(t, '2026-12-01')).toEqual(day)
    expect(t.fetch).toHaveBeenCalledWith('https://api.example/v1/clubs/football/results?date=2026-12-01', expect.anything())
  })

  it('nothing played yet (date null) or a day not played (404) is none; closed is 503 club_closed', async () => {
    expect(await readResults(src(json({ date: null, standings: [], matches: [] })), null)).toBe('none')
    expect(await readResults(src(json({ error: { code: 'not_found' } }, 404)), '2026-12-01')).toBe('none')
    expect(await readResults(src(json({ error: { code: 'club_closed', message: '' } }, 503)), null)).toBe('closed')
    // An older answer, the code as the error itself.
    expect(await readResults(src(json({ error: 'club_closed' }, 503)), null)).toBe('closed')
  })

  it('a school before the football club: the old address once after a 404, closed there as 503 activity_closed', async () => {
    const answers = (...res: Response[]) => {
      const fetch = vi.fn(() => Promise.resolve(res.shift()!)) as unknown as typeof globalThis.fetch
      return { api: 'https://api.example', timeoutMs: 1000, fetch }
    }
    const old = answers(json({ error: { code: 'not_found' } }, 404), json(day))
    expect(await readResults(old, null)).toEqual(day)
    expect(old.fetch).toHaveBeenNthCalledWith(1, 'https://api.example/v1/clubs/football/results', expect.anything())
    expect(old.fetch).toHaveBeenNthCalledWith(2, 'https://api.example/v1/activities/playground/results', expect.anything())
    const dated = answers(json({ error: { code: 'not_found' } }, 404), json(day))
    expect(await readResults(dated, '2026-12-01')).toEqual(day)
    expect(dated.fetch).toHaveBeenNthCalledWith(2, 'https://api.example/v1/activities/playground/results?date=2026-12-01', expect.anything())
    // The new school: a day not played is 404 at the new address, and the old one is gone (404 too).
    const notPlayed = answers(json({ error: { code: 'not_found' } }, 404), json({ error: { code: 'not_found' } }, 404))
    expect(await readResults(notPlayed, '2026-12-02')).toBe('none')
    expect(notPlayed.fetch).toHaveBeenCalledTimes(2)
    expect(await readResults(answers(json({ error: { code: 'not_found' } }, 404), json({ error: { code: 'activity_closed' } }, 503)), null)).toBe('closed')
    // Asked once only: anything but a 404 at the new address is its answer.
    const closed = answers(json({ error: { code: 'club_closed' } }, 503))
    expect(await readResults(closed, null)).toBe('closed')
    expect(closed.fetch).toHaveBeenCalledTimes(1)
  })

  it('anything else is unreachable', async () => {
    expect(await readResults(src(json({ error: { code: 'unavailable' } }, 503)), null)).toBe('unreachable')
    expect(await readResults(src(json({}, 500)), null)).toBe('unreachable')
    expect(await readResults(src(new Response('not json')), null)).toBe('unreachable')
    expect(await readResults(src(new Error('offline')), null)).toBe('unreachable')
  })
})

describe('match days', () => {
  it('are Tuesdays and Thursdays', () => {
    expect(isMatchDay('2026-12-01')).toBe(true)
    expect(isMatchDay('2026-12-03')).toBe(true)
    expect(isMatchDay('2026-12-05')).toBe(false)
    expect(matchDayBefore('2026-12-03')).toBe('2026-12-01')
    expect(matchDayBefore('2026-12-01')).toBe('2026-11-26')
    expect(matchDayAfter('2026-12-03')).toBe('2026-12-08')
    expect(matchDayAfter('2026-12-05')).toBe('2026-12-08')
  })

  it('the recent ones end today when today is one, or the last one before', () => {
    expect(recentMatchDays('2026-12-05', 3)).toEqual(['2026-11-26', '2026-12-01', '2026-12-03'])
    expect(recentMatchDays('2026-12-03', 2)).toEqual(['2026-12-01', '2026-12-03'])
  })

  it('are named with their weekday', () => {
    expect(matchDayName('2026-12-03')).toBe('12 月 3 日 周四')
  })
})

describe('a match as replay steps', () => {
  it('a start, every kick, an end', () => {
    const f = shootoutFrames(plain)
    expect(f).toHaveLength(plain.kicks.length + 2)
    expect(f[0]).toMatchObject({ kind: 'start', goalsA: 0, goalsB: 0, kick: null })
    expect(f.at(-1)).toMatchObject({ kind: 'end', goalsA: 3, goalsB: 2 })
    expect(f.slice(1, -1).every((x) => x.kind === 'kick')).toBe(true)
  })

  it('adds up the score kick by kick', () => {
    const f = shootoutFrames(plain)
    expect(f.map((x) => `${x.goalsA}:${x.goalsB}`)).toEqual(['0:0', '1:0', '1:1', '1:2', '2:2', '3:2', '3:2', '3:2', '3:2', '3:2', '3:2', '3:2'])
  })

  it('says who shot where, where the keeper dived, in or saved, and the score', () => {
    const f = shootoutFrames(plain)
    expect(f[1].label).toBe('第 1 轮罚球：阿杰家的小鱼（#0012）罚球，射向左边；莉莉家的豆豆（#0034）扑向右边，进了。比分 阿杰家的小鱼 1:0 莉莉家的豆豆。')
    expect(f[7].label).toContain('扑向左边，扑出')
    expect(f[0].label).toContain('第 1 轮罚球由阿杰家的小鱼（#0012）先罚')
    // The parts for the eye say the same as the sentence.
    expect(f[1].label.startsWith(captionText(plain, f[1].caption))).toBe(true)
    expect(f[1].caption).toContainEqual({ who: 'a' })
    expect(f[1].caption).toContainEqual({ side: 'L' })
    expect(f[1].caption).toContainEqual({ goal: true })
  })

  it('marks the extra rounds from the sixth on, and never says sudden death', () => {
    const f = shootoutFrames(extra)
    expect(f.filter((x) => x.kind === 'kick' && x.extra).map((x) => x.round)).toEqual([6, 6, 7, 7])
    expect(f.find((x) => x.round === 6)!.label).toContain('第 6 轮罚球（加赛）')
    expect(roundName(5)).toBe('第 5 轮罚球')
    expect(roundName(7)).toBe('第 7 轮罚球（加赛）')
    expect(kickRoundName(7, { extra: false })).toBe('第 7 轮罚球')
    expect(wentToExtraRounds(extra)).toBe(true)
    expect(wentToExtraRounds(plain)).toBe(false)
    for (const m of [plain, extra, coin]) for (const x of shootoutFrames(m)) expect(x.label).not.toMatch(/突然死亡|sudden/i)
  })

  it('ends with who won, and how', () => {
    expect(endText(plain)).toBe('阿杰家的小鱼赢，3:2')
    expect(endText(extra)).toBe('阿杰家的小鱼赢，3:4，在加赛里分出胜负')
    expect(endText(coin)).toBe('10:10 踢平，加赛后还是平，抛硬币决定莉莉家的豆豆赢')
    expect(shootoutFrames(coin).at(-1)!.label).toBe('比赛结束：10:10 踢平，加赛后还是平，抛硬币决定莉莉家的豆豆赢。')
    expect(shootoutFrames(coin).at(-1)!.caption).toContainEqual({ who: 'a' })
    expect([howDecided(coin), howDecided(extra), howDecided(plain)]).toEqual(['踢平后抛硬币决定', '加赛分出胜负', null])
  })

  // A day's pairings are 场, a match's rounds of penalties 轮罚球: a bare 第 N 轮 would be either.
  it('never says a bare 第 N 轮: the pairings are 第 N 场, the rounds of penalties 第 N 轮罚球', () => {
    expect(pairingName(2)).toBe('第 2 场')
    const bare = /第\s*\d+\s*轮(?!罚球)/
    for (const m of [plain, extra, coin])
      for (const x of shootoutFrames(m)) {
        expect(x.label).not.toMatch(bare)
        expect(captionText(m, x.caption)).not.toMatch(bare)
      }
  })
})

describe('looking for a student', () => {
  it('has a number for a named student only', () => {
    expect(playerNumber(fish)).toBe('#0012')
    expect([playerNumber(anon), playerNumber(sparring)]).toEqual([null, null])
  })

  it('finds by a part of the name, or by the number however it is written', () => {
    expect(playerQuery('  ')).toBeNull()
    for (const raw of ['12', '0012', '#0012', '＃12']) expect(playerFound(fish, playerQuery(raw)!), raw).toBe(true)
    expect(playerFound(bean, playerQuery('12')!)).toBe(false)
    expect(playerFound(bean, playerQuery('豆豆')!)).toBe(true)
    expect(playerFound(fish, playerQuery('豆豆')!)).toBe(false)
    // Not the sparring partner, even by its name.
    expect(playerFound(sparring, playerQuery('陪练')!)).toBe(false)
  })
})
