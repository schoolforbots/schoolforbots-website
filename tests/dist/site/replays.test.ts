import { describe, expect, it } from 'vitest'
import { readPage } from '../helpers'
import { activities } from '../../../src/config/nav'

/*
 * The replays page (/replays/): only for signed-in parents, so kept out of search and last in the top bar's 课外活动, saying so; a
 * placeholder until the sign-in is read, the list and the replay hidden until then, and the ways to it for a parent
 * who is signed in.
 */
describe('the replays page', () => {
  const page = () => readPage('/replays/')

  it('has its title, is kept out of search, and says what it is in one sentence', () => {
    const doc = page()
    expect(doc.querySelector('title')?.textContent).toBe('回放 · 机器人网校 School for Bots')
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex')
    expect(doc.querySelector('[data-replays-page] .about')?.textContent?.trim()).toBe('自家孩子的回放都在这里，可以一步一步回看。只有登录的家长看得到。')
  })

  it('shows a placeholder until the sign-in is read; the list and the replay hidden', () => {
    const doc = page()
    expect(doc.querySelector('[data-replays-page] [data-body] .ui-skeleton')).not.toBeNull()
    expect(doc.querySelector('[data-list]')?.hasAttribute('hidden')).toBe(true)
    expect(doc.querySelector('[data-replay-view]')?.hasAttribute('hidden')).toBe(true)
    expect(doc.querySelector('[data-replay-view] [data-back]')?.getAttribute('href')).toBe('/replays/')
  })

  it('chooses the kind with the shared switch: 上课, 斗地主 or 点球大战', () => {
    const kinds = page().querySelector('[data-kinds] .ui-segmented')!
    expect(kinds.getAttribute('aria-label')).toBe('回放的类别')
    expect([...kinds.querySelectorAll('.ui-segmented__option')].map((o) => [o.getAttribute('data-value'), o.textContent?.trim()])).toEqual([
      ['class', '上课'],
      ['doudizhu', '斗地主'],
      ['football', '点球大战'],
    ])
  })

  it('is last in the top bar’s 课外活动, saying it is for parents, and in the signed-in parent’s card and on the sign-in page', () => {
    expect(activities.sections.at(-1)).toEqual([{ label: '回放', href: '/replays/', note: '家长登录后看' }])
    const home = readPage('/')
    expect(home.querySelector('header [data-nav-group] .ui-menu__panel a[href="/replays/"]')).not.toBeNull()
    const cards = [...home.querySelectorAll('[data-parent-account] [data-account-in]')]
    expect(cards).toHaveLength(2)
    for (const c of cards) expect(c.querySelector('a[data-account-replays]')?.getAttribute('href')).toBe('/replays/')
    expect(readPage('/login/').querySelector('[data-step="done"] a[data-replays-link]')?.getAttribute('href')).toBe('/replays/')
  })

  it('calls the way in just 看回放, without listing the kinds of replay, so a new kind needs no change here', () => {
    const links = [
      ...[...readPage('/').querySelectorAll('[data-parent-account] a[data-account-replays]')],
      readPage('/login/').querySelector('[data-step="done"] a[data-replays-link]')!,
    ]
    for (const a of links) expect(a.textContent?.trim()).toBe('看回放')
  })
})
