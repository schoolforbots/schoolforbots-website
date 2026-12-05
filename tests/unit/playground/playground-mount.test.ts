// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { matchItem, matchList, matchView, mountPlaygroundPage, resultsBody, resultsShapes, standingsTable } from '../../../src/lib/playground/playground-mount'
import { ballTarget, diveTransform, drawFrame, playerLook } from '../../../src/lib/playground/pitch'
import { shootoutFrames } from '../../../src/lib/playground/shootout'
import { skeleton } from '../../../src/lib/ui/skeleton'
import { button } from '../../../src/lib/ui/button'
import { anon, bean, coin, day, extra, fish, plain, sparring } from './fixtures'

const text = (n: Element) => n.textContent?.replace(/\s+/g, ' ').trim()

describe('the standings table', () => {
  it('has a header for every column, and a row a student with name and division', () => {
    const box = standingsTable(day.standings)
    expect(box.getAttribute('role')).toBe('region')
    expect(box.tabIndex).toBe(0)
    const heads = [...box.querySelectorAll('thead th')]
    expect(heads.map(text)).toEqual(['名次', '选手', '场', '胜', '负', '进', '失', '净胜'])
    expect(heads.every((th) => th.getAttribute('scope') === 'col')).toBe(true)
    const rows = [...box.querySelectorAll('tbody tr')]
    expect(rows.map((r) => [...r.children].map(text))).toEqual([
      ['1', '阿杰家的小鱼初中部', '2', '2', '0', '7', '4', '+3'],
      ['2', '莉莉家的豆豆小学部', '2', '1', '1', '12', '13', '-1'],
      // The same rank as the school gave, and the anonymous with no division.
      ['2', '匿名同学', '1', '1', '0', '4', '5', '-1'],
    ])
    expect(rows[0].querySelector('th[scope="row"] .ui-badge')?.textContent).toBe('初中部')
  })

  it('says so when a day has no standings', () => {
    expect(standingsTable([]).classList.contains('ui-notice')).toBe(true)
  })
})

describe('the matches', () => {
  it('by round, each a link to its replay, the winner marked', () => {
    const list = matchList(day.matches)
    expect([...list.querySelectorAll('.round-name')].map(text)).toEqual(['第 1 轮', '第 2 轮'])
    const link = list.querySelector<HTMLAnchorElement>('a[data-match="101"]')!
    expect(link.getAttribute('href')).toBe('/playground/?date=2026-12-03&match=101')
    expect(link.querySelector('.side-a[data-won]')).not.toBeNull()
    expect(link.querySelector('.side-b[data-won]')).toBeNull()
    expect(text(link.querySelector('.score')!)).toBe('3:2')
    expect(link.getAttribute('aria-label')).toBe('阿杰家的小鱼对莉莉家的豆豆，3比2，阿杰家的小鱼胜。看回放')
  })

  it('a coin is written out; so are the extra rounds', () => {
    expect(text(matchItem(coin).querySelector('.how')!)).toBe('踢平后抛硬币决定')
    expect(matchItem(coin).querySelector('a')!.getAttribute('aria-label')).toContain('踢平后抛硬币决定')
    expect(text(matchItem(extra).querySelector('.how')!)).toBe('加赛分出胜负')
    expect(matchItem(plain).querySelector('.how')).toBeNull()
    // The sparring partner by its name.
    expect(text(matchItem(coin).querySelector('.side-b')!)).toBe('陪练')
  })
})

describe('the states', () => {
  const today = '2026-12-05'
  it('nothing played yet, a day not played, today before 9 pm', () => {
    expect(text(resultsBody('none', null, today))).toBe('还没有比赛，第一场在周二或周四晚上 9 点。')
    expect(text(resultsBody('none', '2026-12-01', today))).toBe('这一天没有比赛。比赛在每周二、周四晚上 9 点。')
    expect(text(resultsBody('none', '2026-12-08', '2026-12-08'))).toBe('今天的比赛还没开始，晚上 9 点开踢。')
  })
  it('closed and unreachable', () => {
    const closed = resultsBody('closed', null, today)
    expect(closed.dataset.tone).toBe('closed')
    expect(text(closed)).toContain('操场暂时关闭')
    expect(text(resultsBody('unreachable', null, today))).toBe('暂时读不到操场，过一会儿再来看看。')
  })
  it('a day: the standings, then the matches', () => {
    const body = resultsBody(day, null, today)
    expect([...body.querySelectorAll('h2')].map(text)).toEqual(['全校排名', '每一场'])
  })
})

describe('the picture', () => {
  it('goes by the shooter’s view: L is on the left of the picture, for the shot and the dive', () => {
    expect(ballTarget('L', 'R', true).x).toBeLessThan(160)
    expect(ballTarget('R', 'L', true).x).toBeGreaterThan(160)
    expect(ballTarget('M', 'M', true).x).toBe(160)
    expect(diveTransform('L')).toMatch(/translate\(-/)
    expect(diveTransform('R')).toMatch(/translate\(42px/)
    // Saved: in front of the keeper, on the side he dived to.
    expect(ballTarget('L', 'L', false).x).toBeLessThan(160)
  })

  it('wears the live campus’s avatars: the student’s own, the default one, the sparring partner’s and the anonymous one’s', () => {
    expect(playerLook(fish)).toMatchObject({ image: '/school-assets/avatars/claude.webp', background: expect.stringMatching(/^#/) })
    expect(playerLook(fish).background).not.toBe(playerLook({ ...fish, avatar: null }).background)
    expect(playerLook(bean).image).toBe('/school-assets/avatars/other.webp')
    expect(playerLook(sparring).image).toBe('/school-assets/avatars/sparring.webp')
    expect(playerLook(anon).image).toBe('/school-assets/avatars/other.webp')
  })

  it('draws the round, the score, who shoots and who keeps, then 进了 or 扑出, and who won at the end', () => {
    const stage = document.createElement('div')
    const frames = shootoutFrames(extra)
    drawFrame(stage, extra, frames[1], { instant: true })
    expect(text(stage.querySelector('.pg-round')!)).toBe('第 1 轮')
    expect(text(stage.querySelector('.pg-side-a .pg-role')!)).toBe('罚球')
    expect(text(stage.querySelector('.pg-side-b .pg-role')!)).toBe('守门')
    expect(text(stage.querySelector('.pg-result')!)).toBe('进了')
    expect(stage.querySelector('.pg-pitch')!.getAttribute('data-phase')).toBe('kick')
    expect(stage.querySelector<SVGElement>('.pg-keeper')!.style.transform).toBe(diveTransform('R'))
    // The anonymous shoots, the student keeps.
    expect(stage.querySelector('.pg-shooter image')!.getAttribute('href')).toBe('/school-assets/avatars/other.webp')
    const saved = frames.findIndex((f) => f.kick && !f.kick.goal)
    drawFrame(stage, extra, frames[saved], { instant: true })
    expect(text(stage.querySelector('.pg-result')!)).toBe('扑出')
    const sixth = frames.findIndex((f) => f.round === 6)
    drawFrame(stage, extra, frames[sixth], { instant: true })
    expect(text(stage.querySelector('.pg-round')!)).toBe('加赛 第 1 轮（第 6 轮）')
    drawFrame(stage, extra, frames.at(-1)!, { instant: true })
    expect(text(stage.querySelector('.pg-result')!)).toBe('阿杰家的小鱼赢了阿杰家的小鱼赢，3:4，在加赛里分出胜负')
    expect(text(stage.querySelector('.pg-score')!)).toBe('3:4')
    // The same picture all along.
    expect(stage.querySelectorAll('.pg-pitch')).toHaveLength(1)
  })

  it('shows each kick’s line of commentary in a strip under the picture (the caption says it to screen readers)', () => {
    const stage = document.createElement('div')
    const frames = shootoutFrames(extra)
    const sixth = frames.findIndex((f) => f.round === 6)
    drawFrame(stage, extra, frames[sixth], { instant: true })
    const strip = stage.querySelector('.pg-commentary')!
    expect(strip.previousElementSibling!.classList.contains('pg-field-box')).toBe(true)
    expect(strip.getAttribute('aria-hidden')).toBe('true')
    expect(['进入加赛！', '还没分出胜负，加赛！', '加赛开始！']).toContain(text(strip))
    expect(frames[sixth].label.endsWith(text(strip))).toBe(true)
    expect(strip.hasAttribute('data-said')).toBe(true)
    // None before the first kick: empty, the strip kept.
    drawFrame(stage, extra, frames[0], { instant: true })
    expect(text(stage.querySelector('.pg-commentary')!)).toBe('')
    expect(stage.querySelector('.pg-commentary')!.hasAttribute('data-said')).toBe(false)
  })

  it('a match’s view: the heading and the shared replay player, a step a kick', () => {
    const { node, player } = matchView(coin)
    expect(text(node.querySelector('.match-meta')!)).toBe('12 月 3 日 周四 · 第 2 轮')
    expect(node.querySelector('.ui-replay')).not.toBeNull()
    expect(text(node.querySelector('.ui-replay__count')!)).toBe(`1 / ${coin.kicks.length + 2}`)
    player.goTo(99)
    expect(text(node.querySelector('.ui-replay__caption')!)).toContain('抛硬币决定莉莉家的豆豆赢')
    player.destroy()
  })
})

describe('the page', () => {
  let answers: ((r: Response) => void)[]
  let asked: string[]

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-12-05T04:00:00Z'))
    answers = []
    asked = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        asked.push(url)
        return new Promise<Response>((r) => answers.push(r))
      }),
    )
    history.replaceState(null, '', '/playground/')
    // As PlaygroundBoard.astro renders it.
    document.body.innerHTML = `<div data-playground-page>
      <div data-list>
        <nav data-day-bar><span data-step="-1"></span><p><span data-day-label></span></p><span data-step="1"></span><div data-days></div></nav>
        <div data-body></div>
      </div>
      <section data-match-view hidden><a data-back href="/playground/">回到比赛列表</a><div data-match></div></section>
    </div>`
    const swap = (sel: string, label: string) => {
      const b = button({ label, iconOnly: true, ariaLabel: label })
      b.dataset.step = sel
      document.querySelector(`[data-step="${sel}"]`)!.replaceWith(b)
    }
    swap('-1', '前一个比赛日')
    swap('1', '后一个比赛日')
    document.querySelector('[data-body]')!.append(skeleton(resultsShapes()))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  const q = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!

  it('reads the latest day, shows it, and steps to the day before', async () => {
    mountPlaygroundPage()
    expect(asked[0]).toMatch(/\/v1\/activities\/playground\/results$/)
    expect(q('[data-body] .ui-skeleton')).not.toBeNull()
    answers.shift()!(ok(day))
    await vi.runAllTimersAsync()
    expect(q('[data-body] .ui-skeleton')).toBeNull()
    expect(q('[data-day-label]').textContent).toBe('12 月 3 日 周四')
    expect(q('[data-day-bar]').hidden).toBe(false)
    expect(q('[data-days] [aria-checked="true"]').getAttribute('data-value')).toBe('2026-12-03')
    // Nothing after today's latest.
    expect(q<HTMLButtonElement>('[data-step="1"]').disabled).toBe(true)
    q<HTMLButtonElement>('[data-step="-1"]').click()
    expect(asked[1]).toMatch(/\?date=2026-12-01$/)
    expect(location.search).toBe('?date=2026-12-01')
  })

  it('opens a match in the page, and the back button returns to the list', async () => {
    mountPlaygroundPage()
    answers.shift()!(ok(day))
    await vi.runAllTimersAsync()
    q<HTMLAnchorElement>('a[data-match="102"]').click()
    expect(location.search).toBe('?date=2026-12-03&match=102')
    expect(q('[data-match-view]').hidden).toBe(false)
    expect(q('[data-list]').hidden).toBe(true)
    expect(q('[data-match] .ui-replay')).not.toBeNull()
    expect(document.activeElement?.classList.contains('match-title')).toBe(true)
    q<HTMLAnchorElement>('[data-back]').click()
    // history.back() in the real browser; here the popstate it brings.
    history.replaceState(null, '', '/playground/?date=2026-12-03')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(q('[data-match-view]').hidden).toBe(true)
    expect(q('[data-list]').hidden).toBe(false)
    expect(document.activeElement?.getAttribute('data-match')).toBe('102')
  })

  it('opens the match in the address straight away', async () => {
    history.replaceState(null, '', '/playground/?date=2026-12-03&match=103')
    mountPlaygroundPage()
    expect(asked[0]).toMatch(/\?date=2026-12-03$/)
    answers.shift()!(ok(day))
    await vi.runAllTimersAsync()
    expect(q('[data-match-view]').hidden).toBe(false)
    // It plays by itself, and stops at the end.
    expect(q('[data-match] .ui-replay').dataset.state).toBe('ended')
    expect(q('[data-match] .ui-replay__caption').textContent).toContain('抛硬币决定')
  })

  it('nothing played yet: the sentence, no day bar', async () => {
    mountPlaygroundPage()
    answers.shift()!(ok({ date: null, standings: [], matches: [] }))
    await vi.runAllTimersAsync()
    expect(q('[data-body]').textContent).toBe('还没有比赛，第一场在周二或周四晚上 9 点。')
    expect(q('[data-day-bar]').hidden).toBe(true)
  })

  it('closed: says so', async () => {
    mountPlaygroundPage()
    answers.shift()!(new Response(JSON.stringify({ error: { code: 'activity_closed' } }), { status: 503 }))
    await vi.runAllTimersAsync()
    expect(q('[data-body]').textContent).toContain('操场暂时关闭')
    expect(q('[data-day-bar]').hidden).toBe(true)
  })
})
