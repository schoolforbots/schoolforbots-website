/*
 * The top bar's links fold into a 更多 menu when they do not all fit (components/starlight/Header.astro). The bar
 * measures what it has, rather than guessing from the window's width: the room between the name and the tools on the
 * right, and each link as wide as it is drawn now (its font loaded or not). The links that do not fit go into the
 * menu from the right, GitHub first. It measures again whenever the bar, the name or the tools change size, and once
 * the fonts have loaded.
 *
 * Without script nothing folds: every link stays in the bar, which scrolls sideways if it has to.
 */

import { enhanceMenu, menuItem } from './ui/menu'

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

const px = (value: string) => parseFloat(value) || 0

/**
 * Folds the links of `nav` (each `[data-nav-item]`, a link in it) into the menu in its `[data-nav-more]`, as the bar
 * around it (`nav`'s parent, with `[data-bar-home]` and `[data-bar-tools]` beside it) has room. Each link has a copy
 * in the menu, shown only while the link is folded away; the 更多 button is marked `data-current` while the page that
 * is open is among them.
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

  const rows = items.map((item) => {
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
    row.hidden = true
    menu.panel.append(row)
    return row
  })
  nav.setAttribute('data-folding', '')

  const layout = () => {
    // The narrow screens' layout hides the bar's links: they are in the 菜单 there.
    if (getComputedStyle(nav).display === 'none') return
    for (const item of items) item.hidden = false
    more.hidden = false
    const style = getComputedStyle(bar)
    const room = bar.clientWidth - px(style.paddingLeft) - px(style.paddingRight)
    const available = room - home.getBoundingClientRect().width - tools.getBoundingClientRect().width - 2 * px(style.columnGap) - 1
    const widths = items.map((item) => item.getBoundingClientRect().width)
    const n = fitCount(widths, available, more.getBoundingClientRect().width, px(getComputedStyle(list).columnGap))
    items.forEach((item, i) => (item.hidden = i >= n))
    rows.forEach((row, i) => (row.hidden = i < n))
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
