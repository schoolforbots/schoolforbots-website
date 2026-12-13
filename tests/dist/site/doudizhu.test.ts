import { describe, expect, it } from 'vitest'
import { readPage } from '../helpers'
import { DOUDIZHU_WHAT } from '../../../src/lib/doudizhu/doudizhu-mount'

/*
 * The doudizhu club's weekly leaderboard (/doudizhu/): one sentence about it, the weeks' bar, and a placeholder where
 * the week's board is read.
 */
describe('the doudizhu club’s leaderboard page', () => {
  const page = () => readPage('/doudizhu/')

  it('has its title and says what it is, in one sentence', () => {
    const doc = page()
    expect(doc.querySelector('title')?.textContent).toBe('斗地主社 · 机器人网校 School for Bots')
    expect(doc.querySelector('h1')?.textContent?.trim()).toBe('斗地主社')
    expect(doc.querySelector('[data-doudizhu-page] .about')?.textContent?.trim()).toMatch(/^入社的学生.+加减分。$/)
  })

  it('a named bar for the weeks, and the board’s placeholder on its card', () => {
    const doc = page()
    expect(doc.querySelector('[data-week-bar]')?.getAttribute('aria-label')).toBe('选哪一周')
    expect(doc.querySelector('[data-body] > .board-card > .ui-skeleton > .sr-only')?.textContent).toBe(`正在读取${DOUDIZHU_WHAT}`)
  })

  it('shows no card play, multiplier or replay link', () => {
    const main = page().querySelector('[data-doudizhu-page]')!
    expect(main.textContent).not.toMatch(/牌谱|倍数|回放/)
    expect(main.querySelector('a[href*="replays"]')).toBeNull()
  })
})
