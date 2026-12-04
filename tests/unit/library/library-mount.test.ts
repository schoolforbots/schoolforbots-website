// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { catalogShapes, LIBRARY_WHAT, monthShapes, mountLibraryPage, subjectShapes } from '../../../src/lib/library/library-mount'
import { segmented } from '../../../src/lib/ui/segmented'
import { skeleton } from '../../../src/lib/ui/skeleton'

/* The library page while it reads: as LibraryShelf.astro renders it, then the school's answer. */
describe('the library page while it reads', () => {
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
    const months = document.createElement('div')
    months.dataset.months = ''
    months.append(skeleton(monthShapes(), { what: LIBRARY_WHAT.months }))
    const subjects = document.createElement('div')
    subjects.dataset.subjects = ''
    subjects.append(skeleton(subjectShapes(), { what: LIBRARY_WHAT.subjects }))
    controls.append(divisions, months, subjects)
    const body = document.createElement('div')
    body.dataset.body = ''
    body.append(skeleton(catalogShapes(), { what: LIBRARY_WHAT.catalog }))
    root.append(back, controls, body)
    document.body.replaceChildren(root)
  })
  afterEach(() => vi.unstubAllGlobals())

  const answer = (status: number, body: unknown = {}) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))

  it.each([
    ['not open yet', 404],
    ['cannot be read', 500],
  ])('takes the month and subject rows away, placeholders and all, when the library is %s', async (_, status) => {
    answer(status)
    mountLibraryPage()
    await vi.waitFor(() => expect(document.querySelector('[data-body] .ui-skeleton')).toBeNull())
    for (const row of ['[data-months]', '[data-subjects]']) {
      const box = document.querySelector<HTMLElement>(row)!
      expect(box.hidden, row).toBe(true)
      expect(box.querySelector('.ui-skeleton'), row).toBeNull()
    }
  })

  it('a lesson stands its own placeholder in for the catalogue’s, saying what it reads', () => {
    history.replaceState(null, '', '/library/?lesson=abc')
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    mountLibraryPage()
    const placeholder = document.querySelector('[data-body] > .ui-skeleton')!
    expect(placeholder.classList.contains('lesson-wait')).toBe(true)
    expect(placeholder.querySelector('.sr-only')?.textContent).toBe('正在读取这节课')
  })
})
