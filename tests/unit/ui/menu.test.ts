// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { enhanceMenu, makeMenuItem, menu, MENU_CHEVRON, menuItems, menuKeyTarget } from '../../../src/lib/ui/menu'

const ICONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../node_modules/@lucide/astro/src/icons')

const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))

function build() {
  const root = menu({
    id: 'm1',
    label: '更多',
    align: 'end',
    items: [
      { label: '留言墙', href: '/wall/' },
      { label: '足球社', href: '/football/', current: true },
      { label: 'GitHub', href: 'https://github.com/schoolforbots' },
    ],
  })
  document.body.append(root)
  return root
}

afterEach(() => document.body.replaceChildren())

describe('menu: the HTML', () => {
  it('a shared button that says it opens a menu, and a floating card of links', () => {
    const root = build()
    expect(root.className).toBe('ui-menu')
    expect(root.getAttribute('data-align')).toBe('end')
    const button = root.querySelector('button')!
    expect(button.classList.contains('ui-button')).toBe(true)
    expect(button.classList.contains('ui-menu__button')).toBe(true)
    expect(button.getAttribute('data-variant')).toBe('quiet')
    expect(button.type).toBe('button')
    expect(button.id).toBe('m1-button')
    expect(button.getAttribute('aria-haspopup')).toBe('menu')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.getAttribute('aria-controls')).toBe('m1')
    expect(button.textContent).toBe('更多')
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
    const panel = root.querySelector('ul')!
    expect(panel.id).toBe('m1')
    expect(panel.getAttribute('role')).toBe('menu')
    expect(panel.getAttribute('aria-labelledby')).toBe('m1-button')
    expect(panel.classList.contains('ui-card')).toBe(true)
    expect(panel.hasAttribute('data-float')).toBe(true)
    expect(panel.hasAttribute('data-open')).toBe(false)
    const rows = [...panel.children]
    expect(rows.map((r) => r.getAttribute('role'))).toEqual(['none', 'none', 'none'])
    const links = [...panel.querySelectorAll('a')]
    expect(links.map((a) => a.getAttribute('role'))).toEqual(['menuitem', 'menuitem', 'menuitem'])
    expect(links.map((a) => a.tabIndex)).toEqual([-1, -1, -1])
    expect(links.map((a) => a.getAttribute('aria-current'))).toEqual([null, 'page', null])
    expect(links.map((a) => a.textContent)).toEqual(['留言墙', '足球社', 'GitHub'])
  })

  it('a link from the page becomes a row, keeping its words, icon and current mark', () => {
    const a = document.createElement('a')
    a.href = '/live/'
    a.setAttribute('aria-current', 'page')
    a.className = 'bar-link'
    a.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), '校园实况')
    const row = makeMenuItem(a)
    expect(row.tagName).toBe('LI')
    expect(row.getAttribute('role')).toBe('none')
    expect(row.firstElementChild).toBe(a)
    expect(a.className).toBe('bar-link ui-menu__item')
    expect(a.getAttribute('role')).toBe('menuitem')
    expect(a.getAttribute('aria-current')).toBe('page')
    expect(a.querySelector('svg')).not.toBeNull()
  })

  it('draws the same chevron as @lucide/astro', () => {
    const file = readFileSync(join(ICONS_DIR, 'chevron-down.ts'), 'utf8')
    const data = JSON.parse(file.match(/const iconData: LucideIconData = (\{.*\});/)![1]) as { node: unknown }
    expect(MENU_CHEVRON).toEqual(data.node)
  })
})

describe('menu: the keyboard', () => {
  it('arrows go round, Home and End to the ends', () => {
    expect(menuKeyTarget('ArrowDown', -1, 3)).toBe(0)
    expect(menuKeyTarget('ArrowDown', 2, 3)).toBe(0)
    expect(menuKeyTarget('ArrowUp', 0, 3)).toBe(2)
    expect(menuKeyTarget('ArrowUp', -1, 3)).toBe(2)
    expect(menuKeyTarget('Home', 2, 3)).toBe(0)
    expect(menuKeyTarget('End', 0, 3)).toBe(2)
    expect(menuKeyTarget('Enter', 0, 3)).toBeNull()
    expect(menuKeyTarget('ArrowDown', -1, 0)).toBeNull()
  })

  it('Enter or Space (a click with no pointer) opens it on the first link; Escape closes it and returns to the button', () => {
    const root = build()
    const c = enhanceMenu(root)
    expect(enhanceMenu(root)).toBe(c)
    const links = [...root.querySelectorAll<HTMLElement>('a')]
    c.button.focus()
    c.button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    expect(c.isOpen()).toBe(true)
    expect(c.button.getAttribute('aria-expanded')).toBe('true')
    expect(c.panel.hasAttribute('data-open')).toBe(true)
    expect(document.activeElement).toBe(links[0])
    key(links[0], 'ArrowDown')
    expect(document.activeElement).toBe(links[1])
    key(links[1], 'End')
    expect(document.activeElement).toBe(links[2])
    key(links[2], 'ArrowDown')
    expect(document.activeElement).toBe(links[0])
    key(links[0], 'ArrowUp')
    expect(document.activeElement).toBe(links[2])
    key(links[2], 'Escape')
    expect(c.isOpen()).toBe(false)
    expect(c.button.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(c.button)
  })

  it('the up arrow on the button opens it on the last link; a click with the pointer opens it and a second closes it', () => {
    const root = build()
    const c = enhanceMenu(root)
    const links = [...root.querySelectorAll<HTMLElement>('a')]
    key(c.button, 'ArrowUp')
    expect(document.activeElement).toBe(links[2])
    c.close()
    c.button.focus()
    c.button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    expect(c.isOpen()).toBe(true)
    expect(document.activeElement).toBe(c.button)
    c.button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    expect(c.isOpen()).toBe(false)
  })

  it('rows the page hid are skipped', () => {
    const root = build()
    const c = enhanceMenu(root)
    const rows = [...c.panel.children] as HTMLElement[]
    rows[0].hidden = true
    expect(menuItems(c.panel).map((a) => a.textContent)).toEqual(['足球社', 'GitHub'])
    c.open('first')
    expect(document.activeElement?.textContent).toBe('足球社')
  })

  it('a click outside, Tab, or the focus moving away closes it', () => {
    const root = build()
    const outside = document.createElement('a')
    outside.href = '/'
    document.body.append(outside)
    const c = enhanceMenu(root)
    c.open('first')
    outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(c.isOpen()).toBe(false)
    c.open('first')
    root.querySelector('a')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(c.isOpen()).toBe(true)
    key(document.activeElement!, 'Tab')
    expect(c.isOpen()).toBe(false)
    c.open('first')
    outside.focus()
    expect(c.isOpen()).toBe(false)
  })
})
