import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import {
  isMatchDay,
  matchDayAfter,
  matchDayBefore,
  matchDayName,
  parseResults,
  readResults,
  howDecided,
  endTitle,
  isDraw,
  kickRoundName,
  pairingName,
  playerFound,
  playerName,
  playerText,
  playerQuery,
  recentMatchDays,
  recordText,
  wentToExtraRounds,
} from '../../../src/lib/playground/playground'
import { BOTH_MIDDLE_NOTE, captionText, endText, PHASE_MS, roundName, SHOOTOUT_TIMING, shootoutFrames, stepMs } from '../../../src/lib/playground/shootout'
import { stepGap } from '../../../src/lib/ui/replay'
import { anon, bean, day, draw, extra, fish, kicks, plain, sparring } from './fixtures'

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

  it('reads a draw: no winner, decided by nothing; a winner with draw, or no winner without it, is not a match', () => {
    const parsed = parseResults(JSON.parse(JSON.stringify(day)))!
    expect(parsed.matches[2]).toMatchObject({ winner: null, decidedBy: 'draw', goalsA: 10, goalsB: 10 })
    expect(isDraw(parsed.matches[2])).toBe(true)
    expect(isDraw(parsed.matches[0])).toBe(false)
    const raw = JSON.parse(JSON.stringify(day))
    raw.matches[0].decidedBy = 'draw'
    raw.matches[1].winner = null
    expect(parseResults(raw)!.matches.map((m) => m.id)).toEqual([103])
  })

  it('reads the standings’ draws and points', () => {
    expect(parseResults(JSON.parse(JSON.stringify(day)))!.standings.map((s) => [s.rank, s.wins, s.draws, s.losses, s.points])).toEqual([
      [1, 2, 0, 0, 6],
      [2, 0, 1, 1, 1],
      [2, 0, 1, 0, 1],
    ])
  })

  // A school before draws: a level match settled another way (its own word in decidedBy, a winner named), and standings
  // with neither draws nor points.
  it('reads a school before draws as before: a level match won by the winner it names, no draws, points from the wins', () => {
    const raw = JSON.parse(JSON.stringify(day))
    Object.assign(raw.matches[2], { winner: 'a', decidedBy: 'coin' })
    for (const s of raw.standings) {
      delete s.draws
      delete s.points
    }
    raw.standings[1].wins = 1
    const parsed = parseResults(raw)!
    const level = parsed.matches[2]
    expect(level).toMatchObject({ winner: 'a', decidedBy: 'kicks' })
    expect(endTitle(level)).toBe('莉莉家的豆豆 #0034赢了')
    expect(endText(level)).toBe('莉莉家的豆豆 #0034赢，10:10，加赛后判定胜负')
    expect(howDecided(level)).toBe('加赛后判定胜负')
    expect(parsed.standings.map((s) => [s.draws, s.points])).toEqual([
      [0, 6],
      [0, 3],
      [0, 0],
    ])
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
    // In a browser that 404 of the old address, without the cross-origin headers, fails: still a day not played.
    const blocked = { ...notPlayed, fetch: vi.fn().mockResolvedValueOnce(json({ error: { code: 'not_found' } }, 404)).mockRejectedValueOnce(new TypeError('Failed to fetch')) }
    expect(await readResults(blocked, '2026-12-15')).toBe('none')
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
    expect(f[1].label).toBe('第 1 轮罚球：阿杰家的小鱼 #0012罚球，射向左边；莉莉家的豆豆 #0034扑向右边，进了。比分 阿杰家的小鱼 1:0 莉莉家的豆豆。')
    expect(f[7].label).toContain('扑向左边，扑出')
    expect(f[0].label).toBe('阿杰家的小鱼 #0012对莉莉家的豆豆 #0034，比分 0:0。')
    // The parts for the eye say the same as the sentence.
    expect(f[1].label.startsWith(captionText(plain, f[1].caption))).toBe(true)
    expect(f[1].caption).toContainEqual({ who: 'a' })
    expect(f[1].caption).toContainEqual({ side: 'L', after: 'shot' })
    expect(f[1].caption).toContainEqual({ goal: true, after: 'result' })
  })

  it('says who plays whom and 0:0 before the first kick, and the round and who shoots and who keeps only at the first kick', () => {
    for (const m of [plain, extra, draw]) {
      const [start, first] = shootoutFrames(m)
      const startWords = captionText(m, start.caption)
      expect(startWords).toContain('比分 0:0')
      // Not the round, nor who shoots first: the first kick says that.
      for (const said of [start.label, startWords]) expect(said).not.toMatch(/第 1 轮|先罚|罚球|守门/)
      expect(first.label).toMatch(/^第 1 轮罚球：/)
      expect(first.label).not.toMatch(/对|0:0。|先罚/)
      // No sentence said twice, one step after the other.
      const sentences = (l: string) => l.split('。').filter(Boolean)
      for (const x of sentences(start.label)) expect(sentences(first.label)).not.toContain(x)
    }
  })

  it('says when both went down the middle, in or saved, so an in does not look like a mistake', () => {
    for (const goal of [true, false]) {
      const ks = kicks(5, () => true)
      ks[2] = { ...ks[2], shot: 'M', dive: 'M', goal }
      const m = { ...plain, kicks: ks, goalsA: ks.filter((x) => x.goal && x.shooter === 'a').length, goalsB: ks.filter((x) => x.goal && x.shooter === 'b').length }
      const f = shootoutFrames(m)[3]
      expect(f.caption.at(-1)).toEqual({ text: BOTH_MIDDLE_NOTE, after: 'result' })
      expect(f.label).toContain(`${goal ? '进了' : '扑出'}${BOTH_MIDDLE_NOTE}。`)
      expect(f.said!.result.group).toBe(goal ? 'bothMiddle.goal' : 'bothMiddle.saved')
      // Only then.
      expect(shootoutFrames(m)[2].label).not.toContain(BOTH_MIDDLE_NOTE)
    }
  })

  it('plays each kick in phases: ready, run-up and shot, the dive half a beat after, then the result', () => {
    const f = shootoutFrames(plain)
    const order = f[2].phases.map((p) => p.phase)
    expect(order).toEqual(['walk', 'ready', 'runup', 'shot', 'dive', 'result'])
    const at = Object.fromEntries(f[2].phases.map((p) => [p.phase, p.at]))
    // A moment to get ready (and read a line), once the two are in their places.
    expect(at.runup - at.ready).toBeGreaterThanOrEqual(1500)
    expect(at.runup - at.ready).toBeLessThanOrEqual(2000)
    // The dive after the shot, but before the ball is there.
    expect(at.dive - at.shot).toBeGreaterThan(0)
    expect(at.dive - at.shot).toBeLessThan(400)
    // The result stays long enough to read, a line with it.
    expect(stepMs('kick') - at.result).toBeGreaterThanOrEqual(1500)
    expect(stepMs('kick') - at.result).toBeLessThanOrEqual(2500)
    // A kick takes 4.5 to 6 seconds at 1×.
    expect(stepMs('kick')).toBeGreaterThanOrEqual(4500)
    expect(stepMs('kick')).toBeLessThanOrEqual(6000)
    // The players come on before the first kick; the first kick goes on from there, no walk; the end has no phases.
    expect(f[0].phases.map((p) => p.phase)).toEqual(['walk', 'ready'])
    expect(f[1].phases.map((p) => p.phase)).toEqual(['ready', 'runup', 'shot', 'dive', 'result'])
    expect(stepMs('kick', false, true)).toBe(stepMs('kick') - PHASE_MS.walk)
    expect(f.at(-1)!.phases).toEqual([])
  })

  it('times each step by its phases, so the replay waits for the whole kick and no more', () => {
    const f = shootoutFrames(extra)
    for (let i = 0; i < f.length - 1; i++) expect(stepGap(f, i, SHOOTOUT_TIMING)).toBe(stepMs(f[i].kind, f[i].firstExtra, i === 1))
  })

  it('changes sides when the other one shoots, and keeps the score of before the kick for its run-up', () => {
    const f = shootoutFrames(plain)
    // Side A stands behind the ball before the first kick; the two change places whenever the other side shoots.
    const shooters = plain.kicks.map((k) => k.shooter)
    expect(f.slice(1, -1).map((x) => x.swap)).toEqual(shooters.map((s, i) => s !== (i === 0 ? 'a' : shooters[i - 1])))
    expect(f[1].swap).toBe(false)
    expect(f[2].swap).toBe(true)
    expect(f[2].before).toEqual({ a: 1, b: 0 })
    expect([f[2].goalsA, f[2].goalsB]).toEqual([1, 1])
  })

  it('puts a 加赛 card before the first kick of the extra rounds, and only that one', () => {
    const f = shootoutFrames(extra)
    expect(f.filter((x) => x.firstExtra).map((x) => [x.round, x.kick!.shooter])).toEqual([[6, extra.kicks.find((k) => k.round === 6)!.shooter]])
    const first = f.find((x) => x.firstExtra)!
    expect(first.phases[0]).toEqual({ phase: 'extra', at: 0 })
    expect(stepMs('kick', true) - stepMs('kick')).toBe(PHASE_MS.extra)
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
    for (const m of [plain, extra, draw]) for (const x of shootoutFrames(m)) expect(x.label).not.toMatch(/突然死亡|sudden/i)
  })

  it('ends with who won, and how; or a draw', () => {
    expect(endText(plain)).toBe('阿杰家的小鱼 #0012赢，3:2')
    expect(endText(extra)).toBe('阿杰家的小鱼 #0012赢，3:4，在加赛里分出胜负')
    expect([endTitle(plain), endTitle(extra), endTitle(draw)]).toEqual(['阿杰家的小鱼 #0012赢了', '阿杰家的小鱼 #0012赢了', '平局'])
    expect(endText(draw)).toBe('踢满 10 轮罚球还是 10:10，平局')
    expect(shootoutFrames(draw).at(-1)!.label).toBe('比赛结束：踢满 10 轮罚球还是 10:10，平局。')
    expect(shootoutFrames(draw).at(-1)!.caption.some((p) => 'who' in p)).toBe(false)
    expect([howDecided(draw), howDecided(extra), howDecided(plain)]).toEqual(['加赛后还是平', '加赛分出胜负', null])
    // A 4:4 draw, as the school gives it.
    const fours = { ...draw, kicks: kicks(10, (r) => r <= 4), goalsA: 4, goalsB: 4 }
    expect(endText(fours)).toBe('踢满 10 轮罚球还是 4:4，平局')
  })

  it('says a student’s day in short: the points, then the counts that are not 0', () => {
    expect(recordText({ points: 7, wins: 2, draws: 1, losses: 0 })).toBe('7 分 · 2 胜 1 平')
    expect(recordText({ points: 4, wins: 1, draws: 1, losses: 1 })).toBe('4 分 · 1 胜 1 平 1 负')
    expect(recordText({ points: 0, wins: 0, draws: 0, losses: 3 })).toBe('0 分 · 3 负')
    expect(recordText({ points: 0, wins: 0, draws: 0, losses: 0 })).toBe('0 分')
  })

  // A day's pairings are 场, a match's rounds of penalties 轮罚球: a bare 第 N 轮 would be either.
  it('never says a bare 第 N 轮: the pairings are 第 N 场, the rounds of penalties 第 N 轮罚球', () => {
    expect(pairingName(2)).toBe('第 2 场')
    const bare = /第\s*\d+\s*轮(?!罚球)/
    for (const m of [plain, extra, draw])
      for (const x of shootoutFrames(m)) {
        expect(x.label).not.toMatch(bare)
        expect(captionText(m, x.caption)).not.toMatch(bare)
      }
  })
})

describe('looking for a student', () => {
  it('has a number for a named student only: not the anonymous, one who has left or the sparring partner', () => {
    expect(playerName(fish)).toEqual({ name: fish.displayName, studentId: 12, anonymous: false })
    expect(playerText(fish)).toBe('阿杰家的小鱼 #0012')
    expect([playerText(anon), playerText(sparring)]).toEqual([anon.displayName, '陪练'])
    expect(playerText({ ...anon, displayName: '已离校的同学' })).toBe('已离校的同学')
    // The school's clubs put the number on the name already: it is said once.
    expect(playerText({ ...fish, displayName: '阿杰家的小鱼 #0012' })).toBe('阿杰家的小鱼 #0012')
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

// A match still level after the extra rounds is a draw: the site never says a coin or lots settled one.
describe('the words of the site', () => {
  it('say nothing of a coin or of lots, anywhere under src/', () => {
    const root = fileURLToPath(new URL('../../../src/', import.meta.url))
    const files = (readdirSync(root, { recursive: true, encoding: 'utf8' }) as string[]).filter((f) => /\.(ts|astro|mdx?|css|json|mjs)$/.test(f))
    expect(files.length).toBeGreaterThan(50)
    for (const f of files) expect(readFileSync(root + f, 'utf8'), f).not.toMatch(/硬币|抛|抽签|coin/i)
  })
})
