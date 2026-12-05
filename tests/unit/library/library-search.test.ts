// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findLessons, foundText, lessonTexts, MonthCache } from '../../../src/lib/library/library-search'
import { catalogShapes, foundBody, LIBRARY_WHAT, monthShapes, mountLibraryPage, subjectShapes } from '../../../src/lib/library/library-mount'
import type { LibraryEntry } from '../../../src/lib/library/library'
import { segmented } from '../../../src/lib/ui/segmented'
import { segmentedNode, skeleton } from '../../../src/lib/ui/skeleton'
import { search } from '../../../src/lib/ui/search'

const lesson = (id: number, date: string, division: LibraryEntry['division'], subject: string, title: string): LibraryEntry => ({ id: String(id), date, division, subject, title })
const DEC = [lesson(9, '2026-12-03', 'primary', '科学', '叶子'), lesson(10, '2026-12-03', 'senior', '化学', '生锈'), lesson(7, '2026-12-02', 'junior', '物理', '光的折射')]
const NOV = [lesson(3, '2026-11-20', 'junior', '物理', '光的反射'), lesson(2, '2026-11-19', 'primary', '语文', '秋天的雨')]
const OCT = [lesson(1, '2026-10-30', 'senior', '物理', '光电效应')]
const BY_MONTH: Record<string, LibraryEntry[]> = { '2026-12': DEC, '2026-11': NOV, '2026-10': OCT }
const MONTHS = Object.keys(BY_MONTH).map((month) => ({ month, count: BY_MONTH[month].length }))
const text = (n: Element | null) => n?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

/** The school's catalogue, as GET /v1/activities/library answers for a division and a month (the newest when none). */
function catalogFor(url: string) {
  const p = new URL(url).searchParams
  const division = p.get('division')
  const month = p.get('month') ?? '2026-12'
  const lessons = (BY_MONTH[month] ?? []).filter((l) => !division || l.division === division).map((l) => ({ ...l, divisionName: '' }))
  return { months: MONTHS, month, lessons }
}

describe('looking a lesson up: matching', () => {
  it('looks in the topic, the subject and the division', () => {
    expect(lessonTexts(DEC[2])).toEqual(['光的折射', '物理', '初中部'])
  })

  it('keeps the months in order, each with the lessons every word is in, leaving out months with none', () => {
    const months = Object.entries(BY_MONTH).map(([month, lessons]) => ({ month, lessons }))
    expect(findLessons(months, ['光']).map((m) => [m.month, m.lessons.map((l) => l.id)])).toEqual([
      ['2026-12', ['7']],
      ['2026-11', ['3']],
      ['2026-10', ['1']],
    ])
    expect(findLessons(months, ['物理', '初中']).map((m) => m.lessons.map((l) => l.id))).toEqual([['7'], ['3']])
    expect(findLessons(months, ['小学部']).map((m) => m.month)).toEqual(['2026-12', '2026-11'])
    expect(findLessons(months, ['没有这节课'])).toEqual([])
  })

  it('says where it looked, how many it found, and what is still read or could not be', () => {
    expect(foundText({ division: null, found: 3, read: 3, total: 3, failed: 0 })).toBe('在所有学部、所有月份的课里找到 3 节课。')
    expect(foundText({ division: 'junior', found: 0, read: 3, total: 3, failed: 0 })).toBe('在初中部所有月份的课里没有找到。')
    expect(foundText({ division: null, found: 1, read: 1, total: 3, failed: 0 })).toBe('在所有学部、所有月份的课里找到 1 节课。还在翻其余的月份（1/3）。')
    expect(foundText({ division: null, found: 0, read: 1, total: 3, failed: 0 })).toBe('在所有学部、所有月份的课里找。还在翻其余的月份（1/3）。')
    expect(foundText({ division: null, found: 2, read: 2, total: 3, failed: 1 })).toBe('在所有学部、所有月份的课里找到 2 节课。有 1 个月暂时读不到，过一会儿再搜一次。')
  })
})

describe('looking a lesson up: the months read', () => {
  const src = (fetch: typeof globalThis.fetch) => () => ({ api: 'https://school.test', timeoutMs: 1000, fetch })

  it('reads only the months not read yet, each once even when asked for twice meanwhile, a few at a time', async () => {
    let open = 0
    let most = 0
    const fetch = vi.fn(async (url: RequestInfo | URL) => {
      most = Math.max(most, ++open)
      await new Promise((r) => setTimeout(r, 5))
      open--
      return new Response(JSON.stringify(catalogFor(String(url))))
    })
    const shelf = new MonthCache(src(fetch as typeof globalThis.fetch))
    shelf.put(null, '2026-12', DEC)
    const months = ['2026-12', '2026-11', '2026-10']
    const [a, b] = await Promise.all([shelf.readAll(null, months), shelf.readAll(null, months)])
    expect(a).toEqual([])
    expect(b).toEqual([])
    expect(fetch.mock.calls.map((c) => new URL(String(c[0])).searchParams.get('month')).sort()).toEqual(['2026-10', '2026-11'])
    expect(most).toBeLessThanOrEqual(2)
    expect(shelf.get(null, '2026-11')?.map((l) => l.id)).toEqual(['3', '2'])
    // Another division is another shelf.
    expect(shelf.get('junior', '2026-11')).toBeUndefined()
    await shelf.readAll(null, months)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('a month that cannot be read (too many reads, say) is told, and tried again next time', async () => {
    let fail = true
    const fetch = vi.fn(async (url: RequestInfo | URL) => (fail ? new Response('{}', { status: 429 }) : new Response(JSON.stringify(catalogFor(String(url))))))
    const shelf = new MonthCache(src(fetch as typeof globalThis.fetch))
    expect(await shelf.readAll(null, ['2026-11', '2026-10'])).toEqual(['2026-11', '2026-10'])
    fail = false
    expect(await shelf.readAll(null, ['2026-11', '2026-10'])).toEqual([])
    expect(shelf.get(null, '2026-10')).toHaveLength(1)
  })

  it('stops starting reads once a newer search took over', async () => {
    const fetch = vi.fn(async (url: RequestInfo | URL) => new Response(JSON.stringify(catalogFor(String(url)))))
    const shelf = new MonthCache(src(fetch as typeof globalThis.fetch))
    let going = true
    await shelf.readAll(null, ['2026-12', '2026-11', '2026-10'], { onEach: () => (going = false), going: () => going })
    expect(fetch.mock.calls.length).toBeLessThan(3)
  })
})

describe('looking a lesson up: what is shown', () => {
  it('by month, each lesson with its day, division and subject, the words looked for marked', () => {
    const body = foundBody(
      [
        { month: '2026-12', lessons: [DEC[2]] },
        { month: '2026-11', lessons: [NOV[0]] },
      ],
      { raw: '光', terms: ['光'], division: null, done: true },
    )
    expect([...body.querySelectorAll('h3')].map(text)).toEqual(['2026 年 12 月 · 1 节', '2026 年 11 月 · 1 节'])
    const links = [...body.querySelectorAll('a')]
    expect(links.map((a) => [a.getAttribute('href'), text(a)])).toEqual([
      ['/library/?lesson=7', '12 月 2 日 周三 · 初中部 · 物理《光的折射》'],
      ['/library/?lesson=3', '11 月 20 日 周五 · 初中部 · 物理《光的反射》'],
    ])
    expect([...links[0].querySelectorAll('mark.ui-search__hit')].map(text)).toEqual(['光'])
    // One division: not named.
    const one = foundBody([{ month: '2026-12', lessons: [DEC[2]] }], { raw: '初中', terms: ['初中'], division: 'junior', done: true })
    expect(text(one.querySelector('a'))).toBe('12 月 2 日 周三 · 物理《光的折射》')
  })

  it('nothing found: says so once every month is read, and stands a placeholder in while some are still read', () => {
    const none = foundBody([], { raw: ' 火山 ', terms: ['火山'], division: null, done: true })
    expect(none.classList.contains('ui-notice')).toBe(true)
    expect(text(none)).toContain('没有找到和“火山”有关的课')
    const waiting = foundBody([], { raw: '火山', terms: ['火山'], division: null, done: false })
    expect(waiting.classList.contains('ui-skeleton')).toBe(true)
    expect(text(waiting.querySelector('.sr-only'))).toBe(`正在读取${LIBRARY_WHAT.found}`)
  })
})

/* The library page as LibraryShelf.astro renders it, with the search box, then the school's answers. */
describe('the library page: months and searching', () => {
  let fetch: ReturnType<typeof vi.fn>
  beforeEach(() => {
    history.replaceState(null, '', '/library/')
    const root = document.createElement('div')
    root.dataset.libraryPage = ''
    const back = document.createElement('a')
    back.dataset.back = ''
    back.hidden = true
    const controls = document.createElement('header')
    controls.dataset.controls = ''
    const divisions = segmented({ label: '选一个学部', options: [{ value: '', label: '全部' }, { value: 'junior', label: '初中部' }], value: '', size: 'sm' })
    divisions.dataset.divisions = ''
    const find = search({ label: '找一节课', placeholder: '课题、科目或学部', id: 'library-search' })
    find.dataset.librarySearch = ''
    const months = document.createElement('div')
    months.dataset.months = ''
    months.append(skeleton(monthShapes(), { what: LIBRARY_WHAT.months }))
    const subjects = document.createElement('div')
    subjects.dataset.subjects = ''
    subjects.append(skeleton(subjectShapes(), { what: LIBRARY_WHAT.subjects }))
    controls.append(divisions, find, months, subjects)
    const body = document.createElement('div')
    body.dataset.body = ''
    body.append(skeleton(catalogShapes(), { what: LIBRARY_WHAT.catalog }))
    root.append(back, controls, body)
    document.body.replaceChildren(root)
    fetch = vi.fn(async (url: RequestInfo | URL) => new Response(JSON.stringify(catalogFor(String(url)))))
    vi.stubGlobal('fetch', fetch)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
  const lessons = () => [...document.querySelectorAll('[data-body] a')].map((a) => a.getAttribute('href'))
  const type = (value: string) => {
    const input = $<HTMLInputElement>('[data-library-search] input')
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const loaded = () => vi.waitFor(() => expect(document.querySelector('[data-body] .ui-skeleton')).toBeNull())

  it('names each month without its number of lessons', async () => {
    mountLibraryPage()
    await loaded()
    expect([...document.querySelectorAll('[data-months] .ui-segmented__option')].map(text)).toEqual(['2026 年 12 月', '2026 年 11 月', '2026 年 10 月'])
    expect(text($('[data-months]'))).not.toMatch(/·|\d+ 节/)
  })

  it('the month row’s placeholder is as short as the months now are', () => {
    expect(monthShapes()).toEqual([segmentedNode([6, 6, 6], { size: 'sm' })])
  })

  it('searches every month once the typing pauses, by month, marking the words; then clearing brings the catalogue back', async () => {
    mountLibraryPage()
    await loaded()
    expect(fetch).toHaveBeenCalledTimes(1)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    type('光')
    // Not yet: the typing has not paused.
    vi.advanceTimersByTime(200)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(lessons()).toEqual(['/library/?lesson=9', '/library/?lesson=10', '/library/?lesson=7'])
    vi.advanceTimersByTime(50)
    vi.useRealTimers()
    await vi.waitFor(() => expect(text($('.ui-search__result'))).toBe('在所有学部、所有月份的课里找到 3 节课。'))
    // The month just read was kept: only the other two were asked for.
    expect(fetch.mock.calls.slice(1).map((c) => new URL(String(c[0])).searchParams.get('month')).sort()).toEqual(['2026-10', '2026-11'])
    expect(lessons()).toEqual(['/library/?lesson=7', '/library/?lesson=3', '/library/?lesson=1'])
    expect([...document.querySelectorAll('[data-body] h3')].map(text)).toEqual(['2026 年 12 月 · 1 节', '2026 年 11 月 · 1 节', '2026 年 10 月 · 1 节'])
    expect([...document.querySelectorAll('[data-body] mark')].map(text)).toEqual(['光', '光', '光'])
    // Every month and subject is searched: their rows are put away; the words are kept in the address.
    expect($('[data-months]').hidden).toBe(true)
    expect($('[data-subjects]').hidden).toBe(true)
    expect(new URL(location.href).searchParams.get('q')).toBe('光')

    // Nothing found.
    type('火山')
    await vi.waitFor(() => expect(text($('[data-body]'))).toContain('没有找到和“火山”有关的课'))
    expect(text($('.ui-search__result'))).toBe('在所有学部、所有月份的课里没有找到。')
    // No month read again.
    expect(fetch).toHaveBeenCalledTimes(3)

    // Cleared: the month's catalogue, its rows and an address without the words.
    $<HTMLButtonElement>('.ui-search__clear').click()
    expect(lessons()).toEqual(['/library/?lesson=9', '/library/?lesson=10', '/library/?lesson=7'])
    expect($('[data-months]').hidden).toBe(false)
    expect($('[data-subjects]').hidden).toBe(false)
    expect($('.ui-search__result').hidden).toBe(true)
    expect(new URL(location.href).searchParams.has('q')).toBe(false)
  })

  it('searches within the division chosen', async () => {
    mountLibraryPage()
    await loaded()
    $<HTMLButtonElement>('[data-divisions] [data-value="junior"]').click()
    await vi.waitFor(() => expect(lessons()).toEqual(['/library/?lesson=7']))
    type('物理')
    $<HTMLInputElement>('[data-library-search] input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await vi.waitFor(() => expect(text($('.ui-search__result'))).toBe('在初中部所有月份的课里找到 2 节课。'))
    expect(lessons()).toEqual(['/library/?lesson=7', '/library/?lesson=3'])
  })

  it('a search kept in the address is run on arrival', async () => {
    history.replaceState(null, '', '/library/?q=%E5%8F%B6%E5%AD%90')
    mountLibraryPage()
    await vi.waitFor(() => expect(text($('.ui-search__result'))).toBe('在所有学部、所有月份的课里找到 1 节课。'))
    expect($<HTMLInputElement>('[data-library-search] input').value).toBe('叶子')
    expect(lessons()).toEqual(['/library/?lesson=9'])
  })

  it('the box is put away when there is nothing to search', async () => {
    fetch.mockImplementation(async () => new Response('{}', { status: 404 }))
    mountLibraryPage()
    await loaded()
    expect($('[data-library-search]').hidden).toBe(true)
  })
})
