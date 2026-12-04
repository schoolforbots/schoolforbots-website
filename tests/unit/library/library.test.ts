// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { byDay, dayName, monthName, parseCatalog, parseLesson, readCatalog, readLesson } from '../../../src/lib/library/library'
import { catalogBody, lessonBody } from '../../../src/lib/library/library-mount'

const entry = (id: number, date: string, division: string, subject = '物理', title = '光的折射') => ({ id, date, division, divisionName: '', subject, title })
const catalog = {
  months: [
    { month: '2026-12', count: 3 },
    { month: '2026-11', count: 40 },
  ],
  month: '2026-12',
  lessons: [entry(9, '2026-12-03', 'primary', '科学', '叶子'), entry(10, '2026-12-03', 'senior', '化学', '生锈'), entry(7, '2026-12-02', 'junior')],
}
const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }))
const src = (fetch: typeof globalThis.fetch) => ({ api: 'https://school.test', timeoutMs: 1000, fetch })

describe('the library catalogue', () => {
  it('reads the months and the lessons, leaving out a lesson it cannot read', () => {
    const c = parseCatalog({ ...catalog, lessons: [...catalog.lessons, { id: 1, date: 'yesterday' }] })
    expect(c?.months.map((m) => m.month)).toEqual(['2026-12', '2026-11'])
    expect(c?.lessons.map((l) => l.id)).toEqual(['9', '10', '7'])
    expect(parseCatalog({ months: [], month: null, lessons: [] })?.month).toBeNull()
    expect(parseCatalog({ months: [], lessons: [] })).toBeNull()
  })

  it('asks for a division and a month, and tells a school without the library from one it cannot reach', async () => {
    const fetch = answer(200, catalog)
    expect(await readCatalog(src(fetch), { division: 'junior', month: '2026-11' })).toMatchObject({ month: '2026-12' })
    expect(fetch).toHaveBeenCalledWith('https://school.test/v1/activities/library?division=junior&month=2026-11', expect.anything())
    expect(await readCatalog(src(answer(404, { error: { code: 'not_found' } })), { division: null, month: null })).toBe('missing')
    expect(await readCatalog(src(answer(500, {})), { division: null, month: null })).toBe('unreachable')
    expect(await readCatalog(src(vi.fn(async () => Promise.reject(new Error('offline')))), { division: null, month: null })).toBe('unreachable')
  })

  it('names days and months, and groups the lessons by day', () => {
    expect(dayName('2026-12-03')).toBe('12 月 3 日 周四')
    expect(monthName('2026-12')).toBe('2026 年 12 月')
    expect(byDay(parseCatalog(catalog)!.lessons).map((d) => [d.date, d.lessons.length])).toEqual([
      ['2026-12-03', 2],
      ['2026-12-02', 1],
    ])
  })

  it('lists each day with its lessons as links, the division named when all are shown', () => {
    const c = parseCatalog(catalog)!
    const all = catalogBody(c, { division: null, subject: null })
    expect([...all.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['12 月 3 日 周四', '12 月 2 日 周三'])
    expect([...all.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.textContent])).toEqual([
      ['/library/?lesson=9', '小学部 · 科学《叶子》'],
      ['/library/?lesson=10', '高中部 · 化学《生锈》'],
      ['/library/?lesson=7', '初中部 · 物理《光的折射》'],
    ])
    expect(catalogBody(c, { division: 'junior', subject: null }).querySelector('a')?.textContent).toBe('科学《叶子》')
    expect([...catalogBody(c, { division: null, subject: '化学' }).querySelectorAll('a')]).toHaveLength(1)
  })

  it('says why there is nothing to list', () => {
    expect(catalogBody('missing', { division: null, subject: null }).textContent).toContain('还没有开放')
    expect(catalogBody('unreachable', { division: null, subject: null }).textContent).toContain('暂时读不到')
    expect(catalogBody({ months: [], month: null, lessons: [] }, { division: 'senior', subject: null }).textContent).toBe('高中部还没有放进图书馆的课。')
  })
})

describe('a lesson in the library', () => {
  const lesson = { lesson: { ...entry(10, '2026-12-03', 'senior', '化学', '为什么铁会生锈'), segments: [{ text: '先看一枚钉子。\n\n再看水。', gist: '从钉子说起' }, { text: '没有要点的一段', gist: null }] } }

  it('reads its segments in order', async () => {
    expect(parseLesson(lesson)?.segments).toEqual([
      { text: '先看一枚钉子。\n\n再看水。', gist: '从钉子说起' },
      { text: '没有要点的一段', gist: '' },
    ])
    expect(parseLesson({ lesson: entry(1, '2026-12-01', 'junior') })).toBeNull()
    const fetch = answer(200, lesson)
    expect(await readLesson(src(fetch), '10')).toMatchObject({ title: '为什么铁会生锈' })
    expect(fetch).toHaveBeenCalledWith('https://school.test/v1/activities/library/lessons/10', expect.anything())
    expect(await readLesson(src(answer(404, { error: { code: 'library_lesson_not_found' } })), '99')).toBe('missing')
  })

  it('shows where it is from, its topic, and each segment with its gist and paragraphs', () => {
    const body = lessonBody(parseLesson(lesson)!)
    expect(body.querySelector('.lesson-meta')?.textContent).toBe('12 月 3 日 周四 · 高中部 · 化学')
    expect(body.querySelector('h2')?.textContent).toBe('为什么铁会生锈')
    const segments = [...body.querySelectorAll('.segment')]
    expect(segments.map((s) => s.querySelector('.gist')?.textContent ?? null)).toEqual(['从钉子说起', null])
    expect([...segments[0].querySelectorAll('.segment-text')].map((p) => p.textContent)).toEqual(['先看一枚钉子。', '再看水。'])
    expect(lessonBody('missing').textContent).toContain('图书馆里没有这节课')
  })
})
