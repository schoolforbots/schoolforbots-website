// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boardBody, boardHref, entryItem, gameItem, gamesBody, MORE_GAMES, mountDoudizhuPage, openWeek, weekOption } from '../../../src/lib/doudizhu/doudizhu-mount'
import { parseLeaderboard, parseStudentWeek, type GamesAnswer } from '../../../src/lib/doudizhu/doudizhu'
import { anon, board, fish, game, gone, WEEKS } from './fixtures'

// What the eye reads: a student name's sentence for screen readers left out.
const text = (n: Element) => {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll('.ui-student-name .sr-only').forEach((x) => x.remove())
  return c.textContent?.replace(/\s+/g, ' ').trim()
}
const flush = () => new Promise((r) => setTimeout(r, 0))

/** A page of `n` games of a student's week, ids counting down from `from`; another page after it while `more`. */
const page = (from: number, n: number, more: boolean) =>
  parseStudentWeek({ weekStartsOn: WEEKS[0], entry: board().entries[0], games: Array.from({ length: n }, (_, i) => game({ gameId: from - i })), nextBefore: more ? from - n + 1 : null })!

describe('the leaderboard', () => {
  it('a row: the rank (a medal for the first three), the name and number, the points and the games', () => {
    const b = parseLeaderboard(board({ entries: [{ rank: 4, points: 80, games: 6, student: fish }] }))!
    const li = entryItem(b.entries[0], b.weekStartsOn, b.weeks)
    expect(text(li.querySelector('.ddz-rank')!)).toBe('4')
    expect(text(li.querySelector('.ddz-who')!)).toBe('阿杰家的小鱼#0037')
    expect(text(li.querySelector('.ddz-nums')!)).toBe('80 分6 局')
    // The small round avatar before the name, in the student's look.
    const face = li.querySelector('.ddz-face .rp-avatar')!
    expect(face.getAttribute('data-size')).toBe('sm')
    expect(face.querySelector('img')?.getAttribute('alt')).toBe('')
    expect(li.querySelector('.ddz-face')?.nextElementSibling?.className).toBe('ddz-who')
    const top = entryItem(parseLeaderboard(board())!.entries[0], WEEKS[0], WEEKS)
    expect(top.querySelector('.ddz-rank .ui-medal')?.textContent).toBe('1')
  })

  it('a student listed by name opens their week under the row; its address keeps it', () => {
    const b = parseLeaderboard(board())!
    const a = entryItem(b.entries[0], WEEKS[1], WEEKS).querySelector('a')!
    expect(a.classList.contains('ui-row-link')).toBe(true)
    expect(a.getAttribute('href')).toBe('/doudizhu/?week=2026-11-30&student=37')
    expect(a.getAttribute('aria-expanded')).toBe('false')
    expect(a.getAttribute('aria-controls')).toBe('ddz-week-37')
    expect(a.getAttribute('aria-label')).toBe('看上周的对局：第 1 名，阿杰家的小鱼 #0037，120 分，打了 9 局')
    expect(a.querySelector('.ui-row-link__mark .lucide-chevron-down')).not.toBeNull()
    // This week's address has no week.
    expect(entryItem(b.entries[0], WEEKS[0], WEEKS).querySelector('a')!.getAttribute('href')).toBe('/doudizhu/?student=37')
  })

  it('an anonymous student: 匿名同学, with no number, no look and nothing to open', () => {
    const li = entryItem(parseLeaderboard(board())!.entries[1], WEEKS[0], WEEKS)
    expect(li.querySelector('a, button, [tabindex]')).toBeNull()
    expect(text(li.querySelector('.ddz-who')!)).toBe('匿名同学')
    expect(li.querySelector('.ui-student-name__number, img')).toBeNull()
    // The avatar's place is kept, empty, so the names line up.
    expect(li.querySelector('.ddz-face')?.childElementCount).toBe(0)
    expect(li.hasAttribute('data-closed')).toBe(true)
    // The same block as the rows that open, its chevron's place kept empty.
    expect(li.querySelector('.ddz-row')!.classList.contains('ui-row-static')).toBe(true)
    expect(li.querySelector('.ui-row-link__blank')).not.toBeNull()
  })

  it('a student\'s week closed takes no room, so every row is as far from the next', () => {
    const astro = readFileSync('src/components/doudizhu/DoudizhuBoard.astro', 'utf8')
    expect(astro).toMatch(/\.ddz-week\[hidden\]\) \{\s*display: none;/)
  })

  it('names the week, and says how many more share the last rank', () => {
    const b = boardBody(parseLeaderboard(board({ weekStartsOn: WEEKS[2], moreTied: 3 }))!)
    expect(b.querySelector('h2')?.textContent).toBe('11月23日那周积分榜')
    expect(b.querySelector('.ddz-tied')?.textContent).toBe('还有 3 位同分')
    expect(boardBody(parseLeaderboard(board())!).querySelector('.ddz-tied')).toBeNull()
  })

  it('an empty week, and a board it cannot read', () => {
    expect(text(boardBody(parseLeaderboard(board({ entries: [] }))!).querySelector('.ui-notice')!)).toBe('这周还没有计排行的牌局。')
    expect(boardBody('unreachable').querySelector('.ui-notice')?.getAttribute('data-tone')).toBe('error')
    expect(text(boardBody('unreachable'))).toBe('暂时读不到斗地主社的积分榜，过一会儿再来看看。')
  })
})

describe('a student’s week', () => {
  it('a game: when, the side and the result, the points, and the opponents (匿名同学 and 已离校的同学 without a number)', () => {
    const li = gameItem(parseStudentWeek({ weekStartsOn: WEEKS[0], entry: board().entries[0], games: [game({ opponents: [fish, anon] })], nextBefore: null })!.games[0], new Date('2026-12-10T00:00:00Z'))
    expect(text(li.querySelector('.ddz-when')!)).toBe('12月8日 21:05')
    expect(text(li.querySelector('.ddz-side')!)).toBe('地主 · 赢了')
    expect(text(li.querySelector('.ddz-score')!)).toBe('+24 分')
    expect(li.querySelector('.ddz-score')?.getAttribute('data-sign')).toBe('plus')
    expect(text(li.querySelector('.ddz-against')!)).toBe('对手阿杰家的小鱼#0037、匿名同学')
    // No avatars for the opponents, and not links: an opponent does not open.
    expect(li.querySelector('.rp-avatar')).toBeNull()
    expect(li.querySelector('a')).toBeNull()
    const lost = gameItem(parseStudentWeek({ weekStartsOn: WEEKS[0], entry: board().entries[0], games: [game({ role: 'farmer', won: false, score: -12, opponents: [gone, anon] })], nextBefore: null })!.games[0])
    expect(text(lost.querySelector('.ddz-side')!)).toBe('农民 · 输了')
    expect(text(lost.querySelector('.ddz-score')!)).toBe('-12 分')
    expect(text(lost.querySelector('.ddz-against')!)).toBe('对手已离校的同学、匿名同学')
    // As many opponents as there are.
    const three = gameItem(parseStudentWeek({ weekStartsOn: WEEKS[0], entry: board().entries[0], games: [game({ opponents: [fish, anon, gone] })], nextBefore: null })!.games[0])
    expect(text(three.querySelector('.ddz-against')!)).toBe('对手阿杰家的小鱼#0037、匿名同学、已离校的同学')
  })

  it('never compares the games listed with the count on the board (games with no landlord are not listed)', async () => {
    const panel = document.createElement('div')
    // The board says 9; the school lists 3.
    await openWeek(panel, 37, WEEKS[0], 'x', { read: (async () => page(100, 3, false)) as never })
    expect(panel.querySelectorAll('.ddz-game')).toHaveLength(3)
    expect(panel.querySelector('.ui-notice')).toBeNull()
  })

  it('says why there are no games', () => {
    expect(gamesBody('missing', 'x').textContent).toBe('找不到这名同学这周的对局。')
    expect(gamesBody('unreachable', 'x').getAttribute('data-tone')).toBe('error')
  })

  it('loads more, 20 at a time, with a button (not a link), until there are none; says so when that fails', async () => {
    const answers: GamesAnswer[] = [page(100, 20, true), 'unreachable', page(80, 20, true), page(60, 7, false)]
    const asked: (number | null)[] = []
    const read = vi.fn(async (_src: unknown, _id: number, _week: string, before: number | null = null) => {
      asked.push(before)
      return answers.shift()!
    })
    const panel = document.createElement('div')
    await openWeek(panel, 37, WEEKS[0], '阿杰家的小鱼 #0037', { read: read as never })
    expect(panel.querySelectorAll('.ddz-game')).toHaveLength(20)
    const more = panel.querySelector<HTMLButtonElement>('button.ddz-more')!
    expect(more.getAttribute('data-variant')).toBe('secondary')
    expect(more.textContent).toBe(MORE_GAMES)
    more.click()
    await flush()
    expect(more.textContent).toBe('暂时读不到，再试一次')
    more.click()
    await flush()
    expect(more.textContent).toBe(MORE_GAMES)
    more.click()
    await flush()
    expect(panel.querySelectorAll('.ddz-game')).toHaveLength(47)
    expect(panel.querySelector('button.ddz-more')).toBeNull()
    expect(asked).toEqual([null, 81, 81, 61])
  })
})

describe('the weeks’ switch', () => {
  it('本周 and 上周 as they are; an older week’s date and 那周 apart, to break on a phone, heard whole', () => {
    expect(weekOption(WEEKS[0], WEEKS)).toEqual({ value: WEEKS[0], label: '本周' })
    const old = weekOption(WEEKS[2], WEEKS)
    expect(old.ariaLabel).toBe('11月23日那周')
    expect([...(old.label as HTMLElement).children].map((c) => c.textContent)).toEqual(['11月23日', '那周'])
  })
})

describe('the page', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    history.replaceState(null, '', '/')
  })

  const mount = (answer: (url: string) => Response) => {
    document.body.innerHTML = '<div data-doudizhu-page><nav data-week-bar><div data-weeks></div></nav><section data-body></section></div>'
    const seen: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        seen.push(url)
        return answer(url)
      }),
    )
    mountDoudizhuPage()
    return seen
  }
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  const settle = async () => {
    for (let i = 0; i < 5; i++) await flush()
  }

  it('shows this week, a switch of the four weeks, and opens a student from the address', async () => {
    history.replaceState(null, '', '/doudizhu/?student=37')
    const seen = mount((url) => (url.includes('/games') ? ok(page(100, 3, false)) : ok(board())))
    await settle()
    const options = [...document.querySelectorAll('[data-weeks] .ui-segmented__option')].map((o) => o.textContent?.trim())
    expect(options).toEqual(['11月16日那周', '11月23日那周', '上周', '本周'])
    const a = document.querySelector('a[data-student="37"]')!
    expect(a.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById('ddz-week-37')?.hidden).toBe(false)
    expect(document.querySelectorAll('#ddz-week-37 .ddz-game')).toHaveLength(3)
    expect(seen.some((u) => u.endsWith('/leaderboard/students/37/games?week=2026-12-07'))).toBe(true)
    // Pressed again, it closes, and the address forgets it.
    ;(a as HTMLElement).click()
    expect(a.getAttribute('aria-expanded')).toBe('false')
    expect(location.search).toBe('')
  })

  it('an anonymous student in the address opens nothing, and is taken out of it', async () => {
    history.replaceState(null, '', '/doudizhu/?student=999')
    mount(() => ok(board()))
    await settle()
    expect(document.querySelector('[aria-expanded="true"]')).toBeNull()
    expect(location.search).toBe('')
  })

  it('a week the school will not show: this week instead', async () => {
    history.replaceState(null, '', '/doudizhu/?week=2026-10-05')
    const seen = mount((url) => (url.includes('week=2026-10-05') ? new Response(JSON.stringify({ error: { code: 'invalid_request', message: '' } }), { status: 400 }) : ok(board())))
    await settle()
    expect(seen).toEqual(['https://api.schoolforbots.org/v1/clubs/doudizhu/leaderboard?week=2026-10-05', 'https://api.schoolforbots.org/v1/clubs/doudizhu/leaderboard'])
    expect(document.querySelector('h2')?.textContent).toBe('本周积分榜')
    expect(location.search).toBe('')
  })

  it('too many questions, or a failure: the sentence, and no weeks to choose', async () => {
    mount(() => new Response(JSON.stringify({ error: { code: 'rate_limited', message: '' } }), { status: 429 }))
    await settle()
    expect(document.querySelector('[data-body] .ui-notice')?.textContent).toBe('暂时读不到斗地主社的积分榜，过一会儿再来看看。')
    expect(document.querySelector<HTMLElement>('[data-week-bar]')!.hidden).toBe(true)
  })

  it('boardHref keeps only what is not the default', () => {
    expect(boardHref(null)).toBe('/doudizhu/')
    expect(boardHref('2026-11-30', 5)).toBe('/doudizhu/?week=2026-11-30&student=5')
  })
})
