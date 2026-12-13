// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ACTIVITY_NAV_LABEL,
  activityLinkAttrs,
  activityNav,
  activityRootAttrs,
  isActivityPage,
  revealCurrent,
} from '../../../src/lib/ui/activity-page'
import { activityPages } from '../../../src/config/nav'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../../../src')

afterEach(() => document.body.replaceChildren())

describe('activity page: the attributes', () => {
  it('the frame, wide only when asked', () => {
    expect(activityRootAttrs()).toEqual({ class: 'ui-activity' })
    expect(activityRootAttrs({ width: 'standard' })).toEqual({ class: 'ui-activity' })
    expect(activityRootAttrs({ width: 'wide', className: 'main-pane' })).toEqual({ class: 'ui-activity main-pane', 'data-width': 'wide' })
  })

  it('a link, marked when it is the open page', () => {
    const wall = { label: '留言墙', href: '/wall/' }
    expect(activityLinkAttrs(wall, '/poetry/')).toEqual({ class: 'ui-activity__link', href: '/wall/' })
    expect(activityLinkAttrs(wall, '/wall/')).toEqual({ class: 'ui-activity__link', href: '/wall/', 'aria-current': 'page' })
  })

  it('the pages it is drawn round: the live campus and every link of 课外活动, nothing else', () => {
    for (const path of ['/live/', '/wall/', '/doudizhu/', '/poetry/', '/football/', '/art/', '/library/', '/replays/']) expect(isActivityPage(path), path).toBe(true)
    for (const path of ['/', '/docs/faq/', '/login/', '/wall', '/live/x/']) expect(isActivityPage(path), path).toBe(false)
  })
})

describe('activity page: the menu made in the browser', () => {
  it('a named nav, a list per section, a link per page in the order of config/nav.ts', () => {
    const nav = activityNav('/football/')
    expect(nav.tagName).toBe('NAV')
    expect(nav.className).toBe('ui-activity__nav')
    expect(nav.getAttribute('aria-label')).toBe(ACTIVITY_NAV_LABEL)
    const lists = [...nav.querySelectorAll(':scope > ul.ui-activity__list')]
    expect(lists).toHaveLength(activityPages.length)
    expect(lists.map((ul) => [...ul.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]))).toEqual(
      activityPages.map((section) => section.map((l) => [l.label, l.href])),
    )
  })

  it('marks only the open page', () => {
    const current = [...activityNav('/football/').querySelectorAll('[aria-current]')]
    expect(current.map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([['/football/', 'page']])
    expect(activityNav('/docs/faq/').querySelector('[aria-current]')).toBeNull()
  })

  it('puts the icon given before the name, as text it cannot run', () => {
    const nav = activityNav('/wall/', (href) => {
      const i = document.createElement('i')
      i.dataset.icon = href
      return i
    }, [[{ label: '<b>留言墙</b>', href: '/wall/' }]])
    const a = nav.querySelector('a')!
    expect(a.firstElementChild?.getAttribute('data-icon')).toBe('/wall/')
    expect(a.querySelector('span')?.textContent).toBe('<b>留言墙</b>')
    expect(a.querySelector('b')).toBeNull()
  })
})

describe('activity page: the row that scrolls sideways', () => {
  // happy-dom lays nothing out: the boxes are given.
  function row(scrollWidth: number, link: { left: number; right: number }) {
    const nav = activityNav('/library/')
    document.body.append(nav)
    Object.defineProperty(nav, 'scrollWidth', { value: scrollWidth })
    Object.defineProperty(nav, 'clientWidth', { value: 390 })
    nav.getBoundingClientRect = () => ({ left: 0, right: 390, top: 0, bottom: 52, width: 390, height: 52, x: 0, y: 0, toJSON: () => ({}) })
    const a = nav.querySelector<HTMLElement>('[aria-current]')!
    a.getBoundingClientRect = () => ({ ...link, top: 8, bottom: 44, width: link.right - link.left, height: 36, x: link.left, y: 8, toJSON: () => ({}) })
    return nav
  }

  it('scrolls the open page’s link into view, a little in from the edge', () => {
    const nav = row(735, { left: 500, right: 600 })
    revealCurrent(nav)
    expect(nav.scrollLeft).toBe(600 - 390 + 16)
  })

  it('leaves it alone when the link is in view, or when the row fits', () => {
    const inView = row(735, { left: 100, right: 200 })
    revealCurrent(inView)
    expect(inView.scrollLeft).toBe(0)
    const fits = row(390, { left: 500, right: 600 })
    revealCurrent(fits)
    expect(fits.scrollLeft).toBe(0)
  })
})

describe('activity page: one width for the pages', () => {
  // The pages' own components, and the class of the block each puts round its content.
  const PAGES: [string, string][] = [
    ['live/LiveCampus.astro', 'live'],
    ['wall/WallBoard.astro', 'wall'],
    ['poetry/PoetryClub.astro', 'poetry'],
    ['playground/PlaygroundBoard.astro', 'playground'],
    ['art/ArtGallery.astro', 'art'],
    ['library/LibraryShelf.astro', 'library'],
    ['replays/ReplaysPage.astro', 'replays'],
  ]

  it('no page sets a width of its own on its outer block: the shared frame does', () => {
    for (const [file, cls] of PAGES) {
      const src = readFileSync(join(SRC, 'components', file), 'utf8')
      const rule = src.match(new RegExp(`\\n  \\.${cls} \\{([^}]*)\\}`))
      expect(rule, file).not.toBeNull()
      expect(rule![1], file).not.toMatch(/max-width|margin:\s*0 auto|margin-inline:\s*auto/)
    }
  })

  it('the poetry club keeps its one column no wider than the page, so nothing in it widens a phone', () => {
    const src = readFileSync(join(SRC, 'components/poetry/PoetryClub.astro'), 'utf8')
    expect(src.match(/\n {2}\.poetry \{([^}]*)\}/)![1]).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/)
  })

  it('the two widths are tokens', () => {
    const css = readFileSync(join(SRC, 'styles/ui.css'), 'utf8')
    expect(css).toMatch(/--sfb-activity-width:\s*\d+rem;/)
    expect(css).toMatch(/--sfb-activity-width-wide:\s*\d+rem;/)
    expect(css).toMatch(/--sfb-activity-nav-width:\s*\d+rem;/)
  })
})
