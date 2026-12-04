import { describe, expect, it } from 'vitest'
import { readDist, readPage } from '../helpers'
import { LIBRARY_WHAT } from '../../../src/lib/library/library-mount'
import { WALL_WHAT } from '../../../src/lib/wall/wall-mount'

/*
 * Every place the site reads from the school in the browser shows the shared placeholder (components/ui/Skeleton.astro)
 * until it is read, not a line of words; and without script the placeholders are hidden, as they would never be filled.
 */
const PLACES: [route: string, selector: string][] = [
  ['/', '[data-status-text]'],
  ['/', '[data-next-school-day-body]'],
  ['/', '[data-notice-list]'],
  ['/', '[data-school-stats] [data-stat="students"]'],
  ['/', '[data-live-preview] [data-live-count]'],
  ['/docs/notices/', '[data-notice-list]'],
  ['/docs/rules/', '[data-rules-status]'],
  ['/library/', '[data-library-page] [data-body]'],
  ['/wall/', '[data-wall-page] [data-body]'],
  ['/poetry/', '[data-chain] [data-body]'],
  ['/poetry/', '[data-poemle] [data-body]'],
  ['/live/', '[data-live-count]'],
  ['/live/', '[data-live-status]'],
  ['/live/', '[data-live-club]'],
  ['/live/', '[data-live-poetry]'],
  ['/live/', '[data-live-timeline]'],
  ['/live/', '[data-wall-feed]'],
  ['/live/', '[data-school-stats] [data-stat="doudizhu"]'],
  ['/live/', '[data-school-stats] [data-stat-ai-types]'],
]

const PAGES = [...new Set(PLACES.map(([route]) => route))]
const file = (route: string) => `${route.replace(/^\//, '')}index.html`

describe('loading placeholders', () => {
  it.each(PLACES)('%s %s shows the placeholder until it is read', (route, selector) => {
    const place = readPage(route).querySelector(selector)
    expect(place, selector).not.toBeNull()
    const placeholder = place!.querySelector('.ui-skeleton')
    expect(placeholder, selector).not.toBeNull()
    expect(placeholder!.getAttribute('aria-busy')).toBe('true')
    expect(placeholder!.querySelector('.sr-only')?.textContent).toBeTruthy()
  })

  it.each(PAGES)('%s says no loading words of its own', (route) => {
    const main = readPage(route).querySelector('main')!
    // The placeholders' words for screen readers are left out.
    for (const sr of main.querySelectorAll('.ui-skeleton .sr-only')) sr.remove()
    expect(main.textContent).not.toMatch(/正在(?:读|查|看)|连接中|加载中/)
  })

  // A repeated attribute is an HTML parse error, and the browser keeps only the first.
  it.each(PAGES)('%s writes each placeholder with one class attribute', (route) => {
    const tags = readDist(file(route)).match(/<(?:div|span)\b[^>]*\bui-skeleton\b[^>]*>/g) ?? []
    const containers = tags.filter((t) => /aria-busy/.test(t))
    expect(containers.length).toBeGreaterThan(0)
    for (const tag of containers) expect(tag.match(/\sclass=/g)?.length, tag).toBe(1)
  })

  // The words screen readers hear are the same as where the page's script puts the placeholder up again.
  it('says what it reads, as the scripts do', () => {
    const said = (route: string, selector: string) => readPage(route).querySelector(`${selector} > .ui-skeleton > .sr-only`)?.textContent
    expect(said('/library/', '[data-library-page] [data-body]')).toBe(`正在读取${LIBRARY_WHAT.catalog}`)
    expect(said('/library/', '[data-months]')).toBe(`正在读取${LIBRARY_WHAT.months}`)
    expect(said('/library/', '[data-subjects]')).toBe(`正在读取${LIBRARY_WHAT.subjects}`)
    expect(said('/wall/', '[data-wall-page] [data-body]')).toBe(`正在读取${WALL_WHAT}`)
    expect(said('/live/', '[data-wall-feed]')).toBe(`正在读取${WALL_WHAT}`)
  })

  it('the library draws its month and subject rows as trays until the catalogue is read', () => {
    const head = readPage('/library/').querySelector('[data-controls]')!
    for (const row of ['[data-months]', '[data-subjects]']) {
      const box = head.querySelector(row)!
      expect(box.hasAttribute('hidden'), row).toBe(false)
      expect(box.querySelector('.ui-skeleton .ui-skeleton__segmented[data-size="sm"]'), row).not.toBeNull()
    }
  })

  it('a placeholder in a line of text is a span, so it may stand in a <p>', () => {
    const p = readPage('/').querySelector('p[data-status-text]')!
    const placeholder = p.querySelector('.ui-skeleton')!
    expect(placeholder.tagName).toBe('SPAN')
    expect(placeholder.classList.contains('ui-skeleton--inline')).toBe(true)
  })

  it('without script the placeholders are hidden', () => {
    const html = readDist('index.html')
    const head = html.slice(0, html.indexOf('</head>'))
    const css = head.match(/<noscript><style>([^<]*)<\/style><\/noscript>/)?.[1] ?? ''
    const hidden = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /display:\s*none/.test(body))
      .flatMap(([, list]) => list.split(',').map((s) => s.trim()))
    expect(hidden).toContain('html .ui-skeleton')
  })
})
