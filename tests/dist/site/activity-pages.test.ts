import { describe, expect, it } from 'vitest'
import { readPage } from '../helpers'
import { activityPages } from '../../../src/config/nav'

/*
 * The live campus and the pages of 课外活动 are drawn in one shared frame (components/ui/ActivityPage.astro): the page
 * at one width (the map and the replays at the wider one), and a quick menu of these pages, from config/nav.ts, with
 * the open page marked and the top bar's icons.
 */
const PAGES = activityPages.flat().map((l) => l.href)
const WIDE = ['/live/', '/replays/']

describe('the activity pages’ shared frame', () => {
  it('is round every one of them, with the page’s title and content inside it', () => {
    expect(PAGES).toEqual(['/live/', '/wall/', '/doudizhu/', '/poetry/', '/football/', '/art/', '/library/', '/replays/'])
    for (const path of PAGES) {
      const doc = readPage(path)
      const frames = doc.querySelectorAll('.ui-activity')
      expect(frames, path).toHaveLength(1)
      expect(frames[0].querySelector(':scope > .ui-activity__main > main h1#_top'), path).not.toBeNull()
      expect(frames[0].querySelector(':scope > .ui-activity__main .not-content'), path).not.toBeNull()
    }
  })

  it('is wide only on the live campus and the replays', () => {
    for (const path of PAGES) {
      expect(readPage(path).querySelector('.ui-activity')?.getAttribute('data-width') ?? null, path).toBe(WIDE.includes(path) ? 'wide' : null)
    }
  })

  it('lists the pages in the order of config/nav.ts, a list per section, marking the open one', () => {
    for (const path of PAGES) {
      const nav = readPage(path).querySelector('.ui-activity > nav.ui-activity__nav')!
      expect(nav.getAttribute('aria-label'), path).toBe('校园实况和课外活动')
      const lists = [...nav.querySelectorAll(':scope > ul.ui-activity__list')]
      expect(lists.map((ul) => [...ul.querySelectorAll('a.ui-activity__link')].map((a) => [a.textContent?.trim(), a.getAttribute('href')])), path).toEqual(
        activityPages.map((section) => section.map((l) => [l.label, l.href])),
      )
      expect([...nav.querySelectorAll('[aria-current]')].map((a) => [a.getAttribute('href'), a.getAttribute('aria-current')]), path).toEqual([[path, 'page']])
    }
  })

  it('gives each link the top bar’s icon for the page', () => {
    const doc = readPage('/wall/')
    for (const href of PAGES) {
      const inMenu = doc.querySelector(`.ui-activity__nav a[href="${href}"] svg`)
      const inBar = doc.querySelector(`header .group-links a[href="${href}"] svg, header [data-nav-item] > a[href="${href}"] svg`)
      expect(inMenu, href).not.toBeNull()
      expect(inMenu?.getAttribute('aria-hidden'), href).toBe('true')
      expect(inMenu?.getAttribute('class'), href).toBe(inBar?.getAttribute('class'))
      expect(inMenu?.innerHTML, href).toBe(inBar?.innerHTML)
    }
  })

  it('is not on the other pages', () => {
    for (const path of ['/', '/docs/faq/', '/docs/enroll/', '/login/']) {
      expect(readPage(path).querySelector('.ui-activity'), path).toBeNull()
    }
  })
})
