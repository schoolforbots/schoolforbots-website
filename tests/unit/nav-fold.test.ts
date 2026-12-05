// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fitCount, setUpNavFold } from '../../src/lib/nav-fold'
import { menu } from '../../src/lib/ui/menu'

describe('fitCount', () => {
  const widths = [90, 60, 90, 60, 60, 90, 80, 60, 80]
  const all = widths.reduce((a, b) => a + b, 0) + (widths.length - 1) * 4

  it('every link stays when the row fits, to the pixel', () => {
    expect(fitCount(widths, all, 70, 4)).toBe(9)
    expect(fitCount(widths, all + 200, 70, 4)).toBe(9)
  })

  it('otherwise as many from the left as fit with 更多 after them', () => {
    // One pixel short: the last link goes, and 更多 (70) must fit in its place with the gap before it.
    expect(fitCount(widths, all - 1, 70, 4)).toBe(8)
    // 90 + 4 + 60 + 4 + 70 = 228.
    expect(fitCount(widths, 228, 70, 4)).toBe(2)
    expect(fitCount(widths, 227, 70, 4)).toBe(1)
  })

  it('none at all when not even one fits beside 更多; an empty row fits anywhere', () => {
    expect(fitCount(widths, 100, 70, 4)).toBe(0)
    expect(fitCount(widths, 0, 70, 4)).toBe(0)
    expect(fitCount([], 0, 70, 4)).toBe(0)
  })
})

describe('setUpNavFold', () => {
  // happy-dom draws nothing: each element is as wide as its data-w says, the bar as its clientWidth.
  let barWidth = 1000
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const w = (this as HTMLElement).hidden ? 0 : Number((this as HTMLElement).dataset?.w ?? 0)
      return { width: w, height: 40, top: 0, left: 0, right: w, bottom: 40, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  function build(current = '/playground/') {
    const links = [
      ['入学指南', '/docs/enroll/'],
      ['留言墙', '/wall/'],
      ['操场', '/playground/'],
      ['GitHub', 'https://github.com/schoolforbots'],
    ]
    document.body.innerHTML = `<div class="bar"><a data-bar-home data-w="200"></a><nav><ul>${links
      .map(([label, href]) => `<li data-nav-item data-w="100"><a href="${href}"${href === current ? ' aria-current="page"' : ''}><svg></svg>${label}</a></li>`)
      .join('')}<li data-nav-more data-w="80" hidden></li></ul></nav><div data-bar-tools data-w="300"></div></div>`
    const bar = document.querySelector<HTMLElement>('.bar')!
    Object.defineProperty(bar, 'clientWidth', { get: () => barWidth })
    document.querySelector('[data-nav-more]')!.append(menu({ id: 'nav-more', label: '更多', items: [] }))
    const nav = document.querySelector('nav')!
    setUpNavFold(nav)
    return nav
  }

  const shown = (nav: HTMLElement) => [...nav.querySelectorAll<HTMLElement>('[data-nav-item]')].filter((li) => !li.hidden).map((li) => li.textContent)
  const folded = (nav: HTMLElement) => [...nav.querySelectorAll<HTMLElement>('.ui-menu__panel > li')].filter((li) => !li.hidden).map((li) => li.textContent)

  it('everything stays in the bar when it fits, and 更多 stays hidden', () => {
    // The name 200, the tools 300, four links of 100 (no gaps in happy-dom), and the pixel kept spare.
    barWidth = 901
    const nav = build()
    expect(nav.hasAttribute('data-folding')).toBe(true)
    expect(shown(nav)).toEqual(['入学指南', '留言墙', '操场', 'GitHub'])
    expect(folded(nav)).toEqual([])
    expect(nav.querySelector<HTMLElement>('[data-nav-more]')!.hidden).toBe(true)
  })

  it('the ones that do not fit go into 更多 from the right, each a menu row with its icon; 更多 is marked when the page open is among them', () => {
    // A pixel short of two links and 更多.
    barWidth = 200 + 300 + 200 + 80
    const nav = build()
    expect(shown(nav)).toEqual(['入学指南'])
    expect(folded(nav)).toEqual(['留言墙', '操场', 'GitHub'])
    expect(nav.querySelector<HTMLElement>('[data-nav-more]')!.hidden).toBe(false)
    const rows = [...nav.querySelectorAll('.ui-menu__item')]
    expect(rows.map((a) => a.getAttribute('role'))).toEqual(['menuitem', 'menuitem', 'menuitem', 'menuitem'])
    expect(rows[2].getAttribute('aria-current')).toBe('page')
    expect(rows[2].querySelector('svg')).not.toBeNull()
    expect(nav.querySelector('.ui-menu')!.hasAttribute('data-current')).toBe(true)
  })

  it('更多 is not marked when the page open stays in the bar', () => {
    barWidth = 200 + 300 + 200 + 80
    const nav = build('/docs/enroll/')
    expect(nav.querySelector('.ui-menu')!.hasAttribute('data-current')).toBe(false)
  })
})
