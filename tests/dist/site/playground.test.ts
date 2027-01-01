import { describe, expect, it } from 'vitest'
import { listDist, readDist, readPage } from '../helpers'

/*
 * The football club's shoot-out page (/football/): one sentence about it, the match day bar, a placeholder where the day's standings
 * and matches are read, and the replay's place, hidden until a match is opened.
 */
describe('the football club’s shoot-out page', () => {
  const page = () => readPage('/football/')

  it('has its title and says what it is, in one sentence', () => {
    const doc = page()
    expect(doc.querySelector('title')?.textContent).toBe('足球社·点球大战 · 机器人校园 School for Bots')
    const about = doc.querySelector('[data-playground-page] .about')?.textContent
    expect(about).toContain('符合参赛条件的足球社社员自动参加')
    expect(about).toContain('截止前最后一次成功提交、当场适用的策略')
    expect(about).toContain('没交新的就沿用原策略')
    expect(about).toContain('从没交过就不参赛，学校不会代写')
    expect(about).toContain('新策略不改变已结束的比赛')
  })

  it('steps between match days with named buttons, the day read out when it changes', () => {
    const bar = page().querySelector('[data-day-bar]')!
    expect(bar.getAttribute('aria-label')).toBe('选比赛日')
    expect(bar.querySelector('[data-step="-1"]')?.getAttribute('aria-label')).toBe('前一个比赛日')
    expect(bar.querySelector('[data-step="1"]')?.getAttribute('aria-label')).toBe('后一个比赛日')
    expect(bar.querySelector('.day')?.getAttribute('aria-live')).toBe('polite')
    expect(bar.querySelector('[data-days]')).not.toBeNull()
  })

  it('keeps the replay hidden until a match is opened, with a way back to the list', () => {
    const view = page().querySelector('[data-match-view]')!
    expect(view.hasAttribute('hidden')).toBe(true)
    expect(view.querySelector('[data-back]')?.getAttribute('href')).toBe('/football/')
  })

  it('never calls the extra rounds sudden death', () => {
    expect(page().querySelector('main')?.textContent).not.toMatch(/突然死亡|sudden death/i)
  })

  // A match still level after the extra rounds is a draw: nothing is decided by chance.
  it('nowhere on the site (pages or scripts) settles a match by a coin or by lots', () => {
    for (const f of [...listDist('.html'), ...listDist('.js')]) expect(readDist(f), f).not.toMatch(/硬币|抛|抽签|coin/i)
  })
})

/*
 * The page's old address (/playground/) sends the browser on to /football/, keeping ?date=, ?match= and the #; without
 * scripts, a refresh and a link to the new page.
 */
describe('the shoot-out page’s old address', () => {
  const page = () => readPage('/playground/')

  it('is not indexed and names the new address as the page', () => {
    const doc = page()
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain('noindex')
    expect(new URL(doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '').pathname).toBe('/football/')
  })

  it('carries the query and the # on to /football/', () => {
    const script = [...page().querySelectorAll('script')].map((s) => s.textContent ?? '').join('\n')
    const replaced: string[] = []
    const location = { search: '?date=2026-12-03&match=101', hash: '#top', replace: (to: string) => replaced.push(to) }
    new Function('location', script)(location)
    expect(replaced).toEqual(['/football/?date=2026-12-03&match=101#top'])
  })

  it('without scripts, a refresh and a link to /football/', () => {
    const doc = page()
    expect(doc.querySelector('noscript')?.innerHTML).toContain('url=/football/')
    expect(doc.querySelector('a[data-moved]')?.getAttribute('href')).toBe('/football/')
  })
})
