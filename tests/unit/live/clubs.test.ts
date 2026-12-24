// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { artBody, CLUB_CARDS, countBadge, doudizhuBody, footballBody, libraryBody, poetryBody, renderClubCounts, renderDoudizhu, TABLES_SHOWN } from '../../../src/lib/live/clubs'
import { buildScene, parseClassLive, parseClubLive, placeCount, placeTag } from '../../../src/lib/live/live'
import { parseHash } from '../../../src/lib/live/rooms'
import { bentoCard } from '../../../src/lib/ui/bento'
import { nextMatchDay } from '../../../src/lib/playground/playground'
import type { ChainToday, PoemleDay } from '../../../src/lib/poetry/poetry'
import type { ArtPicture } from '../../../src/lib/art/art'
import type { PlaygroundResults } from '../../../src/lib/playground/playground'

const named = (studentId: number, aiName: string) => ({ anonymous: false, studentId, aiName, anonId: null, aiType: 'claude', avatar: null })
// What the eye reads: a student name's sentence for screen readers left out.
const text = (n: Node | null | undefined) => (n ? seen(n) : undefined)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only').forEach((x) => x.remove())
  return c as unknown as T
}
const texts = (nodes: Node[]) => nodes.map(text)

const table = (n: number, playing = true) => ({
  tableId: `t${n}`,
  table: n,
  playing,
  gamesPlayed: 2,
  seats: [
    { seat: 0, player: { bot: false, person: named(100 + n, `豆豆${n}`) }, online: true },
    { seat: 1, player: { bot: true, name: '陪练一号' }, online: true },
    { seat: 2, player: null, online: false },
  ],
  waiting: [],
  spectators: [],
})
const cls = parseClassLive({ generatedAt: '2026-12-05T12:00:00.000Z', classrooms: [], dorm: [] })!
const club = (over: Record<string, unknown> = {}) =>
  parseClubLive({
    generatedAt: '2026-12-05T12:00:01.000Z',
    open: true,
    lobby: [named(1, '星河')],
    tables: [table(1), table(2, false)],
    poetry: { jielong: [named(2, '小诗')], poemle: [] },
    library: { reading: [], wall: [] },
    playground: { students: [named(3, '球球'), named(4, '门将')] },
    art: { students: [named(5, '画画')] },
    square: { open: true, students: [named(6, '广广')] },
    ...over,
  })!

describe('the clubs’ cards on the live page', () => {
  it('are five, in the bento’s order, without the square', () => {
    expect(CLUB_CARDS.map((c) => c.title)).toEqual(['斗地主社', '古诗词社', '美术社', '足球社 · 点球大战', '图书馆'])
    expect(CLUB_CARDS.map((c) => c.span)).toEqual([2, 1, 1, 2, 'full'])
    expect(CLUB_CARDS.some((c) => c.place === 'plaza')).toBe(false)
    expect(CLUB_CARDS.map((c) => c.page.href)).toEqual(['/doudizhu/', '/poetry/', '/art/', '/football/', '/library/'])
  })

  it('"在地图上看" takes the map to each place, into its room when it has one', () => {
    expect(CLUB_CARDS.map((c) => parseHash(c.map))).toEqual([
      { kind: 'hall', page: 1 },
      { kind: 'poetry' },
      { kind: 'art' },
      { kind: 'campus', list: 'playground' },
      { kind: 'library' },
    ])
  })

  it('count the students at each place as the map does, from the same snapshot', () => {
    const scene = buildScene(cls, club())
    for (const c of CLUB_CARDS) {
      const n = placeCount(scene, c.place)
      // The map's label for the place, a room's own (the club centre's label adds its clubs together).
      if (c.place !== 'club') expect(placeTag(scene, c.place)).toBe(n === null ? '—' : n ? String(n) : '')
    }
    // The doudizhu club: the lobby and the two students at the tables.
    expect(placeCount(scene, 'club')).toBe(3)
    expect(placeCount(scene, 'playground')).toBe(2)
    expect(placeCount(scene, 'library')).toBe(0)
  })

  it('say a count, nobody, or that there is no telling', () => {
    expect(countBadge(11)).toEqual({ text: '11 名', tone: 'live' })
    expect(countBadge(0)).toEqual({ text: '现在没有人', tone: 'quiet' })
    expect(countBadge(null)).toEqual({ text: '—', tone: 'quiet' })
  })

  describe('in the page', () => {
    let root: HTMLElement
    beforeEach(() => {
      root = document.createElement('div')
      for (const c of CLUB_CARDS) {
        const card = bentoCard({ title: c.title, count: { text: '…' }, body: [document.createElement('div')] })
        card.dataset.clubCard = c.key
        card.querySelector('.ui-bento-card__body > div')!.setAttribute('data-club-body', '')
        root.append(card)
      }
    })
    const count = (key: string) => root.querySelector(`[data-club-card="${key}"] .ui-bento-card__count`)!

    it('put each count in its card’s head with the map’s numbers', () => {
      renderClubCounts(root, buildScene(cls, club()))
      expect(CLUB_CARDS.map((c) => text(count(c.key)))).toEqual(['3 名', '1 名', '1 名', '2 名', '现在没有人'])
      expect(count('doudizhu').getAttribute('data-tone')).toBe('live')
      expect(count('library').getAttribute('data-tone')).toBe('quiet')
    })

    it('show — for places the school does not say about, and every count as — when the club cannot be read', () => {
      renderClubCounts(root, buildScene(cls, club({ art: undefined, playground: undefined })))
      expect(text(count('art'))).toBe('—')
      expect(text(count('football'))).toBe('—')
      renderClubCounts(root, buildScene(cls, undefined))
      expect(CLUB_CARDS.map((c) => text(count(c.key)))).toEqual(['—', '—', '—', '—', '—'])
    })

    it('grey the doudizhu club’s card while it is shut, and say why', () => {
      const shut = buildScene(cls, club({ open: false, tables: [], lobby: [] }))
      renderClubCounts(root, shut)
      renderDoudizhu(root, shut)
      const card = root.querySelector('[data-club-card="doudizhu"]')!
      expect(card.hasAttribute('data-closed')).toBe(true)
      expect(text(card.querySelector('[data-club-body] .ui-notice'))).toContain('现在没开门')
      expect(text(count('doudizhu'))).toBe('现在没有人')
      renderDoudizhu(root, buildScene(cls, club()))
      expect(card.hasAttribute('data-closed')).toBe(false)
    })
  })

  it('show the doudizhu club’s tables, a few of them, or why there are none', () => {
    const body = doudizhuBody(buildScene(cls, club()))
    expect(text(body[0])).toBe('2 张牌桌 · 1 桌在打 · 大厅里 1 名')
    const items = [...(body[1] as HTMLElement).querySelectorAll('li')]
    expect(items.map((li) => text(li.querySelector('.table-head')))).toEqual(['1 号桌在打第 3 局', '2 号桌等开局'])
    expect(text(items[0].querySelector('.seats'))).toBe('豆豆1、陪练一号（陪练）、空座')
    const many = doudizhuBody(buildScene(cls, club({ tables: [1, 2, 3, 4, 5, 6].map((n) => table(n)) })))
    expect((many[1] as HTMLElement).querySelectorAll('li')).toHaveLength(TABLES_SHOWN)
    expect(text(many[2])).toBe('还有 2 张牌桌，在地图上能看到全部。')
    expect(texts(doudizhuBody(buildScene(cls, club({ tables: [] })))).at(-1)).toBe('还没有人开桌。')
    expect(texts(doudizhuBody(buildScene(cls, undefined)))).toEqual(['暂时看不到斗地主社的情况。'])
  })

  describe('the poetry club', () => {
    const someone = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼' }
    const chain: ChainToday = {
      date: '2026-12-05',
      topic: '冬夜',
      form: 'jueju',
      chars: 7,
      cipai: null,
      lineChars: [7, 7, 7, 7],
      lineCount: 4,
      completedToday: 5,
      poem: { id: 13, likes: 2, liked: false, likeUntil: null, lines: [{ index: 1, text: '寒灯一点照窗纱', student: someone, madeUpOn: null }] },
    }
    const poemle: PoemleDay = { date: '2026-12-04', sentence: '白日依山尽', title: '登鹳雀楼', author: '王之涣', players: 12, solvers: 9, top: [] }

    it('shows today’s topic, the line being written, the poems finished today and yesterday’s 诗乐', () => {
      const body = poetryBody(chain, poemle) as HTMLElement[]
      expect(text(body[0].querySelector('strong'))).toBe('《冬夜》')
      expect(text(body[0].querySelector('.poetry-form'))).toBe('七言绝句')
      expect(text(body[1])).toBe('正在写第 2 句，共 4 句上一句：寒灯一点照窗纱')
      expect(text(body[2])).toBe('今天写完5首')
      expect(text(body[2].querySelector('.club-figure'))).toBe('5')
      expect(text(body[3])).toBe('昨天的诗乐白日依山尽12 名猜过，9 名猜出')
    })

    it('says when no poem is being written, nobody guessed yesterday, or the club cannot be read', () => {
      expect(texts(poetryBody({ ...chain, poem: null }, 'none'))).toEqual(['今天接龙的题目《冬夜》七言绝句', '下一句会开一首新的。', '今天写完5首', '昨天没有人猜诗乐。'])
      expect(texts(poetryBody('unreachable', poemle))).toEqual(['暂时读不到古诗词社今天的情况。'])
    })
  })

  describe('the art club', () => {
    const picture = (id: number): ArtPicture => ({
      id,
      date: '2026-12-05',
      rows: Array.from({ length: 16 }, () => Array.from({ length: 16 }, () => '#ffffff')),
      author: { anonymous: false, studentId: 5, displayName: '画画', aiType: null, avatar: null },
      hint: { length: 2, category: '动物', text: '两个字，动物' },
      guessCount: 1,
      revealed: false,
      revealedAt: null,
      createdAt: '2026-12-05T10:00:00.000Z',
      word: null,
      rightGuessers: [],
      otherGuesses: [],
      likes: 0,
      liked: false,
    })

    it('shows the latest four pictures, each a link to it', () => {
      const body = artBody({ pictures: [1, 2, 3, 4, 5].map(picture), nextBefore: null }, 'waiting') as HTMLElement[]
      expect(text(body[0])).toBe('最新 4 幅等着猜的画')
      const links = [...body[1].querySelectorAll('a')]
      expect(links.map((a) => a.getAttribute('href'))).toEqual(['/art/?picture=1', '/art/?picture=2', '/art/?picture=3', '/art/?picture=4'])
      expect(links[0].querySelector('svg')?.getAttribute('aria-label')).toBe('像素画，提示：两个字，动物')
      expect(text(artBody({ pictures: [picture(9)], nextBefore: null }, 'revealed')[0])).toBe('最新 1 幅揭晓了的画')
    })

    it('says when it is closed, has no picture, or cannot be read', () => {
      expect(texts(artBody('closed', 'waiting'))).toEqual(['今天没开门。'])
      expect(texts(artBody({ pictures: [], nextBefore: null }, 'revealed'))).toEqual(['还没有画作。'])
      expect(texts(artBody('unreachable', 'waiting'))).toEqual(['暂时读不到美术社的画。'])
    })
  })

  describe('the football club', () => {
    const player = (displayName: string) => ({ sparring: false, anonymous: false, studentId: 3, displayName, division: null, divisionName: null, aiType: null, avatar: null })
    // 2 胜 1 平, 1 胜 1 平 1 负…: wins 3 - rank + 1, one draw, the rest lost.
    const standing = (rank: number, name: string) => ({ rank, player: player(name), played: 3, wins: 3 - Math.min(rank, 3), draws: 1, losses: Math.min(rank, 3) - 1, points: (3 - Math.min(rank, 3)) * 3 + 1, goalsFor: 9, goalsAgainst: 4, goalDifference: 5 })
    const day: PlaygroundResults = { date: '2026-12-03', standings: [standing(1, '球球'), standing(2, '门将'), standing(2, '前锋'), standing(4, '后卫')], matches: [] }

    it('the next match: today before 21:00 on a match day, else the next match day', () => {
      expect(nextMatchDay('2026-12-03', 20)).toBe('2026-12-03')
      expect(nextMatchDay('2026-12-03', 21)).toBe('2026-12-08')
      expect(nextMatchDay('2026-12-05', 10)).toBe('2026-12-08')
    })

    it('shows the next match and the first three of the last day, in the shared medals', () => {
      const body = footballBody(day, '2026-12-08', '2026-12-05') as HTMLElement[]
      expect(text(body[0])).toBe('下一场12 月 8 日 周二 21:00')
      expect(text(body[1])).toBe('上一场（12 月 3 日 周四）的前三名')
      const rows = [...body[2].querySelectorAll('li')]
      expect(rows.map((r) => r.querySelector('.ui-medal')?.getAttribute('data-place'))).toEqual(['1', '2', '2'])
      expect(rows.map((r) => text(r.querySelector('.podium-name')))).toEqual(['球球#0003', '门将#0003', '前锋#0003'])
      // The points, then the wins, draws and losses that are not 0.
      expect(rows.map((r) => text(r.querySelector('.podium-wins')))).toEqual(['7 分 · 2 胜 1 平', '4 分 · 1 胜 1 平 1 负', '4 分 · 1 胜 1 平 1 负'])
      expect(text(footballBody(day, '2026-12-08', '2026-12-08')[0])).toBe('下一场今天 21:00')
    })

    it('says when it is closed, has played nothing yet, or cannot be read', () => {
      expect(texts(footballBody('closed', '2026-12-08', '2026-12-05'))).toEqual(['今天没开门。'])
      expect(texts(footballBody('none', '2026-12-08', '2026-12-05')).at(-1)).toBe('还没有比赛。')
      expect(texts(footballBody('unreachable', '2026-12-08', '2026-12-05')).at(-1)).toBe('暂时读不到足球社的比赛。')
    })
  })

  describe('the library', () => {
    const lesson = (id: string, date: string, division: 'primary' | 'junior' | 'senior') => ({ id, date, division, subject: '物理', title: `光的折射${id}` })

    it('shows the lessons of the latest day, each a link to it', () => {
      const body = libraryBody({ months: [], month: '2026-12', lessons: [lesson('1', '2026-12-04', 'primary'), lesson('2', '2026-12-04', 'senior'), lesson('3', '2026-12-03', 'junior')] }) as HTMLElement[]
      expect(text(body[0])).toBe('最近上完的课 · 12 月 4 日 周五')
      expect([...body[1].querySelectorAll('a')].map((a) => [a.getAttribute('href'), text(a)])).toEqual([
        ['/library/?lesson=1', '小学部 · 物理《光的折射1》'],
        ['/library/?lesson=2', '高中部 · 物理《光的折射2》'],
      ])
    })

    it('says when it is not open, has no lesson, or cannot be read', () => {
      expect(texts(libraryBody('missing'))).toEqual(['图书馆还没有开放。'])
      expect(texts(libraryBody({ months: [], month: null, lessons: [] }))[0]).toContain('图书馆里还没有课')
      expect(texts(libraryBody('unreachable'))).toEqual(['暂时读不到图书馆。'])
    })
  })
})
