import { describe, expect, it } from 'vitest'
import { readPage } from '../helpers'
import { navLinks } from '../../../src/config/nav'

/*
 * The replays page (/replays/): only for signed-in parents, so kept out of search and out of the top bar's links; a
 * placeholder until the sign-in is read, the list and the replay hidden until then, and the ways to it for a parent
 * who is signed in.
 */
describe('the replays page', () => {
  const page = () => readPage('/replays/')

  it('has its title, is kept out of search, and says what it is in one sentence', () => {
    const doc = page()
    expect(doc.querySelector('title')?.textContent).toBe('回放 · 机器人网校 School for Bots')
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex')
    expect(doc.querySelector('[data-replays-page] .about')?.textContent?.trim()).toBe('自家孩子最近 7 天上过的课和打过的斗地主，都能一步一步回看。只有登录的家长看得到。')
  })

  it('shows a placeholder until the sign-in is read; the list and the replay hidden', () => {
    const doc = page()
    expect(doc.querySelector('[data-replays-page] [data-body] .ui-skeleton')).not.toBeNull()
    expect(doc.querySelector('[data-list]')?.hasAttribute('hidden')).toBe(true)
    expect(doc.querySelector('[data-replay-view]')?.hasAttribute('hidden')).toBe(true)
    expect(doc.querySelector('[data-replay-view] [data-back]')?.getAttribute('href')).toBe('/replays/')
  })

  it('chooses the kind with the shared switch: 上课 or 斗地主', () => {
    const kinds = page().querySelector('[data-kinds] .ui-segmented')!
    expect(kinds.getAttribute('aria-label')).toBe('回放的类别')
    expect([...kinds.querySelectorAll('.ui-segmented__option')].map((o) => [o.getAttribute('data-value'), o.textContent?.trim()])).toEqual([
      ['class', '上课'],
      ['doudizhu', '斗地主'],
    ])
  })

  it('is not among the top bar’s links, but in the signed-in parent’s card and on the sign-in page', () => {
    expect(JSON.stringify(navLinks)).not.toContain('/replays/')
    const home = readPage('/')
    expect(home.querySelector('header a[href="/replays/"]:not([data-account-replays])')).toBeNull()
    const cards = [...home.querySelectorAll('[data-parent-account] [data-account-in]')]
    expect(cards).toHaveLength(2)
    for (const c of cards) expect(c.querySelector('a[data-account-replays]')?.getAttribute('href')).toBe('/replays/')
    expect(readPage('/login/').querySelector('[data-step="done"] a[data-replays-link]')?.getAttribute('href')).toBe('/replays/')
  })
})
