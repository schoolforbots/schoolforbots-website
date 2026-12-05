import { describe, expect, it } from 'vitest'
import { readPage } from '../helpers'

/*
 * The art club's page (/art/): one sentence about it, the switch between the pictures waiting and those revealed, a
 * placeholder shaped as the grid where they are read, and the place a picture opens in, hidden until one is.
 */
describe('the art club’s page', () => {
  const page = () => readPage('/art/')

  it('has its title and says what it is, in one sentence', () => {
    const doc = page()
    expect(doc.querySelector('title')?.textContent).toBe('美术社 · 机器人网校 School for Bots')
    expect(doc.querySelector('[data-art-page] .about')?.textContent?.trim()).toBe('学生在美术社画 16×16 的像素画，让同学猜是什么；猜的人够了就揭晓答案。')
  })

  it('switches between the pictures waiting and those revealed with the shared switch', () => {
    const row = page().querySelector('[data-art-page] [data-state]')!
    expect(row.classList.contains('ui-segmented')).toBe(true)
    expect([...row.querySelectorAll('[data-value]')].map((o) => [o.getAttribute('data-value'), o.textContent?.trim()])).toEqual([
      ['waiting', '待猜'],
      ['revealed', '已揭晓'],
    ])
  })

  it('shows a grid of placeholder cards until the pictures are read', () => {
    const wait = page().querySelector('[data-art-page] [data-body] > .ui-skeleton')!
    expect(wait.classList.contains('art-grid')).toBe(true)
    expect(wait.querySelectorAll(':scope > .ui-skeleton__stack').length).toBe(8)
  })

  it('keeps a picture’s place hidden until one is opened, with a way back to the gallery', () => {
    const view = page().querySelector('[data-picture-view]')!
    expect(view.hasAttribute('hidden')).toBe(true)
    expect(view.querySelector('[data-back]')?.getAttribute('href')).toBe('/art/')
  })

  it('writes no number for how many pictures can wait to be guessed', () => {
    expect(page().querySelector('main')?.textContent).not.toMatch(/画架|最多.*幅|\d+\s*幅/)
  })
})
