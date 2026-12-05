// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FEED_SIZE, newNotesLabel, unseenNotes, WallFeed, wallHref } from '../../../src/lib/wall/wall-feed'
import type { WallNote, WallPage } from '../../../src/lib/wall/wall'

const named = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼', aiType: null, avatar: null }
const anon = { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null }
// What the eye reads: a student name's sentence for screen readers left out.
const text = (el: Element | null | undefined) => (el ? seen(el) : undefined)?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only').forEach((x) => x.remove())
  return c as unknown as T
}
const NOW = new Date('2026-12-04T12:00:00Z')

const note = (id: number, extra: Partial<WallNote> = {}): WallNote => ({
  id,
  student: id % 2 ? anon : named,
  text: `第 ${id} 句`,
  createdAt: new Date(NOW.getTime() - (100 - id) * 60_000).toISOString(),
  replyTo: null,
  ...extra,
})
/** A wall's page with the notes 1..n, newest first as the school sends them. */
const pageOf = (ids: number[]): WallPage => ({
  wall: { id: 'school', name: '全校', noteCount: ids.length, latestAt: null },
  notes: [...ids].sort((a, b) => b - a).map((id) => note(id)),
})
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
/** The ids a..b. */
const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const F = FEED_SIZE

describe('the message wall on the live page', () => {
  let box: HTMLElement
  beforeEach(() => {
    vi.useFakeTimers()
    box = document.createElement('div')
    document.body.replaceChildren(box)
  })
  afterEach(() => vi.useRealTimers())

  it('finds the notes not seen before, oldest first', () => {
    const page = pageOf([1, 2, 3, 4, 5])
    expect(unseenNotes(page.notes, new Set([1, 2, 3])).map((n) => n.id)).toEqual([4, 5])
    expect(unseenNotes(page.notes, new Set([1, 2, 3, 4, 5]))).toEqual([])
  })

  it('shows the latest notes at once on the first read, the newest at the bottom, and no more than it keeps', () => {
    const feed = new WallFeed(box, { still: false, now: () => NOW })
    feed.show(pageOf(upTo(F + 12)))
    expect(feed.shown).toEqual(upTo(F + 12).slice(-FEED_SIZE))
    expect(box.querySelectorAll('.note')).toHaveLength(FEED_SIZE)
    // The first ones are not new: they do not pop in, and a screen reader is told only of those that come later.
    expect(box.querySelector('.note.enter')).toBeNull()
    expect(box.querySelector('ol')?.getAttribute('aria-live')).toBe('polite')
  })

  it('brings in only the notes new on a re-read, one after another, and drops the oldest', () => {
    const feed = new WallFeed(box, { still: false, gapMs: 1000, now: () => NOW })
    feed.show(pageOf(upTo(F + 2)))
    feed.show(pageOf(upTo(F + 5)))
    expect(feed.shown).toEqual(span(4, F + 3))
    expect(box.querySelector('.note.enter')?.getAttribute('data-note')).toBe(String(F + 3))
    vi.advanceTimersByTime(1000)
    expect(feed.shown.at(-1)).toBe(F + 4)
    vi.advanceTimersByTime(1000)
    expect(feed.shown).toEqual(span(6, F + 5))
    // Read again with nothing new: nothing comes in.
    feed.show(pageOf(upTo(F + 5)))
    vi.advanceTimersByTime(5000)
    expect(feed.shown).toEqual(span(6, F + 5))
  })

  it('never brings in an older note that was on the first page but not shown', () => {
    const feed = new WallFeed(box, { still: false, now: () => NOW })
    feed.show(pageOf(upTo(F + 12)))
    feed.show(pageOf(upTo(F + 12)))
    vi.runAllTimers()
    expect(feed.shown).toEqual(upTo(F + 12).slice(-FEED_SIZE))
  })

  it('brings in at most as many as it keeps after a long while away', () => {
    const feed = new WallFeed(box, { still: true, now: () => NOW })
    feed.show(pageOf(upTo(3)))
    feed.show(pageOf(upTo(F + 50)))
    vi.runAllTimers()
    expect(feed.shown).toEqual(upTo(F + 50).slice(-FEED_SIZE))
    // Without movement, nothing is set to pop in.
    expect(box.querySelector('.note.enter')).toBeNull()
  })

  /** The window the bubbles scroll in, given a size: happy-dom lays nothing out. */
  function sized(height: number, content: number) {
    const s = box.querySelector<HTMLElement>('.feed-scroll')!
    let top = 0
    Object.defineProperty(s, 'clientHeight', { configurable: true, get: () => height })
    Object.defineProperty(s, 'scrollHeight', { configurable: true, get: () => content })
    Object.defineProperty(s, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => (top = Math.max(0, Math.min(v, content - height))) })
    return s
  }
  const newButton = () => box.querySelector<HTMLButtonElement>('.feed-new')!

  it('keeps the bubbles in a window that scrolls, reachable with the keyboard, at the newest to begin with', () => {
    const feed = new WallFeed(box, { still: true, now: () => NOW })
    feed.show(pageOf(upTo(5)))
    const s = box.querySelector<HTMLElement>('.feed-scroll')!
    expect(s.querySelector('ol.feed')).not.toBeNull()
    expect(s.tabIndex).toBe(0)
    expect(s.getAttribute('role')).toBe('region')
    expect(s.getAttribute('aria-label')).toContain('全校留言墙')
    expect(newButton().hidden).toBe(true)
    expect(newButton().classList.contains('ui-button')).toBe(true)
  })

  it('follows the newest notes while the reader is at the bottom', () => {
    const feed = new WallFeed(box, { still: true, now: () => NOW })
    feed.show(pageOf(upTo(5)))
    const s = sized(300, 1000)
    s.scrollTop = 690 // within reach of the bottom
    feed.show(pageOf(upTo(6)))
    vi.runAllTimers()
    expect(feed.shown.at(-1)).toBe(6)
    expect(s.scrollTop).toBe(700)
    expect(feed.waiting).toBe(0)
    expect(newButton().hidden).toBe(true)
  })

  it('does not pull a reader scrolled up down to new notes: a button says how many came, and takes them there', () => {
    const feed = new WallFeed(box, { still: true, now: () => NOW })
    feed.show(pageOf(upTo(5)))
    const s = sized(300, 1000)
    s.scrollTop = 120
    feed.show(pageOf(upTo(7)))
    vi.runAllTimers()
    expect(feed.shown.slice(-2)).toEqual([6, 7])
    expect(s.scrollTop).toBe(120)
    expect(feed.waiting).toBe(2)
    expect(newButton().hidden).toBe(false)
    expect(text(newButton())).toBe(newNotesLabel(2))
    expect(newNotesLabel(2)).toBe('有 2 条新留言')
    newButton().click()
    expect(s.scrollTop).toBe(700)
    expect(feed.waiting).toBe(0)
    expect(newButton().hidden).toBe(true)
  })

  it('forgets the notes waiting once the reader scrolls down to them', () => {
    const feed = new WallFeed(box, { still: true, now: () => NOW })
    feed.show(pageOf(upTo(5)))
    const s = sized(300, 1000)
    s.scrollTop = 0
    feed.show(pageOf(upTo(6)))
    vi.runAllTimers()
    expect(feed.waiting).toBe(1)
    s.scrollTop = 400
    s.dispatchEvent(new Event('scroll'))
    expect(feed.waiting).toBe(1)
    s.scrollTop = 700
    s.dispatchEvent(new Event('scroll'))
    expect(feed.waiting).toBe(0)
    expect(newButton().hidden).toBe(true)
  })

  it('keeps no more than it keeps while the reader is scrolled up, and new ones still wait for them', () => {
    const feed = new WallFeed(box, { still: true, now: () => NOW })
    feed.show(pageOf(upTo(F)))
    const s = sized(300, 3000)
    s.scrollTop = 0
    feed.show(pageOf(upTo(F + 3)))
    vi.runAllTimers()
    expect(feed.shown).toEqual(span(4, F + 3))
    expect(feed.waiting).toBe(3)
  })

  it('drops a note taken down', () => {
    const feed = new WallFeed(box, { still: false, now: () => NOW })
    feed.show(pageOf(upTo(5)))
    feed.show(pageOf([1, 2, 4, 5]))
    expect(feed.shown).toEqual([1, 2, 4, 5])
  })

  it('shows who wrote a note, when, what it answers, and its words as text', () => {
    const feed = new WallFeed(box, { still: false, now: () => NOW })
    const page = pageOf([1])
    page.notes = [
      note(3, { text: '<b>我也觉得</b>', replyTo: { id: 2, gone: false, student: named, excerpt: '今天的诗乐好难' } }),
      note(2, { replyTo: { id: 1, gone: true, student: null, excerpt: '原留言已经不在了' } }),
    ]
    feed.show(page)
    const items = [...box.querySelectorAll('.note')]
    expect(items.map((li) => text(li.querySelector('.who')))).toEqual(['阿杰家的小鱼#0037', '匿名同学'])
    expect(text(items[0]?.querySelector('.ui-bubble__quote'))).toBe('回复：原留言已经不在了')
    expect(text(items[1]?.querySelector('.ui-bubble__quote'))).toBe('回复 阿杰家的小鱼#0037：今天的诗乐好难')
    expect(items[1]?.querySelector('.ui-bubble__text b')).toBeNull()
    expect(items[1]?.querySelector('.ui-bubble__text')?.children).toHaveLength(0)
    expect(text(items[1]?.querySelector('.ui-bubble__text'))).toBe('<b>我也觉得</b>')
    expect(items[1]?.querySelector('time')?.getAttribute('datetime')).toBe(page.notes[0]!.createdAt)
  })

  it('says when the wall is not open yet, cannot be read, or is empty', () => {
    const feed = new WallFeed(box, { still: false, now: () => NOW })
    feed.show('closed')
    expect(text(box)).toContain('留言墙还没有开放')
    feed.show('unreachable')
    expect(text(box)).toBe('暂时读不到留言墙，过一会儿再来看看。')
    feed.show({ ...pageOf([]), notes: [] })
    expect(text(box)).toBe('全校的留言墙上还没有留言。')
    // Another wall chosen and slow to come: the placeholder bubbles, nothing known of the wall before.
    feed.show(pageOf(upTo(3)))
    feed.wait()
    expect(box.querySelector('.ui-skeleton')).not.toBeNull()
    expect(feed.shown).toEqual([])
  })

  it('keeps what it shows on reset, until the next page', () => {
    const feed = new WallFeed(box, { still: true, now: () => NOW })
    feed.show(pageOf(upTo(3)))
    feed.reset()
    expect(box.querySelectorAll('.note')).toHaveLength(3)
    feed.show(pageOf([7]))
    expect([...box.querySelectorAll('.note')].map((li) => (li as HTMLElement).dataset.note)).toEqual(['7'])
  })

  it('keeps the notes it shows when a re-read fails', () => {
    const feed = new WallFeed(box, { still: false, now: () => NOW })
    feed.show(pageOf(upTo(3)))
    feed.show('unreachable')
    expect(feed.shown).toEqual([1, 2, 3])
  })

  it('leads to the whole wall, naming it in the address when it is not the whole school’s', () => {
    expect(wallHref('school')).toBe('/wall/')
    expect(wallHref('junior')).toBe('/wall/?wall=junior')
  })
})
