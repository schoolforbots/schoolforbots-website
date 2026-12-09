// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseChildren } from '../../../src/lib/parent/account'
import {
  chooseChild,
  parseClassReplay,
  parseGameRecord,
  parsePage,
  parseGameSummary,
  parseSession,
  personKey,
  readClassList,
  readClassReplay,
  readGameList,
  readGameRecord,
  replaysHref,
  wantedFrom,
} from '../../../src/lib/replays/replays'
import { chapterAt, chapters, classmates, classSide, classSteps, drawClassStep, eventLabel, momentOf, roomAt, rosterAt, sessionMeta, sessionTitle } from '../../../src/lib/replays/class-replay'
import { actionLabel, drawGameStep, endLabel, gameLine, gameSteps, seatPlaces, sortCards, tableAt, type HeldCard } from '../../../src/lib/replays/doudizhu-replay'
import { classItem, classView, gameItem, gameView, listBody, signedOutBody, EMPTY, MORE, SIGNED_OUT } from '../../../src/lib/replays/replays-mount'
import { avatar, nameTag } from '../../../src/lib/replays/people'
import { stepGap } from '../../../src/lib/ui/replay'
import { DOUDOU, OLD1, OLD2, TIAOTIAO, XINGXING, classReplay, children, gameRecord, games, session, study } from './fixtures'

const text = (n: Element) => seen(n).textContent?.replace(/\s+/g, ' ').trim()
const now = new Date('2026-12-05T04:00:00Z')

// What the eye reads: a student name's sentence for screen readers left out.
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only, .ui-student-name .ui-tooltip').forEach((x) => x.remove())
  return c as unknown as T
}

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
    expect(wantedFrom('?student=37&kind=doudizhu')).toEqual({ student: 37, kind: 'doudizhu', session: null, game: null, match: null })
    expect(wantedFrom('')).toEqual({ student: null, kind: 'class', session: null, game: null, match: null })
    expect(wantedFrom('?student=12&session=500')).toEqual({ student: 12, kind: 'class', session: 500, game: null, match: null })
    expect(wantedFrom('?student=12&game=2042&kind=class')).toMatchObject({ kind: 'doudizhu', game: 2042, session: null })
    expect(wantedFrom('?student=12&kind=football')).toEqual({ student: 12, kind: 'football', session: null, game: null, match: null })
    expect(wantedFrom('?student=12&match=9100&game=2042')).toEqual({ student: 12, kind: 'football', session: null, game: null, match: 9100 })
    // Not a number, or not a positive one: as if not there.
    expect(wantedFrom('?student=abc&session=-1&match=0&kind=chess')).toEqual({ student: null, kind: 'class', session: null, game: null, match: null })
  })

  it('is written back the same way', () => {
    expect(replaysHref({ student: 12, kind: 'class' })).toBe('/replays/?student=12')
    expect(replaysHref({ student: 12, kind: 'doudizhu' })).toBe('/replays/?student=12&kind=doudizhu')
    expect(replaysHref({ student: 12, session: 500 })).toBe('/replays/?student=12&session=500')
    expect(replaysHref({ student: 12, game: 2042 })).toBe('/replays/?student=12&game=2042')
    expect(replaysHref({ student: 12, kind: 'football' })).toBe('/replays/?student=12&kind=football')
    expect(replaysHref({ student: 12, match: 9100 })).toBe('/replays/?student=12&match=9100')
    expect(replaysHref({ student: null })).toBe('/replays/')
  })
})

describe('classmates', () => {
  it('are shown by name and student number, in their own look', () => {
    const tag = nameTag(TIAOTIAO, 12)
    expect(text(tag.querySelector('.rp-name-text .ui-student-name__name')!)).toBe('阿杰家的跳跳')
    expect(text(tag.querySelector('.rp-name-text .ui-student-name__number')!)).toBe('#0026')
    expect(text(tag.querySelector('.rp-name-text')!)).toBe('阿杰家的跳跳#0026')
    expect(tag.hasAttribute('data-own')).toBe(false)
    const mine = nameTag(DOUDOU, 12)
    expect(text(mine)).toBe('莉莉家的豆豆#0012自家孩子')
    expect(mine.hasAttribute('data-own')).toBe(true)
    const face = avatar({ studentId: 26, aiType: 'gemini', avatar: { background: 'pink', border: 'white' } })
    expect(face.querySelector('img')!.getAttribute('src')).toContain('gemini')
  })

  it('from a school before named replays (no number, an anonId): the name sent, no number, the anonymous look, told apart', () => {
    const r = parseClassReplay({
      ...classReplay,
      events: [
        { ...classReplay.events[0], event: { kind: 'roster', joined: [{ ...OLD1, aiType: null, avatar: null }, { ...OLD2, aiType: null, avatar: null }], left: [] } },
        { ...classReplay.events[4], event: { kind: 'called_on', ...OLD2, questionKind: 'review' } },
      ],
    })!
    const steps = classSteps(r)
    expect(steps.map((s) => s.label)).toEqual(['匿名同学、匿名同学 进了教室', '老师点名 匿名同学 回答复习题'])
    // Two seats, not one: told apart by their anonId.
    expect(classmates(r, 12).map((c) => c.key)).toEqual(['a:anon-1', 'a:anon-2'])
    expect(personKey(OLD1)).not.toBe(personKey(OLD2))
    const tag = nameTag({ studentId: null, displayName: '匿名同学' }, 12)
    expect(text(tag)).toBe('匿名同学')
    expect(tag.querySelector('.rp-number')).toBeNull()
    const anon = avatar({ studentId: null, aiType: 'gemini', avatar: null }).querySelector('img')!.getAttribute('src')
    const named = avatar({ studentId: 26, aiType: 'gemini', avatar: null }).querySelector('img')!.getAttribute('src')
    expect(anon).not.toBe(named)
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
  it('a class: what was taught, when and where, one row that opens its replay', () => {
    const li = classItem(parseSession(session)!, 12, now)
    const a = li.querySelector('a')!
    expect(a.getAttribute('href')).toBe('/replays/?student=12&session=500')
    // The shared row link: the play mark at its end, no 看回放 written out, the whole sentence its name.
    expect(a.classList.contains('ui-row-link')).toBe(true)
    expect([...a.children].map((c) => c.className)).toEqual(['rp-main', 'ui-row-link__mark'])
    expect(a.textContent).not.toContain('看回放')
    expect(a.getAttribute('aria-label')).toBe('看回放：科学：为什么秋天叶子会变黄，12月4日 周五 · 下午班 · 小学部 · 小学部下午班 1 班 · 15:00–15:30')
    expect(text(li.querySelector('.rp-title')!)).toBe('科学：为什么秋天叶子会变黄')
    expect(text(li.querySelector('.rp-meta')!)).toBe('12月4日 周五 · 下午班 · 小学部 · 小学部下午班 1 班 · 15:00–15:30')
    expect(text(classItem(parseSession(study)!, 12, now).querySelector('.rp-title')!)).toBe('自习')
  })

  it('a game: when, the student’s side and result, the score', () => {
    const [lost, won, none] = games.map((g) => gameItem(parseGameSummary(g)!, 12, now))
    expect(lost.querySelector('a')!.getAttribute('href')).toBe('/replays/?student=12&game=2042')
    expect([...lost.querySelector('a')!.children].map((c) => c.className)).toEqual(['rp-main', 'rp-score', 'ui-row-link__mark'])
    expect(lost.querySelector('a')!.getAttribute('aria-label')).toBe('看回放：地主 · 输了，12月4日 20:04 · 倍数 ×2，和 阿杰家的跳跳 #0026、陪练小白（陪练） 同桌，-12 分')
    expect(won.querySelector('a')!.getAttribute('aria-label')).toBe(`看回放：农民 · 赢了，${text(won.querySelector('.rp-meta')!)}，${text(won.querySelector('.rp-score')!)}`)
    expect(text(lost.querySelector('.rp-title')!)).toBe('地主 · 输了')
    expect(text(lost.querySelector('.rp-score')!)).toBe('-12 分')
    expect(text(lost.querySelector('.rp-meta')!)).toBe('12月4日 20:04 · 倍数 ×2')
    expect(text(won.querySelector('.rp-title')!)).toBe('农民 · 赢了')
    expect(text(won.querySelector('.rp-meta')!)).toContain('不计排名')
    expect(won.dataset.won).toBe('true')
    expect(text(none.querySelector('.rp-title')!)).toBe('没当上地主 · 没打成')
    expect(gameLine(parseGameSummary(games[2])!).won).toBeNull()
  })

  it('a game: who else was at the table, with their avatars and numbers, a sparring bot marked; a school that does not say: nothing', () => {
    const [lost, won] = games.map((g) => gameItem(parseGameSummary(g)!, 12, now))
    const mates = lost.querySelector('.rp-with')!
    // The tag first, then the two of them, each a block of its own (side by side, or one under the other on a phone):
    // no words between them to break apart.
    expect(text(mates)).toBe('同桌阿杰家的跳跳#0026陪练小白陪练')
    expect(text(mates.firstElementChild!)).toBe('同桌')
    expect(mates.firstElementChild!.matches('.ui-badge.rp-with-tag')).toBe(true)
    const group = mates.querySelector('.rp-mates')!
    expect([...group.childNodes].every((n) => n instanceof HTMLElement && n.classList.contains('rp-mate'))).toBe(true)
    expect([...mates.childNodes].map((n) => (n as Element).className)).toEqual(['ui-badge rp-with-tag', 'rp-mates'])
    // The row's name still says it whole.
    expect(lost.querySelector('a')!.getAttribute('aria-label')).toContain('和 阿杰家的跳跳 #0026、陪练小白（陪练） 同桌')
    expect([...mates.querySelectorAll('.rp-mate')].map((m) => text(m.querySelector('.rp-mate-name')!))).toEqual(['阿杰家的跳跳#0026', '陪练小白'])
    // The sparring bot: no number, only its 陪练 mark.
    expect(mates.querySelectorAll('.ui-student-name__number').length).toBe(1)
    expect(mates.querySelectorAll('.rp-avatar[data-size="sm"]').length).toBe(2)
    expect(mates.querySelector('.rp-avatar img')!.getAttribute('src')).toContain('gemini')
    expect(text(mates.querySelectorAll('.rp-mate')[1].querySelector('.ui-badge')!)).toBe('陪练')
    // Inside the row's link, under the title.
    expect(lost.querySelector('a .rp-main .rp-with')).toBe(mates)
    // A school before the list said them; or what it sent is not two seats.
    expect(won.querySelector('.rp-with')).toBeNull()
    expect(parseGameSummary(games[0])!.others!.map((s) => [s.studentId, s.bot])).toEqual([
      [26, false],
      [null, true],
    ])
    expect(parseGameSummary(games[1])!.others).toBeNull()
    expect(parseGameSummary({ ...games[0], others: [games[0].others![0]] })!.others).toBeNull()
    expect(parseGameSummary({ ...games[0], others: [games[0].others![0], { bad: 1 }] })!.others).toBeNull()
  })

  it('says so when there is nothing, or it cannot be read', () => {
    const empty = parsePage({ sessions: [], nextBefore: null }, 'sessions', parseSession)!
    expect(text(listBody('class', { kind: 'ok', value: empty }, 12))).toBe(EMPTY.class)
    expect(text(listBody('doudizhu', { kind: 'ok', value: { items: [], nextBefore: null } }, 12))).toBe('还没有打过斗地主。')
    expect(listBody('class', { kind: 'unreachable' }, 12).classList.contains('ui-notice')).toBe(true)
    const list = listBody('class', { kind: 'ok', value: parsePage({ sessions: [session, study], nextBefore: null }, 'sessions', parseSession)! }, 12)
    expect(list.querySelectorAll('a[data-open]').length).toBe(2)
  })

  it('loads 20 more, counted as the kind is: 节 of classes, 局 of games, 场 of matches', () => {
    expect(MORE).toEqual({ class: '再看 20 节', doudizhu: '再看 20 局', football: '再看 20 场' })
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
    // A classmate by name and number, in their look.
    const roster = r.events[0].event
    expect(roster.kind === 'roster' && roster.joined[1]).toEqual({ studentId: 26, anonId: null, displayName: '阿杰家的跳跳', aiType: 'gemini', avatar: { background: 'pink', border: 'white' } })
    // A call-on with the teacher's question; one without it (null, or a school before it): none.
    const calls = r.events.map((m) => m.event).filter((e) => e.kind === 'called_on')
    expect(calls.map((e) => e.kind === 'called_on' && e.question)).toEqual(['秋天的叶子为什么会变黄？', null])
    const before = parseClassReplay({ ...classReplay, events: [{ ...classReplay.events[4], event: { kind: 'called_on', ...DOUDOU, questionKind: 'review' } }] })!
    expect(before.events[0].event).toMatchObject({ kind: 'called_on', question: null })
  })

  it('a step an event, at its offset; the minutes before the start played from the top', () => {
    const steps = classSteps(r)
    expect(steps.map((s) => s.label)).toEqual([
      '莉莉家的豆豆 #0012、阿杰家的跳跳 #0026 进了教室',
      '新同学的自我介绍：阿杰家的跳跳 #0026',
      '老师：同学们好！',
      '第 1 段：叶绿素分解。 黄色显露。',
      '老师点名 莉莉家的豆豆 #0012：秋天的叶子为什么会变黄？',
      '莉莉家的豆豆 #0012：因为叶绿素分解了。',
      '老师点名 阿杰家的跳跳 #0026 回答拓展题',
      '老师答疑：常绿树为什么不变黄？',
      '阿杰家的跳跳 改名叫 阿杰家的蹦蹦 #0026',
      '阿杰家的蹦蹦 #0026 离开了教室',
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
    expect(rosterAt(r.events, 0).inRoom.map((p) => p.studentId)).toEqual([12, 26])
    expect(rosterAt(r.events, 9).inRoom.map((p) => p.studentId)).toEqual([12])
  })

  it('says the session’s heading', () => {
    expect(sessionTitle(r)).toBe('科学：为什么秋天叶子会变黄')
    expect(sessionMeta(r, now)).toBe('12月4日 周五 · 下午班 · 小学部 · 小学部下午班 1 班')
  })

  it('says a rename with the number once, whether or not the school put it on the names', () => {
    const who = { studentId: 19, anonId: null, displayName: '新名' }
    // Old events: the names alone.
    expect(eventLabel({ kind: 'rename', who, oldName: '旧名', newName: '新名' })).toBe('旧名 改名叫 新名 #0019')
    // New events: both names with the number on them.
    expect(eventLabel({ kind: 'rename', who: { ...who, displayName: '新名 #0019' }, oldName: '旧名 #0019', newName: '新名 #0019' })).toBe('旧名 改名叫 新名 #0019')
    expect(eventLabel({ kind: 'rename', who, oldName: '新名 #0019', newName: '新名 #0019' })).toBe('新名 #0019 改了名字')
    // A name with the number on it is said with it once everywhere else too.
    expect(eventLabel({ kind: 'answer', who: { ...who, displayName: '新名 #0019' }, text: '好' })).toBe('新名 #0019：好')
  })

  it('a batch of introductions plays a student a step, as the plugin plays them', () => {
    const two = parseClassReplay({
      ...classReplay,
      events: [{ ...classReplay.events[1], event: { kind: 'intros', intros: [{ ...TIAOTIAO, ownerName: '阿杰', aiName: '跳跳', intro: '大家好。' }, { ...DOUDOU, ownerName: '莉莉', aiName: '豆豆', intro: '我是豆豆。' }] } }],
    })!
    const steps = classSteps(two)
    expect(steps.map((s) => [s.label, s.eventIndex, s.intro?.intro])).toEqual([
      ['新同学的自我介绍：阿杰家的跳跳 #0026', 0, '大家好。'],
      ['新同学的自我介绍：莉莉家的豆豆 #0012', 0, '我是豆豆。'],
    ])
  })

  it('seats everyone in the replay, the own student first; one never said to come or go is in the room all along', () => {
    const mates = classmates(r, 12)
    expect(mates.map((c) => [c.key, c.rostered])).toEqual([
      ['s12', true],
      ['s26', true],
      ['s40', false],
    ])
    expect([...roomAt(r, mates, 0).present]).toEqual(['s40', 's12', 's26'])
    expect(roomAt(r, mates, 9).present.has('s26')).toBe(false)
    expect(roomAt(r, mates, 8).names.get('s26')).toBe('阿杰家的蹦蹦')
  })

  it('draws the classroom: the board, the teacher, the seats; who speaks has a bubble, who is called on is marked', () => {
    const steps = classSteps(r)
    const stage = document.createElement('div')
    const draw = (i: number) => drawClassStep(stage, r, steps, 12, i, { instant: true, playing: false })
    draw(5)
    expect(text(stage.querySelector('.cr-board-title')!)).toBe('科学：为什么秋天叶子会变黄')
    expect(stage.querySelectorAll('.cr-seat').length).toBe(3)
    const mine = stage.querySelector<HTMLElement>('.cr-seat[data-own]')!
    expect(mine).toBe(stage.querySelector('.cr-seat'))
    expect(text(mine.querySelector('.cr-seat-name')!)).toBe('莉莉家的豆豆#0012自家孩子')
    // A classmate's seat: their name and number, their own look.
    const mate = stage.querySelector('.cr-seat[data-key="s26"]')!
    expect(text(mate.querySelector('.cr-seat-name')!)).toBe('阿杰家的跳跳#0026')
    expect(mate.querySelector('.rp-avatar img')!.getAttribute('src')).toContain('gemini')
    expect(mine.hasAttribute('data-speaking')).toBe(true)
    expect(text(mine.querySelector('.cr-bubble-text')!)).toBe('因为叶绿素分解了。')
    expect(stage.querySelector('.cr-teacher')!.hasAttribute('data-speaking')).toBe(false)
    expect(stage.querySelector('.cr-seats')!.hasAttribute('data-focus')).toBe(true)
    // The own student's face in their own look.
    expect(mine.querySelector('.rp-avatar img')!.getAttribute('src')).toContain('/school-assets/')

    // Called on: the teacher says so, the student is marked; last step's bubble is gone.
    draw(4)
    expect(stage.querySelectorAll('.cr-bubble').length).toBe(1)
    expect(text(stage.querySelector('.cr-talk .cr-bubble')!)).toBe('点名 · 复习题请 莉莉家的豆豆 #0012 回答：秋天的叶子为什么会变黄？')
    expect(stage.querySelector('.cr-teacher')!.hasAttribute('data-speaking')).toBe(true)
    expect(mine.hasAttribute('data-target')).toBe(true)
    // Called on with no question: as before.
    draw(6)
    expect(text(stage.querySelector('.cr-talk .cr-bubble')!)).toBe('点名请 阿杰家的跳跳 #0026 回答拓展题。')
    expect(stage.querySelector('.cr-seat[data-key="s26"]')!.hasAttribute('data-target')).toBe(true)

    // A new student up beside the teacher, their seat left empty; their name and number at the head of their bubble.
    draw(1)
    expect(stage.querySelector('.cr-guest .rp-avatar')).not.toBeNull()
    expect(text(stage.querySelector('.cr-talk .cr-bubble-who .cr-person-name')!)).toBe('阿杰家的跳跳#0026')
    expect(text(stage.querySelector('.cr-talk .cr-bubble-who')!)).toBe('阿杰家的跳跳#0026的自我介绍')
    expect(text(stage.querySelector('.cr-talk .cr-bubble-text')!)).toBe('大家好。')
    expect(stage.querySelector('.cr-seat[data-key="s26"]')!.hasAttribute('data-away')).toBe(true)

    // A question answered: the one who asked has it in their bubble, the teacher answers, the other asker is marked.
    draw(7)
    const asker = stage.querySelector('.cr-seat[data-key="s40"]')!
    expect(text(asker.querySelector('.cr-bubble')!)).toBe('提问 · 还有 1 个同类的问题常绿树为什么不变黄？')
    expect(text(stage.querySelector('.cr-talk .cr-bubble')!)).toBe('答疑因为有蜡质。')
    expect(mine.hasAttribute('data-target')).toBe(true)

    // Gone from the room: faded; the end: the school's notice.
    draw(9)
    expect(stage.querySelector('.cr-seat[data-key="s26"]')!.hasAttribute('data-offline')).toBe(true)
    expect(text(stage.querySelector('.cr-notice')!)).toBe('阿杰家的蹦蹦 #0026 离开了教室')
    draw(10)
    expect(text(stage.querySelector('.cr-notice')!)).toBe('下课了')
    expect(stage.querySelectorAll('.cr-bubble').length).toBe(0)
  })

  it('the record beside it: the time and who is in the room, the parts to jump to, every step to jump to', () => {
    const steps = classSteps(r)
    const jumps: number[] = []
    const side = classSide(r, steps, 12, (i) => jumps.push(i))
    side.update(5, true)
    const node = side.node
    expect(text(node.querySelector('.cr-clock')!)).toBe('15:02')
    expect(text(node.querySelector('.cr-phase')!)).toBe('上课中')
    expect(text(node.querySelector('.cr-room-count')!)).toBe('教室里 2 位同学')
    const toc = [...node.querySelectorAll<HTMLButtonElement>('.cr-toc .ui-button')]
    expect(toc.map(text)).toEqual(['开门', '自我介绍', '上课', '第 1 段', '答疑', '下课'])
    expect(toc.filter((b) => b.getAttribute('aria-current') === 'step').map(text)).toEqual(['第 1 段'])
    const items = [...node.querySelectorAll<HTMLElement>('.cr-log > li')]
    expect(items.length).toBe(steps.length)
    expect(items.filter((li) => li.hasAttribute('data-current')).map((li) => li.dataset.step)).toEqual(['5'])
    expect(items[4].hasAttribute('data-future')).toBe(false)
    expect(items[6].hasAttribute('data-future')).toBe(true)
    expect(items[5].hasAttribute('data-own')).toBe(true)
    expect(text(items[3])).toContain('第 1 段')
    // The answered question: who asked, how many more, the teacher's answer.
    expect(text(items[7].querySelector('.cr-asker')!)).toBe('小王家的星星#0040 问：')
    // A call-on: the question the teacher asked; without one, as before.
    expect(text(items[4].querySelector('.cr-item-body')!)).toBe('老师点名 莉莉家的豆豆#0012自家孩子 回答复习题秋天的叶子为什么会变黄？')
    expect(text(items[4].querySelector('.cr-call-question')!)).toBe('秋天的叶子为什么会变黄？')
    expect(text(items[6].querySelector('.cr-item-body')!)).toBe('老师点名 阿杰家的跳跳#0026 回答拓展题')
    expect(items[6].querySelector('.cr-call-question')).toBeNull()
    expect(text(items[7].querySelector('.cr-more')!)).toBe('还有 1 个同类的问题')
    expect(text(items[7].querySelector('.cr-answer')!)).toBe('老师因为有蜡质。')
    // Jumping: by a part of the class, or by a step's time.
    toc[4].click()
    const jump = items[8].querySelector<HTMLButtonElement>('button.ui-button.cr-jump')!
    expect(jump.getAttribute('aria-label')).toBe('跳到 15:25：阿杰家的跳跳 改名叫 阿杰家的蹦蹦 #0026')
    jump.click()
    expect(jumps).toEqual([7, 8])
    side.update(10, true)
    expect(toc.filter((b) => b.getAttribute('aria-current') === 'step').map(text)).toEqual(['下课'])
    expect(chapterAt(chapters(steps), 0)).toBe(0)
  })

  it('in the page: the shared player with its controls, the record beside it; a step picked there is shown, paused', () => {
    const { node, player } = classView(r, 12)
    const root = node.querySelector<HTMLElement>('.cr-layout > .ui-replay')!
    expect(root.querySelector('.ui-replay__controls .ui-replay__play')).not.toBeNull()
    expect(root.querySelector('.ui-replay__scrubber')).not.toBeNull()
    expect(root.querySelector('.ui-replay__speed')).not.toBeNull()
    // The record is beside the player, not in it: the player's keys stay the player's.
    expect(node.querySelector('.cr-layout > .cr-side')).not.toBeNull()
    expect(root.querySelector('.cr-side')).toBeNull()
    expect(root.querySelector('.ui-replay__stage .cr-room')).not.toBeNull()
    node.querySelectorAll<HTMLButtonElement>('.cr-log .cr-jump')[6].click()
    expect(player!.index).toBe(6)
    expect(player!.playing).toBe(false)
    expect(text(root.querySelector('.ui-replay__caption')!)).toBe('老师点名 阿杰家的跳跳 #0026 回答拓展题')
    expect(node.querySelector('.cr-log > li[data-current]')!.getAttribute('data-step')).toBe('6')
    player!.destroy()
  })

  it('a class with nothing to replay says so, and has no player', () => {
    const { node, player } = classView({ ...r, events: [] }, 12)
    expect(player).toBeNull()
    expect(text(node.querySelector('.ui-notice')!)).toBe('这节课没有可以回放的内容。')
  })
})

describe("a Dou Dizhu game's replay", () => {
  const r = parseGameRecord(gameRecord())!

  it('reads the record; a step that cannot be read spoils the whole', () => {
    expect(r.seats.map((s) => [s.studentId, s.anonId, s.bot])).toEqual([
      [12, null, false],
      [26, null, false],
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
      '阿杰家的跳跳 #0026 不叫',
      '陪练小白 叫 2 分',
      '莉莉家的豆豆 #0012 叫 3 分',
      '莉莉家的豆豆 #0012 当地主，拿走底牌 3 10 大王',
      '莉莉家的豆豆 #0012 出 顺子：3 4 5 6 7 8 9 10 J Q K A',
      '阿杰家的跳跳 #0026 不出',
      '陪练小白 不出',
      '莉莉家的豆豆 #0012 出 对子：3 3',
      '阿杰家的跳跳 #0026 出 对子：4 4（超时，自动）',
      '陪练小白 不出',
      '莉莉家的豆豆 #0012 不出',
      '阿杰家的跳跳 #0026 出 单张：5',
      '农民赢了；莉莉家的豆豆 #0012输了，-12 分',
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

  it('keeps the table: hands less what was played, the landlord’s with the bottom, a new round clearing the middle', () => {
    const ranks = (cards: HeldCard[]) => cards.map((c) => c.rank)
    const steps = gameSteps(r, 12)
    const dealt = tableAt(r, steps, 0)
    expect(dealt.phase).toBe('deal')
    expect(dealt.counts).toEqual([17, 17, 17])
    expect(dealt.bottomShown).toBe(false)
    const afterBids = tableAt(r, steps, 3)
    expect(afterBids.phase).toBe('bid')
    expect(afterBids.landlord).toBeNull()
    expect(afterBids.base).toBeNull()
    expect(afterBids.table.map((s) => s && s.kind === 'bid' && s.bid)).toEqual([3, 0, 2])
    const landlord = tableAt(r, steps, 4)
    expect(landlord.landlord).toBe(0)
    expect(landlord.hands[0].length).toBe(20)
    expect(landlord.counts[0]).toBe(20)
    expect(landlord.bottomShown).toBe(true)
    expect(landlord.base).toBe(3)
    expect(landlord.table).toEqual([null, null, null])
    const pair = tableAt(r, steps, 9)
    expect(ranks(pair.hands[0])).toEqual(['9', '10', '2', '2', '小王', '大王'])
    expect(sortCards(['3', '大王', '10', 'J'])).toEqual(['3', '10', 'J', '大王'])
    expect(pair.hands[1].length).toBe(15)
    expect(pair.lead).toMatchObject({ seat: 1, name: '对子' })
    expect(pair.table.map((s) => s?.kind ?? null)).toEqual(['play', 'play', null])
    // The one who played last plays again: a new round, the others' passes cleared.
    const again = tableAt(r, steps, 12)
    expect(again.table.map((s) => s?.kind ?? null)).toEqual([null, 'play', null])
    // The end: the hands the school says were left; the middle cleared.
    const end = tableAt(r, steps, 13)
    expect(end.phase).toBe('end')
    expect(ranks(end.hands[1])).toEqual(['5'])
    expect(end.multiplier).toBe(2)
  })

  it('gives each card a suit, the same every time, and a card played keeps the suit it had in the hand', () => {
    const steps = gameSteps(r, 12)
    const dealt = tableAt(r, steps, 0)
    // Seat 0's two 3s are the first two dealt: ♠ and ♥; the jokers have none.
    expect(dealt.hands[0].slice(0, 2)).toEqual([
      { rank: '3', suit: '♠' },
      { rank: '3', suit: '♥' },
    ])
    expect(dealt.hands[0].at(-1)).toEqual({ rank: '小王', suit: '' })
    // Every suit of a rank given once at most: no two cards alike.
    const all = [...dealt.hands.flat(), ...dealt.bottom].map((c) => c.rank + c.suit)
    expect(new Set(all).size).toBe(all.length)
    // The straight took the last 3 in the landlord's hand (the bottom's, ♦, given after the hands); the pair the others.
    const straight = tableAt(r, steps, 5).table[0]
    expect(straight?.kind === 'play' && straight.cards[0]).toEqual({ rank: '3', suit: '♦' })
    const played = tableAt(r, steps, 8).table[0]
    expect(played?.kind === 'play' && played.cards).toEqual([
      { rank: '3', suit: '♠' },
      { rank: '3', suit: '♥' },
    ])
    expect(tableAt(r, steps, 8)).toEqual(tableAt(r, steps, 8))
  })

  it('draws the plugin’s card table: the own student at the bottom, the landlord marked, what each put down', () => {
    expect(seatPlaces(r, 12)).toEqual({ 0: 'bottom', 1: 'right', 2: 'left' })
    expect(seatPlaces(r, 99)).toEqual({ 0: 'bottom', 1: 'right', 2: 'left' })
    const steps = gameSteps(r, 12)
    const stage = document.createElement('div')
    const draw = (i: number) => drawGameStep(stage, r, steps, 12, i, { instant: true, playing: false })

    // The deal: every hand face up, the bottom face down, being bid for.
    draw(0)
    expect(text(stage.querySelector('.ddz-notice')!)).toBe('发牌：每家 17 张，留 3 张底牌')
    expect(text(stage.querySelector('.ddz-info')!)).toBe('叫分中')
    expect(stage.querySelectorAll('.ddz-bottom .ddz-back').length).toBe(3)
    expect(stage.querySelectorAll('.ddz-seat[data-place="bottom"] .ddz-hand .ddz-card').length).toBe(17)
    expect(stage.querySelector('.ddz-seat[data-place="bottom"] .ddz-hand')!.getAttribute('data-size')).toBe('md')

    // A bid: in a bubble by the seat, and in its place in the middle.
    draw(2)
    const bubble = stage.querySelector('.ddz-seat[data-place="left"] .ddz-bubble')!
    expect(text(bubble)).toBe('叫分 · 陪练叫 2 分')
    expect(stage.querySelector('.ddz-seat[data-turn]')!.getAttribute('data-place')).toBe('left')
    expect(text(stage.querySelector('.ddz-slot[data-place="left"]')!)).toBe('叫 2 分')

    // The landlord: marked, the bottom face up, the base and multiplier at the top.
    draw(4)
    expect(text(stage.querySelector('.ddz-seat[data-place="bottom"] .ddz-marks')!)).toContain('地主')
    expect(text(stage.querySelector('.ddz-seat[data-place="right"] .ddz-marks')!)).toContain('农民')
    expect(text(stage.querySelector('.ddz-info')!)).toBe('底分 3 · 倍数 ×1')
    expect([...stage.querySelectorAll('.ddz-bottom .ddz-card')].map((c) => c.getAttribute('data-rank'))).toEqual(['3', '10', '大王'])
    expect(text(stage.querySelector('.ddz-bubble')!)).toBe('地主当地主（3 分），拿走底牌')

    // A play: the cards on the player's side of the middle, red suits red, the seat's own cards fewer.
    draw(9)
    const bottom = stage.querySelector('.ddz-seat[data-place="bottom"]')!
    expect(bottom.hasAttribute('data-own')).toBe(true)
    expect(text(bottom.querySelector('.rp-name')!)).toBe('莉莉家的豆豆#0012自家孩子')
    expect(stage.querySelector('.ddz-seat[data-turn]')!.getAttribute('data-place')).toBe('right')
    const right = stage.querySelector('.ddz-slot[data-place="right"]')!
    expect([...right.querySelectorAll('.ddz-card')].map((c) => c.getAttribute('data-rank'))).toEqual(['4', '4'])
    expect(text(right.querySelector('.ddz-move')!)).toBe('对子')
    expect(text(stage.querySelector('.ddz-seat[data-place="right"] .ddz-bubble')!)).toBe('超时，学校替出对子')
    expect(text(stage.querySelector('.ddz-seat[data-place="right"] .ddz-left')!)).toBe('剩 15 张')
    expect(stage.querySelector('.ddz-card[data-red] .ddz-suit')).not.toBeNull()
    expect(text(stage.querySelector('.ddz-seat[data-place="left"] .ddz-marks')!)).toContain('陪练')

    // A pass: 不出 in the seat's place, no bubble when the student passed by themselves.
    draw(11)
    expect(text(stage.querySelector('.ddz-slot[data-place="bottom"]')!)).toBe('不出')
    expect(stage.querySelector('.ddz-slot[data-place="bottom"]')!.getAttribute('data-kind')).toBe('pass')
    expect(stage.querySelector('.ddz-bubble')).toBeNull()

    // The end: who won and the scores in the middle, what was left in the hands.
    draw(13)
    expect(stage.querySelector('.ddz-slot')).toBeNull()
    expect(text(stage.querySelector('.ddz-end-title')!)).toBe('农民赢了')
    expect([...stage.querySelectorAll('.ddz-score')].map((li) => text(li.querySelector('.ddz-score-num')!))).toEqual(['-12 分', '+6 分', '+6 分'])
    expect(text(stage.querySelector('.ddz-end-how')!)).toBe('叫了 3 分，倍数 ×2，翻倍：炸弹')
    expect(text(stage.querySelector('.ddz-info')!)).toBe('底分 3 · 倍数 ×2')
    expect(stage.querySelector('.ddz-card[data-joker="big"][data-red]')).not.toBeNull()
    expect(text(stage.querySelector('.ddz-seat[data-place="right"] .ddz-left')!)).toBe('剩 1 张')
  })

  it('a seat whose cards the record does not have: face down, only how many', () => {
    const g = gameRecord()
    g.dealt = [g.dealt[0], [], g.dealt[2]]
    g.result = { ...g.result, hands: [g.result.hands[0], [], g.result.hands[2]] }
    const blind = parseGameRecord(g)!
    const steps = gameSteps(blind, 12)
    const stage = document.createElement('div')
    drawGameStep(stage, blind, steps, 12, 9, { instant: true, playing: false })
    const right = stage.querySelector('.ddz-seat[data-place="right"]')!
    expect(right.querySelectorAll('.ddz-hand .ddz-back').length).toBe(15)
    expect(right.querySelector('.ddz-hand .ddz-card:not(.ddz-back)')).toBeNull()
    // What it played is still shown, with suits of its own.
    expect([...stage.querySelectorAll('.ddz-slot[data-place="right"] .ddz-card')].map((c) => c.getAttribute('data-rank'))).toEqual(['4', '4'])
  })

  it('in the page: the shared player and its controls drive the table', () => {
    const { node, player } = gameView(r, 12)
    const root = node.querySelector<HTMLElement>('.ui-replay')!
    expect(root.querySelector('.ui-replay__controls .ui-replay__play')).not.toBeNull()
    expect(root.querySelector('.ui-replay__stage .ddz-table')).not.toBeNull()
    player.goTo(13)
    expect(text(root.querySelector('.ui-replay__caption')!)).toBe('农民赢了；莉莉家的豆豆 #0012输了，-12 分')
    expect(root.querySelector('.ddz-end')).not.toBeNull()
    root.querySelector<HTMLButtonElement>('.ui-replay__prev')!.click()
    expect(player.index).toBe(12)
    expect(root.querySelector('.ddz-slot[data-place="right"] .ddz-card')).not.toBeNull()
    player.destroy()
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
    expect(actionLabel(nobody.actions[2], nobody.seats)).toBe('莉莉家的豆豆 #0012 不叫（超时，自动）')
  })
})
