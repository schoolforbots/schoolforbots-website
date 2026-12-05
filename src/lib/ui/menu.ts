/*
 * A menu of links opened from a button (`ui-menu`): the bar's 更多, say. Styles: components/ui/menu.css. The same
 * HTML comes from components/ui/Menu.astro (for pages made when the site is built) and from `menu()` below (for parts
 * made in the browser): a shared button (`ui-menu__button`, `aria-haspopup="menu"`, `aria-expanded`) and a floating
 * card under it (`ui-menu__panel`, `role="menu"`) holding one link a row (`ui-menu__item`, `role="menuitem"`).
 *
 * It opens and closes with script only (`enhanceMenu()`), so it is for places that have a way to show the links
 * without script too (the bar shows them all in a row then).
 *
 * The keyboard: Enter, Space or the down arrow on the button opens it and moves to the first link (the up arrow, to
 * the last); in it the up and down arrows move from link to link (round from the last to the first), Home and End go
 * to the ends, Escape closes it and puts the focus back on the button, Tab closes it and moves on. A click outside
 * closes it too.
 */

import { buttonAttrs, type ButtonVariant } from './button'
import { cardAttrs } from './card'

export const MENU = 'ui-menu'
export const MENU_BUTTON = 'ui-menu__button'
export const MENU_PANEL = 'ui-menu__panel'
export const MENU_ITEM = 'ui-menu__item'

export interface MenuLook {
  /** The panel's id; the button's is this with `-button`. */
  id: string
  /** Which edge of the button the panel lines up with: its start (default) or its end (a menu at the right of a bar). */
  align?: 'start' | 'end'
  /** The button's look; default `quiet`. */
  variant?: ButtonVariant
  /** More classes on the menu itself, for its place in the page. */
  className?: string
}

export interface MenuLink {
  label: string
  href: string
  /** The page this link goes to is the one open: marked `aria-current="page"`. */
  current?: boolean
  /** An icon before the words. */
  icon?: Node
}

/** The menu's own attributes; Menu.astro spreads the same. */
export function menuRootAttrs(p: Pick<MenuLook, 'align' | 'className'>): Record<string, string> {
  const a: Record<string, string> = { class: [MENU, p.className ?? ''].filter(Boolean).join(' ') }
  if (p.align === 'end') a['data-align'] = 'end'
  return a
}

/** The button's attributes: a shared button that says it opens a menu, closed. */
export function menuButtonAttrs(p: Pick<MenuLook, 'id' | 'variant'>): Record<string, string> {
  return {
    ...buttonAttrs({ variant: p.variant ?? 'quiet', className: MENU_BUTTON }),
    type: 'button',
    id: `${p.id}-button`,
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-controls': p.id,
  }
}

/** The panel's attributes: a floating card, named by its button. */
export function menuPanelAttrs(p: Pick<MenuLook, 'id'>): Record<string, string> {
  return { ...cardAttrs({ float: true, className: MENU_PANEL }), id: p.id, role: 'menu', 'aria-labelledby': `${p.id}-button` }
}

/** A link's attributes in the menu. Out of the Tab order: the arrows move between the links. */
export function menuItemAttrs(current = false): Record<string, string> {
  const a: Record<string, string> = { class: MENU_ITEM, role: 'menuitem', tabindex: '-1' }
  if (current) a['aria-current'] = 'page'
  return a
}

/** Puts a link (from the page, or a copy of one) in a row of the menu: the row, to append to the panel. */
export function makeMenuItem(link: HTMLAnchorElement): HTMLLIElement {
  const current = link.getAttribute('aria-current') === 'page'
  const { class: cls, ...rest } = menuItemAttrs(current)
  link.classList.add(cls)
  for (const [k, v] of Object.entries(rest)) link.setAttribute(k, v)
  const row = link.ownerDocument.createElement('li')
  row.setAttribute('role', 'none')
  row.append(link)
  return row
}

/** A new row of the menu, the same HTML as Menu.astro's. */
export function menuItem(p: MenuLink, doc: Document = document): HTMLLIElement {
  const link = doc.createElement('a')
  link.href = p.href
  if (p.current) link.setAttribute('aria-current', 'page')
  if (p.icon) link.append(p.icon)
  link.append(p.label)
  return makeMenuItem(link)
}

const SVG_NS = 'http://www.w3.org/2000/svg'
/** @lucide/astro's chevron-down, after the button's words; tests/unit/ui/menu.test.ts checks it is the same. */
export const MENU_CHEVRON: [string, Record<string, string>][] = [['path', { d: 'm6 9 6 6 6-6' }]]

function chevron(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  const attrs: Record<string, string> = {
    xmlns: SVG_NS,
    width: '16',
    height: '16',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: 'lucide lucide-chevron-down',
    'aria-hidden': 'true',
  }
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
  for (const [tag, a] of MENU_CHEVRON) {
    const child = doc.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(a)) child.setAttribute(k, v)
    svg.append(child)
  }
  return svg
}

/** A whole menu, closed: the same HTML as Menu.astro. Open it with `enhanceMenu()`. */
export function menu(p: MenuLook & { label: string; items: MenuLink[] }, doc: Document = document): HTMLDivElement {
  const root = doc.createElement('div')
  for (const [k, v] of Object.entries(menuRootAttrs(p))) root.setAttribute(k, v)
  const btn = doc.createElement('button')
  for (const [k, v] of Object.entries(menuButtonAttrs(p))) btn.setAttribute(k, v)
  const label = doc.createElement('span')
  label.className = 'ui-button__label'
  label.textContent = p.label
  btn.append(label, chevron(doc))
  const panel = doc.createElement('ul')
  for (const [k, v] of Object.entries(menuPanelAttrs(p))) panel.setAttribute(k, v)
  panel.append(...p.items.map((item) => menuItem(item, doc)))
  root.append(btn, panel)
  return root
}

export interface MenuController {
  readonly button: HTMLButtonElement
  readonly panel: HTMLElement
  isOpen(): boolean
  /** Opens it; `focus` moves the keyboard's focus to the first or last link. */
  open(focus?: 'first' | 'last'): void
  /** Closes it; `returnFocus` puts the focus back on the button. */
  close(returnFocus?: boolean): void
}

const controllers = new WeakMap<HTMLElement, MenuController>()

/** The links that can be chosen now: rows hidden by the page (folded back into a bar, say) are skipped. */
export function menuItems(panel: HTMLElement): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(`.${MENU_ITEM}`)].filter((a) => !a.closest('[hidden]'))
}

/** Where the arrows, Home and End move from link `index` of `count`; null for any other key. */
export function menuKeyTarget(key: string, index: number, count: number): number | null {
  if (count === 0) return null
  if (key === 'ArrowDown') return index < 0 ? 0 : (index + 1) % count
  if (key === 'ArrowUp') return index < 0 ? count - 1 : (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

/** Makes a menu open and close (once for each; calling it again gives the same controller). */
export function enhanceMenu(root: HTMLElement): MenuController {
  const known = controllers.get(root)
  if (known) return known
  const button = root.querySelector<HTMLButtonElement>(`.${MENU_BUTTON}`)!
  const panel = root.querySelector<HTMLElement>(`.${MENU_PANEL}`)!
  const doc = root.ownerDocument

  const isOpen = () => panel.hasAttribute('data-open')
  const focusItem = (which: 'first' | 'last') => {
    const items = menuItems(panel)
    items[which === 'first' ? 0 : items.length - 1]?.focus()
  }
  const open = (focus?: 'first' | 'last') => {
    panel.setAttribute('data-open', '')
    button.setAttribute('aria-expanded', 'true')
    if (focus) focusItem(focus)
  }
  const close = (returnFocus = false) => {
    if (!isOpen()) return
    panel.removeAttribute('data-open')
    button.setAttribute('aria-expanded', 'false')
    if (returnFocus) button.focus()
  }

  // A click with the keyboard (Enter or Space: no pointer, so detail 0) also moves into the menu.
  button.addEventListener('click', (e) => {
    if (isOpen()) close()
    else open(e.detail === 0 ? 'first' : undefined)
  })
  button.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      open(e.key === 'ArrowDown' ? 'first' : 'last')
    } else if (e.key === 'Escape' && isOpen()) {
      e.preventDefault()
      close(true)
    }
  })
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close(true)
      return
    }
    if (e.key === 'Tab') {
      close()
      return
    }
    const items = menuItems(panel)
    const next = menuKeyTarget(e.key, items.indexOf(doc.activeElement as HTMLElement), items.length)
    if (next === null) return
    e.preventDefault()
    items[next].focus()
  })
  // A click anywhere outside, or the focus going elsewhere, closes it.
  doc.addEventListener('pointerdown', (e) => {
    if (isOpen() && !root.contains(e.target as Node)) close()
  })
  root.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null
    if (to && !root.contains(to)) close()
  })

  const controller: MenuController = { button, panel, isOpen, open, close }
  controllers.set(root, controller)
  return controller
}
