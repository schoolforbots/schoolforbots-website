/*
 * The frame of the live campus and of every page of 课外活动 (`ui-activity`): the page's content at one shared width,
 * and a quick menu of those pages (`ui-activity__nav`) to go from one to another. Styles: components/ui/activity-page.css.
 * The same HTML comes from components/ui/ActivityPage.astro (the page frame draws it round these pages) and from
 * `activityNav()` below.
 *
 * The pages are config/nav.ts's `activityPages`: the live campus, then the links of 课外活动 in their sections, so a new
 * club is one more link there and it is in the top bar's menu and in this one. Each section is a list of its own
 * (`ui-activity__list`), with a line before every one after the first (the replays, after the clubs).
 *
 * The content (`ui-activity__main`) is as wide as `--sfb-activity-width`, or `--sfb-activity-width-wide` for a page
 * that needs more room (the live campus's map, the replays): `width: 'wide'`. On a wide screen the menu is a column
 * on the left that stays in view as the page scrolls; narrower, it is a row of links above the page that scrolls
 * sideways, scrolled at first so the open page's link is in view (`revealCurrent()`). The open page's link is marked
 * `aria-current="page"`.
 */

import { activityPages, type NavLink } from '../../config/nav'

export const ACTIVITY = 'ui-activity'
export const ACTIVITY_NAV = 'ui-activity__nav'
export const ACTIVITY_LIST = 'ui-activity__list'
export const ACTIVITY_LINK = 'ui-activity__link'
export const ACTIVITY_MAIN = 'ui-activity__main'

/** The menu's name for screen readers. */
export const ACTIVITY_NAV_LABEL = '校园实况和课外活动'

export type ActivityWidth = 'standard' | 'wide'

/** Whether the page at `path` (such as `/wall/`) is one of the pages the frame is drawn round. */
export const isActivityPage = (path: string): boolean => activityPages.some((section) => section.some((link) => link.href === path))

/** The frame's own attributes; ActivityPage.astro spreads the same. */
export function activityRootAttrs(p: { width?: ActivityWidth; className?: string } = {}): Record<string, string> {
  const a: Record<string, string> = { class: [ACTIVITY, p.className ?? ''].filter(Boolean).join(' ') }
  if (p.width === 'wide') a['data-width'] = 'wide'
  return a
}

/** The menu's attributes: a nav named for screen readers. */
export function activityNavAttrs(): Record<string, string> {
  return { class: ACTIVITY_NAV, 'aria-label': ACTIVITY_NAV_LABEL }
}

/** A link's attributes; the open page's is marked. */
export function activityLinkAttrs(link: NavLink, here: string): Record<string, string> {
  const a: Record<string, string> = { class: ACTIVITY_LINK, href: link.href }
  if (link.href === here) a['aria-current'] = 'page'
  return a
}

function setAttrs(el: Element, attrs: Record<string, string>): void {
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
}

/**
 * The menu, for a part made in the browser: a list per section, a link per page, with the page at `here` marked.
 * `icon` gives the icon before a link's name (decorative), if there is one.
 */
export function activityNav(
  here: string,
  icon: (href: string) => Node | null = () => null,
  sections: NavLink[][] = activityPages,
  doc: Document = document,
): HTMLElement {
  const nav = doc.createElement('nav')
  setAttrs(nav, activityNavAttrs())
  for (const section of sections) {
    const ul = doc.createElement('ul')
    ul.className = ACTIVITY_LIST
    for (const link of section) {
      const li = doc.createElement('li')
      const a = doc.createElement('a')
      setAttrs(a, activityLinkAttrs(link, here))
      const pic = icon(link.href)
      if (pic) a.append(pic)
      const name = doc.createElement('span')
      name.textContent = link.label
      a.append(name)
      li.append(a)
      ul.append(li)
    }
    nav.append(ul)
  }
  return nav
}

/**
 * When the menu is a row that scrolls sideways and the open page's link is out of its view, scrolls the row (not the
 * page) so the link is in view, a little in from the edge.
 */
export function revealCurrent(nav: HTMLElement): void {
  const link = nav.querySelector<HTMLElement>(`.${ACTIVITY_LINK}[aria-current='page']`)
  if (!link || nav.scrollWidth <= nav.clientWidth) return
  const box = nav.getBoundingClientRect()
  const it = link.getBoundingClientRect()
  const margin = 16
  if (it.left < box.left) nav.scrollLeft += it.left - box.left - margin
  else if (it.right > box.right) nav.scrollLeft += it.right - box.right + margin
}
