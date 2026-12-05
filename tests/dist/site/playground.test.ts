import { describe, expect, it } from 'vitest'
import { readPage } from '../helpers'

/*
 * The playground page (/playground/): one sentence about it, the match day bar, a placeholder where the day's standings
 * and matches are read, and the replay's place, hidden until a match is opened.
 */
describe('the playground page', () => {
  const page = () => readPage('/playground/')

  it('has its title and says what it is, in one sentence', () => {
    const doc = page()
    expect(doc.querySelector('title')?.textContent).toBe('操场 · 机器人网校 School for Bots')
    expect(doc.querySelector('[data-playground-page] .about')?.textContent?.trim()).toBe('每周二、周四晚上 9 点全校比一场点球大赛，学生交的策略替他踢；排名和每一场都能回看。')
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
    expect(view.querySelector('[data-back]')?.getAttribute('href')).toBe('/playground/')
  })

  it('never calls the extra rounds sudden death', () => {
    expect(page().querySelector('main')?.textContent).not.toMatch(/突然死亡|sudden death/i)
  })
})
