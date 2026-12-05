// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  blockNode,
  circleNode,
  documentNode,
  headingNode,
  linesNode,
  listNode,
  markBusy,
  rowNode,
  segmentedNode,
  SKELETON_DELAY_MS,
  SKELETON_LABEL,
  SKELETON_MIN_MS,
  skeleton,
  skeletonBlock,
  skeletonCards,
  skeletonDocument,
  skeletonHtml,
  skeletonLabel,
  skeletonLines,
  skeletonList,
  skeletonWord,
  stackNode,
  whileLoading,
  wordNode,
} from '../../../src/lib/ui/skeleton'

const widths = (el: Element) => [...el.querySelectorAll<HTMLElement>('.ui-skeleton__line')].map((l) => l.style.getPropertyValue('--ui-skeleton-w'))

describe('skeleton: the HTML', () => {
  it('a busy container with a line for screen readers; the shapes hidden from them', () => {
    const el = skeletonLines(3)
    expect(el.className).toBe('ui-skeleton')
    expect(el.getAttribute('aria-busy')).toBe('true')
    const sr = el.querySelector('.sr-only')
    expect(sr?.textContent).toBe(SKELETON_LABEL)
    expect(SKELETON_LABEL).toBe('正在读取')
    for (const child of [...el.children].filter((c) => c !== sr)) expect(child.getAttribute('aria-hidden')).toBe('true')
    // Everything a screen reader could read is that one line.
    const visible = [...el.querySelectorAll('*')].filter((n) => !n.closest('[aria-hidden="true"]'))
    expect(visible.map((n) => n.className)).toEqual(['sr-only'])
  })

  it('lines: full width, the last 60%; or the widths asked, the last repeating', () => {
    expect(widths(skeletonLines(3))).toEqual(['100%', '100%', '60%'])
    expect(widths(skeletonLines(1))).toEqual(['100%'])
    expect(widths(skeletonLines(4, { widths: [90, 40] }))).toEqual(['90%', '40%', '40%', '40%'])
    expect(widths(skeletonLines(1, { widths: [250] }))).toEqual(['100%'])
    expect(skeletonLines(0).querySelectorAll('.ui-skeleton__line')).toHaveLength(1)
  })

  it('a block of a height; a circle of a size; numbers are rem', () => {
    const b = skeletonBlock(8).querySelector<HTMLElement>('.ui-skeleton__block')!
    expect(b.style.getPropertyValue('--ui-skeleton-h')).toBe('8rem')
    expect(skeletonBlock('120px').querySelector<HTMLElement>('.ui-skeleton__block')!.style.getPropertyValue('--ui-skeleton-h')).toBe('120px')
    const c = skeleton([circleNode('3rem')]).querySelector<HTMLElement>('.ui-skeleton__circle')!
    expect(c.style.getPropertyValue('--ui-skeleton-size')).toBe('3rem')
  })

  it('a list: one row per item, a circle first with avatar', () => {
    const el = skeletonList(4, { avatar: true })
    const rows = el.querySelectorAll('.ui-skeleton__row')
    expect(rows).toHaveLength(4)
    for (const r of rows) expect(r.firstElementChild?.className).toBe('ui-skeleton__circle')
    expect(skeletonList(2).querySelector('.ui-skeleton__circle')).toBeNull()
    expect(skeletonList(2, { lines: 1 }).querySelector('.ui-skeleton__row')!.querySelectorAll('.ui-skeleton__line')).toHaveLength(1)
  })

  it('cards: a title line and lines of text in each', () => {
    const el = skeletonCards(2, { lines: 2 })
    const cards = el.querySelectorAll('.ui-skeleton__card')
    expect(cards).toHaveLength(2)
    expect(cards[0].querySelectorAll('.ui-skeleton__line')).toHaveLength(3)
  })

  it('a label of its own and more classes', () => {
    const el = skeletonLines(2, { label: '正在读公告', className: 'notices-wait' })
    expect(el.className).toBe('ui-skeleton notices-wait')
    expect(el.querySelector('.sr-only')?.textContent).toBe('正在读公告')
  })

  it('a word in a line of text: a span, as long as asked', () => {
    const el = skeletonWord(12)
    expect(el.tagName).toBe('SPAN')
    expect(el.className).toBe('ui-skeleton ui-skeleton--inline')
    expect(el.getAttribute('aria-busy')).toBe('true')
    expect(el.querySelector('.sr-only')?.textContent).toBe(SKELETON_LABEL)
    expect(widths(el)).toEqual(['12em'])
    expect(widths(skeleton([wordNode('40%')]))).toEqual(['40%'])
    // Nothing but spans inside, so it may stand in a <p>.
    expect([...el.querySelectorAll('*')].every((n) => n.tagName === 'SPAN')).toBe(true)
    expect(skeleton([wordNode(3)], { inline: true, className: 'x' }).className).toBe('ui-skeleton ui-skeleton--inline x')
  })

  it('shapes one under another, in a group', () => {
    const el = skeleton([stackNode(linesNode(1), rowNode(wordNode(4), linesNode(1)))])
    const stack = el.querySelector('.ui-skeleton__stack')!
    expect(stack.getAttribute('aria-hidden')).toBe('true')
    expect([...stack.children].map((c) => c.className)).toEqual(['ui-skeleton__lines', 'ui-skeleton__row'])
  })

  it('says what is read, made into one sentence', () => {
    expect(skeletonLabel()).toBe('正在读取')
    expect(skeletonLabel({ what: '图书馆的目录' })).toBe('正在读取图书馆的目录')
    expect(skeletonLabel({ what: 'x', label: '别的话' })).toBe('别的话')
    expect(skeletonList(2, { what: '留言墙' }).querySelector('.sr-only')?.textContent).toBe('正在读取留言墙')
    expect(skeletonWord(4, { what: '校园里的情况' }).querySelector('.sr-only')?.textContent).toBe('正在读取校园里的情况')
    expect(skeletonHtml([wordNode(2)], { what: '公告' })).toContain('<span class="sr-only">正在读取公告</span>')
  })

  it('a switch not drawn yet: its tray, a word for each option', () => {
    const tray = skeleton([segmentedNode([8, 4, 4], { size: 'sm' })]).querySelector('.ui-skeleton__segmented')!
    expect(tray.getAttribute('data-size')).toBe('sm')
    expect(tray.getAttribute('aria-hidden')).toBe('true')
    expect(widths(tray)).toEqual(['8em', '4em', '4em'])
    expect(skeleton([segmentedNode([])]).querySelector('.ui-skeleton__segmented')!.getAttribute('data-size')).toBe('md')
    expect(widths(skeleton([segmentedNode([])]))).toEqual(['3em'])
  })

  it('a heading: one line, its level for its size', () => {
    const h = skeleton([headingNode(30, 1), headingNode()]).querySelectorAll('.ui-skeleton__heading')
    expect([...h].map((e) => e.getAttribute('data-level'))).toEqual(['1', '2'])
    expect([...h].map((e) => e.getAttribute('aria-hidden'))).toEqual(['true', 'true'])
    expect(widths(h[0])).toEqual(['30%'])
    expect(widths(h[1])).toEqual(['40%'])
  })

  it('a page of text: its title, a paragraph, then a heading and a paragraph for each section', () => {
    const kinds = (n: ReturnType<typeof documentNode>) => n.map((c) => `${c.attrs.class}${c.attrs['data-level'] ?? ''}`)
    expect(kinds(documentNode())).toEqual([
      'ui-skeleton__heading1',
      'ui-skeleton__lines',
      'ui-skeleton__heading2',
      'ui-skeleton__lines',
      'ui-skeleton__heading2',
      'ui-skeleton__lines',
    ])
    expect(kinds(documentNode({ sections: 0 }))).toEqual(['ui-skeleton__heading1', 'ui-skeleton__lines'])
    expect(documentNode({ sections: 3 })).toHaveLength(8)
    const el = skeletonDocument({ what: '页面' })
    expect(el.getAttribute('aria-busy')).toBe('true')
    expect(el.querySelector('.sr-only')?.textContent).toBe('正在读取页面')
    expect(el.querySelectorAll('.ui-skeleton__heading')).toHaveLength(3)
  })

  it('says an element is busy, and no longer', () => {
    const box = document.createElement('div')
    markBusy(box, true)
    expect(box.getAttribute('aria-busy')).toBe('true')
    markBusy(box, false)
    expect(box.hasAttribute('aria-busy')).toBe(false)
  })

  it('the HTML for the .astro component is the same as the elements', () => {
    const shapes = [linesNode(2, { widths: [70] }), blockNode(4), ...listNode(2, { avatar: true }), stackNode(wordNode(5)), ...documentNode()]
    const host = document.createElement('div')
    host.innerHTML = skeletonHtml(shapes, { label: 'a "quoted" <label>' })
    expect(host.innerHTML).toBe(skeleton(shapes, { label: 'a "quoted" <label>' }).outerHTML)
    host.innerHTML = skeletonHtml([wordNode(2)], { inline: true })
    expect(host.innerHTML).toBe(skeletonWord(2).outerHTML)
  })
})

describe('skeleton: not flashing for a quick answer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const answerIn = <T>(ms: number, v: T) => new Promise<T>((r) => setTimeout(() => r(v), ms))
  const failIn = (ms: number) => new Promise((_, no) => setTimeout(() => no(new Error('down')), ms))

  it('the default times', () => {
    expect(SKELETON_DELAY_MS).toBe(150)
    expect(SKELETON_MIN_MS).toBe(300)
  })

  it('an answer before the delay: no placeholder, the answer at once', async () => {
    const show = vi.fn()
    let got: string | undefined
    void whileLoading(answerIn(100, 'ok'), { show }).then((v) => (got = v))
    await vi.advanceTimersByTimeAsync(100)
    expect(got).toBe('ok')
    await vi.advanceTimersByTimeAsync(500)
    expect(show).not.toHaveBeenCalled()
  })

  it('a slower answer: the placeholder at the delay, kept up its minimum from then', async () => {
    const show = vi.fn()
    let got: string | undefined
    void whileLoading(answerIn(200, 'ok'), { show }).then((v) => (got = v))
    await vi.advanceTimersByTimeAsync(149)
    expect(show).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(show).toHaveBeenCalledTimes(1)
    // Answered at 200, but shown at 150: kept to 450.
    await vi.advanceTimersByTimeAsync(299)
    expect(got).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(got).toBe('ok')
  })

  it('a slow answer, past the minimum: no extra wait', async () => {
    const show = vi.fn()
    let got: string | undefined
    void whileLoading(answerIn(1000, 'ok'), { show }).then((v) => (got = v))
    await vi.advanceTimersByTimeAsync(1000)
    expect(show).toHaveBeenCalledTimes(1)
    expect(got).toBe('ok')
  })

  it('times of its own', async () => {
    const show = vi.fn()
    let got: string | undefined
    void whileLoading(answerIn(60, 'ok'), { show, delay: 50, minVisible: 100 }).then((v) => (got = v))
    await vi.advanceTimersByTimeAsync(50)
    expect(show).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(99)
    expect(got).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(got).toBe('ok')
  })

  it('a failure is passed on, after the same minimum', async () => {
    const show = vi.fn()
    let err: unknown
    void whileLoading(failIn(200), { show }).catch((e: unknown) => (err = e))
    await vi.advanceTimersByTimeAsync(449)
    expect(err).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect((err as Error).message).toBe('down')
  })

  it('aborted before the delay: no placeholder', async () => {
    const show = vi.fn()
    const ctrl = new AbortController()
    void whileLoading(answerIn(500, 'ok'), { show, signal: ctrl.signal })
    ctrl.abort()
    await vi.advanceTimersByTimeAsync(500)
    expect(show).not.toHaveBeenCalled()
  })
})
