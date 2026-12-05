/*
 * The top bar fits its links by measuring (components/starlight/Header.astro), rather than guessing from the window's
 * width: the room between the name and the tools on the right, and each link as wide as it is drawn now (its font
 * loaded or not). The bar has two looks, said in its data-fit:
 * - `wide` (only from 90rem): the English name, the search box with its words, QQ 群 in words, larger links. Used only
 *   where every link fits with all of that.
 * - `compact`: all of those smaller. Where even this does not fit every link, the ones that do not go into a 更多
 *   menu from the right, GitHub first.
 * So a wider window never folds more links than a narrower one. Both looks are measured and the bar set in one go, in
 * the same frame, so nothing flickers; it measures again whenever the bar, the name or the tools change size, and once
 * the fonts have loaded.
 *
 * A group of links (`[data-nav-group]`, a shared menu in the bar) folds as one: in 更多 it becomes a part with the
 * group's name as its title and its links under it, apart from the rows around it by lines, never a menu in a menu.
 *
 * Without script nothing folds: every link stays in the bar, which scrolls sideways if it has to; the look goes by
 * the width (wide from 90rem).
 */

import { enhanceMenu, menuGroup, menuItem, menuSeparator, MENU_BUTTON, MENU_PANEL, type MenuController } from './ui/menu'

/**
 * How many links, from the left, stay in the bar: all of them if they fit in `available`; otherwise as many as fit
 * with the 更多 button after them (`moreWidth`, one `gap` before it). At least none: the menu then holds them all.
 */
export function fitCount(widths: number[], available: number, moreWidth: number, gap: number): number {
  const row = (k: number) => widths.slice(0, k).reduce((sum, w) => sum + w, 0) + Math.max(0, k - 1) * gap
  if (row(widths.length) <= available) return widths.length
  for (let k = widths.length - 1; k > 0; k--) {
    if (row(k) + gap + moreWidth <= available) return k
  }
  return 0
}

/** One look of the bar, measured: the name, the tools, each link, 更多, the gap between links and around the links. */
export interface BarMeasure {
  home: number
  tools: number
  links: number[]
  more: number
  linkGap: number
  barGap: number
}

export type BarFit = 'wide' | 'compact'

/** Room left for the links between the name and the tools (a pixel kept spare for rounding). */
function roomForLinks(room: number, m: BarMeasure): number {
  return room - m.home - m.tools - 2 * m.barGap - 1
}

/**
 * Which look the bar takes in `room`, and how many links stay in it: wide (if measured, i.e. from 90rem) only when every
 * link fits that way; otherwise compact, with as many links as fit.
 */
export function chooseBarFit(room: number, compact: BarMeasure, wide?: BarMeasure): { fit: BarFit; count: number } {
  if (wide && fitCount(wide.links, roomForLinks(room, wide), wide.more, wide.linkGap) === wide.links.length) {
    return { fit: 'wide', count: wide.links.length }
  }
  return { fit: 'compact', count: fitCount(compact.links, roomForLinks(room, compact), compact.more, compact.linkGap) }
}

const px = (value: string) => parseFloat(value) || 0
const WIDE_FROM = '(min-width: 90rem)'

/** One item of the bar in 更多: its row, and for a group the lines before and after it, and the bar's own menu. */
interface FoldRow {
  row: HTMLLIElement
  lines?: [HTMLLIElement, HTMLLIElement]
  groupMenu?: MenuController
}

/**
 * The row in 更多 for one item of the bar: a copy of its link, or, for a group (`[data-nav-group]`), its name as a
 * title over copies of its menu's rows.
 */
function foldRow(item: HTMLElement, doc: Document): FoldRow {
  const groupRoot = item.hasAttribute('data-nav-group') ? item.querySelector<HTMLElement>('.ui-menu') : null
  if (groupRoot) {
    const groupMenu = enhanceMenu(groupRoot)
    const title = groupRoot.querySelector(`.${MENU_BUTTON}`)?.textContent?.trim() ?? ''
    const panel = groupRoot.querySelector<HTMLElement>(`.${MENU_PANEL}`)!
    const rows = [...panel.children].map((li) => li.cloneNode(true))
    const row = menuGroup({ title, id: `${panel.id}-folded` }, rows, doc)
    return { row, groupMenu, lines: [menuSeparator(doc), menuSeparator(doc)] }
  }
  const link = item.querySelector('a')!
  const icon = link.querySelector('svg')?.cloneNode(true)
  const row = menuItem(
    {
      label: link.textContent?.trim() ?? '',
      href: link.getAttribute('href') ?? '',
      current: link.getAttribute('aria-current') === 'page',
      icon,
    },
    doc,
  )
  return { row }
}

/**
 * Folds the items of `nav` (each `[data-nav-item]`: a link, or a group of them) into the menu in its `[data-nav-more]`,
 * as the bar around it (`nav`'s parent, with `[data-bar-home]` and `[data-bar-tools]` beside it) has room. Each item
 * has a copy in the menu, shown only while the item is folded away; the 更多 button is marked `data-current` while the
 * page that is open is among them.
 */
export function setUpNavFold(nav: HTMLElement): void {
  const bar = nav.parentElement
  const home = bar?.querySelector<HTMLElement>('[data-bar-home]')
  const tools = bar?.querySelector<HTMLElement>('[data-bar-tools]')
  const more = nav.querySelector<HTMLElement>('[data-nav-more]')
  const menuRoot = more?.querySelector<HTMLElement>('.ui-menu')
  const items = [...nav.querySelectorAll<HTMLElement>('[data-nav-item]')]
  if (!bar || !home || !tools || !more || !menuRoot || items.length === 0) return
  const list = items[0].parentElement as HTMLElement
  const menu = enhanceMenu(menuRoot)
  const doc = nav.ownerDocument

  const folds = items.map((item) => {
    const fold = foldRow(item, doc)
    fold.row.hidden = true
    if (fold.lines) {
      for (const line of fold.lines) line.hidden = true
      menu.panel.append(fold.lines[0], fold.row, fold.lines[1])
    } else menu.panel.append(fold.row)
    return fold
  })
  const rows = folds.map((fold) => fold.row)
  nav.setAttribute('data-folding', '')

  const measure = (fit: BarFit): BarMeasure => {
    bar.dataset.fit = fit
    return {
      home: home.getBoundingClientRect().width,
      tools: tools.getBoundingClientRect().width,
      links: items.map((item) => item.getBoundingClientRect().width),
      more: more.getBoundingClientRect().width,
      linkGap: px(getComputedStyle(list).columnGap),
      barGap: px(getComputedStyle(bar).columnGap),
    }
  }

  const layout = () => {
    const wideAllowed = matchMedia(WIDE_FROM).matches
    // The narrow screens' layout hides the bar's links: they are in the 菜单 there.
    if (getComputedStyle(nav).display === 'none') {
      bar.dataset.fit = wideAllowed ? 'wide' : 'compact'
      return
    }
    // Everything shown while measuring; the bar is set again below before the browser draws it.
    for (const item of items) item.hidden = false
    more.hidden = false
    const style = getComputedStyle(bar)
    const room = bar.clientWidth - px(style.paddingLeft) - px(style.paddingRight)
    const wide = wideAllowed ? measure('wide') : undefined
    const compact = measure('compact')
    const { fit, count: n } = chooseBarFit(room, compact, wide)
    bar.dataset.fit = fit
    items.forEach((item, i) => (item.hidden = i >= n))
    rows.forEach((row, i) => (row.hidden = i < n))
    // A group folded away: a line before it if a row is shown before it, and after it if one is after it.
    folds.forEach(({ row, lines, groupMenu }, i) => {
      if (!lines) return
      lines[0].hidden = row.hidden || !rows.slice(0, i).some((r) => !r.hidden)
      lines[1].hidden = row.hidden || !rows.slice(i + 1).some((r) => !r.hidden)
      if (row.hidden === false) groupMenu?.close()
    })
    more.hidden = n === items.length
    if (more.hidden) menu.close()
    menuRoot.toggleAttribute('data-current', rows.some((row) => !row.hidden && row.querySelector('[aria-current="page"]')))
  }

  layout()
  const observer = new ResizeObserver(layout)
  for (const el of [bar, home, tools]) observer.observe(el)
  doc.fonts?.ready.then(layout)
  doc.fonts?.addEventListener('loadingdone', layout)
}
