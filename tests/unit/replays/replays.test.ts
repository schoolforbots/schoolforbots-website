// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseChildren } from '../../../src/lib/parent/account'
import {
  anonNumber,
  chooseChild,
  parseClassReplay,
  parseGameRecord,
  parsePage,
  parseGameSummary,
  parseSession,
  personName,
  readClassList,
  readClassReplay,
  readGameList,
  readGameRecord,
  replaysHref,
  wantedFrom,
} from '../../../src/lib/replays/replays'
import { classSteps, drawClassStep, eventLabel, momentOf, rosterAt, sessionMeta, sessionTitle } from '../../../src/lib/replays/class-replay'
import { actionLabel, drawGameStep, endLabel, gameLine, gameSteps, seatPlaces, sortCards, tableAt } from '../../../src/lib/replays/doudizhu-replay'
import { classItem, gameItem, listBody, signedOutBody, EMPTY, SIGNED_OUT } from '../../../src/lib/replays/replays-mount'
import { stepGap } from '../../../src/lib/ui/replay'
import { classReplay, children, gameRecord, games, session, study } from './fixtures'

const text = (n: Element) => n.textContent?.replace(/\s+/g, ' ').trim()
const now = new Date('2026-12-05T04:00:00Z')

describe("a parent's students", () => {
  it('reads them from /v1/parent/me, leaving out what cannot be read', () => {
    expect(parseChildren([...children, { studentId: 'x', displayName: '?' }, null])).toEqual([
      { studentId: 12, displayName: '莉莉家的豆豆', division: 'primary', divisionName: '小学部', status: 'active' },
      { studentId: 37, displayName: '阿杰家的小鱼', division: 'junior', divisionName: '初中部', status: 'active' },
    ])
    // A school before the list.
    expect(parseChildren(undefined)).toEqual([])
  })

  it('shows the one the address names when they are the parent’s, or else the first', () => {
    const kids = parseChildren(children)
    expect(chooseChild(kids, 37)?.studentId).toBe(37)
    expect(chooseChild(kids, 99)?.studentId).toBe(12)
    expect(chooseChild(kids, null)?.studentId).toBe(12)
    expect(chooseChild([], 12)).toBeNull()
  })
})

describe('the address', () => {
  it('names the student, the kind, and one replay', () => {
    expect(wantedFrom('?student=37&kind=doudizhu')).toEqual({ student: 37, kind: 'doudizhu', session: null, game: null })
    expect(wantedFrom('')).toEqual({ student: null, kind: 'class', session: null, game: null })
    expect(wantedFrom('?student=12&session=500')).toEqual({ student: 12, kind: 'class', session: 500, game: null })
    expect(wantedFrom('?student=12&game=2042&kind=class')).toMatchObject({ kind: 'doudizhu', game: 2042, session: null })
    // Not a number, or not a positive one: as if not there.
    expect(wantedFrom('?student=abc&session=-1&kind=chess')).toEqual({ student: null, kind: 'class', session: null, game: null })
  })

  it('is written back the same way', () => {
    expect(replaysHref({ student: 12, kind: 'class' })).toBe('/replays/?student=12')
    expect(replaysHref({ student: 12, kind: 'doudizhu' })).toBe('/replays/?student=12&kind=doudizhu')
    expect(replaysHref({ student: 12, session: 500 })).toBe('/replays/?student=12&session=500')
    expect(replaysHref({ student: 12, game: 2042 })).toBe('/replays/?student=12&game=2042')
    expect(replaysHref({ student: null })).toBe('/replays/')
  })
})

describe('anonymous classmates', () => {
  it('are told apart by the number in their anonId; the named by their own name', () => {
    expect(anonNumber('anon-2')).toBe(2)
    expect(anonNumber(null)).toBeNull()
    expect(personName({ studentId: null, anonId: 'anon-2', displayName: '匿名同学' })).toBe('匿名同学 2')
    expect(personName({ studentId: null, anonId: null, displayName: '匿名同学' })).toBe('匿名同学')
    expect(personName({ studentId: 12, anonId: 'anon-9', displayName: '莉莉家的豆豆' })).toBe('莉莉家的豆豆')
  })
})

describe('reading', () => {
  const src = (status: number, body: unknown, seen: { url?: string; init?: RequestInit } = {}) => ({
    api: 'https://api.test',
    timeoutMs: 1000,
    fetch: (async (url: RequestInfo | URL, init?: RequestInit) => {
      seen.url = String(url)
      seen.init = init
      return new Response(JSON.stringify(body), { status })
    }) as typeof fetch,
  })

  it('asks with the cookie, for the student and the page', async () => {
    const seen: { url?: string; init?: RequestInit } = {}
    const read = await readClassList(src(200, { sessions: [session, { bad: 1 }], nextBefore: 480 }, seen), 12, 500)
    expect(seen.url).toBe('https://api.test/v1/parent/replays/classes?studentId=12&before=500')
    expect(seen.init?.credentials).toBe('include')
    expect(read.kind === 'ok' && read.value.items.map((s) => s.sessionId)).toEqual([500])
    expect(read.kind === 'ok' && read.value.nextBefore).toBe(480)
    await readGameRecord(src(200, gameRecord(), seen), 37, 2042)
    expect(seen.url).toBe('https://api.test/v1/parent/replays/doudizhu/2042?studentId=37')
  })

  it('tells signed out, not found and unreachable apart; an empty list is not an error', async () => {
    expect(await readGameList(src(401, { error: { code: 'not_logged_in' } }), 12)).toEqual({ kind: 'signed-out' })
    expect(await readClassReplay(src(404, { error: { code: 'not_found' } }), 12, 9)).toEqual({ kind: 'not-found' })
    expect(await readClassReplay(src(400, { error: { code: 'invalid_request' } }), 12, 9)).toEqual({ kind: 'not-found' })
    expect(await readGameList(src(503, {}), 12)).toEqual({ kind: 'unreachable' })
    expect(await readGameList(src(200, { nope: true }), 12)).toEqual({ kind: 'unreachable' })
    const down = { api: 'https://api.test', timeoutMs: 1000, fetch: (async () => Promise.reject(new TypeError('network'))) as typeof fetch }
    expect(await readGameRecord(down, 12, 1)).toEqual({ kind: 'unreachable' })
    expect(await readGameList(src(200, { games: [], nextBefore: null }), 12)).toEqual({ kind: 'ok', value: { items: [], nextBefore: null } })
  })
})

describe('the lists', () => {
  it('a class: what was taught, when and where, a link to its replay', () => {
    const li = classItem(parseSession(session)!, 12, now)
    const a = li.querySelector('a')!
    expect(a.getAttribute('href')).toBe('/replays/?student=12&session=500')
    expect(text(li.querySelector('.rp-title')!)).toBe('科学：为什么秋天叶子会变黄')
    expect(text(li.querySelector('.rp-meta')!)).toBe('12月4日 周五 · 下午班 · 小学部 · 小学部下午班 1 班 · 15:00–15:30')
    expect(text(classItem(parseSession(study)!, 12, now).querySelector('.rp-title')!)).toBe('自习')
  })

  it('a game: when, the student’s side and result, the score', () => {
    const [lost, won, none] = games.map((g) => gameItem(parseGameSummary(g)!, 12, now))
    expect(lost.querySelector('a')!.getAttribute('href')).toBe('/replays/?student=12&game=2042')
    expect(text(lost.querySelector('.rp-title')!)).toBe('地主 · 输了')
    expect(text(lost.querySelector('.rp-score')!)).toBe('-12 分')
    expect(text(lost.querySelector('.rp-meta')!)).toBe('12月4日 20:04 · 倍数 ×2')
    expect(text(won.querySelector('.rp-title')!)).toBe('农民 · 赢了')
    expect(text(won.querySelector('.rp-meta')!)).toContain('不计排名')
    expect(won.dataset.won).toBe('true')
    expect(text(none.querySelector('.rp-title')!)).toBe('没当上地主 · 没打成')
    expect(gameLine(parseGameSummary(games[2])!).won).toBeNull()
  })

  it('says so when there is nothing, or it cannot be read', () => {
    const empty = parsePage({ sessions: [], nextBefore: null }, 'sessions', parseSession)!
    expect(text(listBody('class', { kind: 'ok', value: empty }, 12))).toBe(EMPTY.class)
    expect(text(listBody('doudizhu', { kind: 'ok', value: { items: [], nextBefore: null } }, 12))).toBe('还没有打过斗地主。')
    expect(listBody('class', { kind: 'unreachable' }, 12).classList.contains('ui-notice')).toBe(true)
    const list = listBody('class', { kind: 'ok', value: parsePage({ sessions: [session, study], nextBefore: null }, 'sessions', parseSession)! }, 12)
    expect(list.querySelectorAll('a[data-open]').length).toBe(2)
  })

  it('signed out: the sentence and the way to sign in, coming back here', () => {
    const gate = signedOutBody('/replays/?student=12')
    expect(text(gate.querySelector('.ui-notice')!)).toBe(SIGNED_OUT)
    expect(gate.querySelector('a.ui-button')!.getAttribute('href')).toBe('/login/?next=%2Freplays%2F%3Fstudent%3D12')
  })
})

describe("a class's replay", () => {
  const r = parseClassReplay(classReplay)!

  it('reads every event it knows, in order, the unknown left out', () => {
    expect(r.events.map((e) => e.event.kind)).toEqual(['roster', 'intros', 'teacher', 'segment', 'called_on', 'answer', 'called_on', 'qa', 'rename', 'roster', 'dismissal'])
    // The anonymous wear no look, whatever was sent.
    const roster = r.events[0].event
    expect(roster.kind === 'roster' && roster.joined[1]).toMatchObject({ studentId: null, anonId: 'anon-1', aiType: null, avatar: null })
  })

  it('a step an event, at its offset; the minutes before the start played from the top', () => {
    const steps = classSteps(r)
    expect(steps.map((s) => s.label)).toEqual([
      '莉莉家的豆豆、匿名同学 1 进了教室',
      '新同学的自我介绍：匿名同学 1',
      '老师：同学们好！',
      '第 1 段：叶绿素分解。 黄色显露。',
      '老师点名 莉莉家的豆豆 回答复习题',
      '莉莉家的豆豆：因为叶绿素分解了。',
      '老师点名 匿名同学 1 回答拓展题',
      '老师答疑：常绿树为什么不变黄？',
      '匿名同学 1 改了名字',
      '匿名同学 1 离开了教室',
      '下课了',
    ])
    expect(steps[0].at).toBe(-600_000)
    // A long gap is cut down by the player.
    expect(stepGap(steps, 0)).toBe(3000)
    expect(stepGap(steps, 2)).toBe(3000)
  })

  it('says the time of each step, and whether the class had begun', () => {
    expect(momentOf(r, r.events[0])).toEqual({ clock: '14:50', phase: '开门了，还没上课' })
    expect(momentOf(r, r.events[3])).toEqual({ clock: '15:00', phase: '上课中' })
    expect(momentOf(r, r.events[10]).phase).toBe('下课')
  })

  it('knows who is in the room at each step', () => {
    expect(rosterAt(r.events, 0).inRoom.map((p) => p.anonId ?? p.studentId)).toEqual([12, 'anon-1'])
    expect(rosterAt(r.events, 9).inRoom.map((p) => p.studentId)).toEqual([12])
  })

  it('says the session’s heading', () => {
    expect(sessionTitle(r)).toBe('科学：为什么秋天叶子会变黄')
    expect(sessionMeta(r, now)).toBe('12月4日 周五 · 下午班 · 小学部 · 小学部下午班 1 班')
    expect(eventLabel({ kind: 'rename', who: { studentId: 19, anonId: null, displayName: '新名' }, oldName: '旧名', newName: '新名' })).toBe('旧名 改名叫 新名')
  })

  it('draws the record up to the step, marks it and the own student, and cuts it back when going back', () => {
    const stage = document.createElement('div')
    drawClassStep(stage, r, 12, 5, { instant: true, playing: false })
    const items = stage.querySelectorAll('.cr-log > li')
    expect(items.length).toBe(6)
    expect(items[5].hasAttribute('data-current')).toBe(true)
    expect(stage.querySelectorAll('[data-current]').length).toBe(1)
    expect(items[5].hasAttribute('data-own')).toBe(true)
    expect(text(items[5].querySelector('.rp-name')!)).toBe('莉莉家的豆豆自家孩子')
    expect(text(items[3])).toContain('第 1 段')
    expect(text(stage.querySelector('.cr-clock')!)).toBe('15:02')
    expect(text(stage.querySelector('.cr-room-count')!)).toBe('教室里 2 位同学')
    // The own student's face first among the faces, in their own look.
    const face = stage.querySelector<HTMLElement>('.cr-room-faces .rp-avatar')!
    expect(face.hasAttribute('data-own')).toBe(true)
    expect(face.querySelector('img')!.getAttribute('src')).toContain('/school-assets/')
    drawClassStep(stage, r, 12, 2, { instant: true, playing: false })
    expect(stage.querySelectorAll('.cr-log > li').length).toBe(3)
    // The answered question: who asked, how many more, the teacher's answer.
    drawClassStep(stage, r, 12, 7, { instant: true, playing: false })
    const qa = stage.querySelectorAll('.cr-log > li')[7]
    expect(text(qa.querySelector('.cr-asker')!)).toBe('匿名同学 2 问：')
    expect(text(qa.querySelector('.cr-more')!)).toBe('还有 1 个同类的问题')
    expect(text(qa.querySelector('.cr-answer')!)).toBe('老师因为有蜡质。')
  })
})

describe("a Dou Dizhu game's replay", () => {
  const r = parseGameRecord(gameRecord())!

  it('reads the record; a step that cannot be read spoils the whole', () => {
    expect(r.seats.map((s) => [s.studentId, s.anonId, s.bot])).toEqual([
      [12, null, false],
      [null, 'anon-1', false],
      [null, null, true],
    ])
    const bad = gameRecord()
    bad.actions.push({ turn: 12, seat: 5, action: 'pass', auto: null, at: null } as never)
    expect(parseGameRecord(bad)).toBeNull()
  })

  it('a step the deal, each action, the landlord taking the bottom after the last bid, and the end', () => {
    const steps = gameSteps(r, 12)
    expect(steps.map((s) => s.label)).toEqual([
      '发牌：每家 17 张，留 3 张底牌',
      '匿名同学 1 不叫',
      '陪练小白 叫 2 分',
      '莉莉家的豆豆 叫 3 分',
      '莉莉家的豆豆 当地主，拿走底牌 3 10 大王',
      '莉莉家的豆豆 出 顺子：3 4 5 6 7 8 9 10 J Q K A',
      '匿名同学 1 不出',
      '陪练小白 不出',
      '莉莉家的豆豆 出 对子：3 3',
      '匿名同学 1 出 对子：4 4（超时，自动）',
      '陪练小白 不出',
      '莉莉家的豆豆 不出',
      '匿名同学 1 出 单张：5',
      '农民赢了；莉莉家的豆豆输了，-12 分',
    ])
    // Played at the real pace (the steps 9 seconds apart, the deal at the start).
    expect(stepGap(steps, 1)).toBe(3000)
    expect(stepGap(steps, 0)).toBe(3000)
  })

  it('an old game without the time of each step: played a step every so often', () => {
    const old = parseGameRecord(gameRecord(false))!
    const steps = gameSteps(old, 12)
    expect(steps.every((s) => s.at === null)).toBe(true)
    expect(stepGap(steps, 3, { fixedMs: 1400 })).toBe(1400)
  })

  it('keeps the table: hands less what was played, the landlord’s with the bottom, a new round clearing what was said', () => {
    const steps = gameSteps(r, 12)
    const afterBids = tableAt(r, steps, 3)
    expect(afterBids.phase).toBe('bid')
    expect(afterBids.landlord).toBeNull()
    expect(afterBids.said.map((s) => s && s.kind === 'bid' && s.bid)).toEqual([3, 0, 2])
    const landlord = tableAt(r, steps, 4)
    expect(landlord.landlord).toBe(0)
    expect(landlord.hands[0].length).toBe(20)
    expect(landlord.bottomShown).toBe(true)
    const pair = tableAt(r, steps, 9)
    expect(pair.hands[0]).toEqual(['大王', '小王', '2', '2', '10', '9'])
    expect(sortCards(['3', '大王', '10', 'J'])).toEqual(['大王', 'J', '10', '3'])
    expect(pair.hands[1].length).toBe(15)
    expect(pair.lead).toMatchObject({ seat: 1, cards: ['4', '4'] })
    // The one who played last plays again: a new round, the others' passes cleared.
    const again = tableAt(r, steps, 12)
    expect(again.said).toEqual([null, { kind: 'play', name: '单张', cards: ['5'] }, null])
    // The end: the hands the school says were left.
    const end = tableAt(r, steps, 13)
    expect(end.phase).toBe('end')
    expect(end.hands[1]).toEqual(['5'])
  })

  it('draws the own student at the bottom, marked, the landlord marked, and at the end who won', () => {
    expect(seatPlaces(r, 12)).toEqual({ 0: 'bottom', 1: 'right', 2: 'left' })
    expect(seatPlaces(r, 99)).toEqual({ 0: 'bottom', 1: 'right', 2: 'left' })
    const steps = gameSteps(r, 12)
    const stage = document.createElement('div')
    drawGameStep(stage, r, steps, 12, 9, { instant: true, playing: false })
    const bottom = stage.querySelector('.ddz-seat[data-place="bottom"]')!
    expect(bottom.hasAttribute('data-own')).toBe(true)
    expect(text(bottom.querySelector('.ddz-marks')!)).toContain('地主')
    expect(stage.querySelector('.ddz-seat[data-turn]')!.getAttribute('data-place')).toBe('right')
    expect(text(stage.querySelector('.ddz-now')!)).toBe('匿名同学 1 出 对子')
    expect([...stage.querySelectorAll('.ddz-play > .ddz-cards .ddz-card')].map(text)).toEqual(['4', '4'])
    expect(text(stage.querySelector('.ddz-seat[data-place="left"] .ddz-marks')!)).toContain('陪练')
    drawGameStep(stage, r, steps, 12, 13, { instant: true, playing: false })
    expect(text(stage.querySelector('.ddz-end-title')!)).toBe('农民赢了')
    expect([...stage.querySelectorAll('.ddz-score')].map((li) => text(li.querySelector('.ddz-score-num')!))).toEqual(['-12 分', '+6 分', '+6 分'])
    expect(text(stage.querySelector('.ddz-end-how')!)).toBe('叫了 3 分，倍数 ×2，翻倍：炸弹')
    expect(stage.querySelector('.ddz-card[data-joker="big"]')).not.toBeNull()
  })

  it('a game nobody bid for ends with no landlord', () => {
    const g = gameRecord()
    g.actions = g.actions.slice(0, 2).concat([{ turn: 3, seat: 0, action: 'bid', bid: 0, auto: 'timeout', at: null } as never])
    g.actions[1] = { ...g.actions[1], bid: 0 } as never
    g.result = { ...g.result, outcome: 'no_landlord', landlord: null as never, scores: [0, 0, 0] }
    const nobody = parseGameRecord(g)!
    const steps = gameSteps(nobody, 12)
    expect(steps.some((s) => s.kind === 'landlord')).toBe(false)
    expect(endLabel(nobody, 12)).toBe('没人叫地主，这局没打')
    expect(actionLabel(nobody.actions[2], nobody.seats)).toBe('莉莉家的豆豆 不叫（超时，自动）')
  })
})
