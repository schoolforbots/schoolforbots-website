// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseBarFit, fitCount, setUpNavFold, type BarMeasure } from '../../src/lib/nav-fold'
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

describe('chooseBarFit', () => {
  // Nine links; the wide look has a longer name, wider tools and larger links than the compact one.
  const compact: BarMeasure = { home: 126, tools: 410, links: [80, 54, 80, 54, 54, 80, 70, 54, 72], more: 60, linkGap: 2, barGap: 16 }
  const wide: BarMeasure = { home: 231, tools: 626, links: [88, 60, 88, 60, 60, 88, 78, 60, 80], more: 66, linkGap: 4, barGap: 16 }
  const needs = (m: BarMeasure) => m.home + m.tools + 2 * m.barGap + 1 + m.links.reduce((a, b) => a + b, 0) + (m.links.length - 1) * m.linkGap

  it('wide only where every link fits that way', () => {
    expect(chooseBarFit(needs(wide), compact, wide)).toEqual({ fit: 'wide', count: 9 })
    expect(chooseBarFit(needs(wide) - 1, compact, wide)).toEqual({ fit: 'compact', count: 9 })
  })

  it('compact before folding: links fold only where even the compact bar cannot hold them all', () => {
    expect(chooseBarFit(needs(compact), compact, wide)).toEqual({ fit: 'compact', count: 9 })
    expect(chooseBarFit(needs(compact) - 1, compact, wide).count).toBe(8)
    // Below 90rem the wide look is not measured at all.
    expect(chooseBarFit(needs(wide) + 100, compact)).toEqual({ fit: 'compact', count: 9 })
  })

  it('a wider bar never folds more links than a narrower one, nor goes back to compact', () => {
    let lastCount = 0
    let wideYet = false
    for (let room = 800; room <= 2000; room++) {
      const { fit, count } = chooseBarFit(room, compact, wide)
      expect(count, `at ${room}`).toBeGreaterThanOrEqual(lastCount)
      if (wideYet) expect(fit, `at ${room}`).toBe('wide')
      wideYet ||= fit === 'wide'
      lastCount = count
    }
    expect(wideYet).toBe(true)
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

  function build(current = '/football/') {
    const links = [
      ['入学指南', '/docs/enroll/'],
      ['留言墙', '/wall/'],
      ['足球社', '/football/'],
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
    // The window here is under 90rem: the compact bar.
    expect(document.querySelector<HTMLElement>('.bar')!.dataset.fit).toBe('compact')
    expect(shown(nav)).toEqual(['入学指南', '留言墙', '足球社', 'GitHub'])
    expect(folded(nav)).toEqual([])
    expect(nav.querySelector<HTMLElement>('[data-nav-more]')!.hidden).toBe(true)
  })

  it('the ones that do not fit go into 更多 from the right, each a menu row with its icon; 更多 is marked when the page open is among them', () => {
    // A pixel short of two links and 更多.
    barWidth = 200 + 300 + 200 + 80
    const nav = build()
    expect(shown(nav)).toEqual(['入学指南'])
    expect(folded(nav)).toEqual(['留言墙', '足球社', 'GitHub'])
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

describe('setUpNavFold: a group of links', () => {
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

  // 入学指南, 校园实况, the 课外活动 group (its own menu in the bar), GitHub: four items of 100.
  function build(current = '/art/') {
    const link = (label: string, href: string) => `<li data-nav-item data-w="100"><a href="${href}"${href === current ? ' aria-current="page"' : ''}><svg></svg>${label}</a></li>`
    document.body.innerHTML = `<div class="bar"><a data-bar-home data-w="200"></a><nav><ul>${link('入学指南', '/docs/enroll/')}${link('校园实况', '/live/')}<li data-nav-item data-nav-group data-w="100"></li>${link('GitHub', 'https://github.com/schoolforbots')}<li data-nav-more data-w="80" hidden></li></ul></nav><div data-bar-tools data-w="300"></div></div>`
    const bar = document.querySelector<HTMLElement>('.bar')!
    Object.defineProperty(bar, 'clientWidth', { get: () => barWidth })
    const group = menu({
      id: 'nav-activities',
      label: '课外活动',
      items: [
        { label: '留言墙', href: '/wall/', note: '学生留言', current: current === '/wall/' },
        { label: '美术社', href: '/art/', note: '像素画', current: current === '/art/' },
        'separator',
        { label: '回放', href: '/replays/', note: '家长看', current: current === '/replays/' },
      ],
    })
    document.querySelector('[data-nav-group]')!.append(group)
    document.querySelector('[data-nav-more]')!.append(menu({ id: 'nav-more', label: '更多', items: [] }))
    const nav = document.querySelector('nav')!
    setUpNavFold(nav)
    return nav
  }
  const more = (nav: HTMLElement) => nav.querySelector<HTMLElement>('[data-nav-more] .ui-menu__panel')!
  const visible = (panel: HTMLElement) => [...panel.children].filter((li) => !(li as HTMLElement).hidden) as HTMLElement[]

  it('in the bar it is one item whose menu opens with the keyboard', () => {
    barWidth = 901
    const nav = build()
    const group = nav.querySelector<HTMLElement>('[data-nav-group]')!
    expect(group.hidden).toBe(false)
    expect(visible(more(nav))).toEqual([])
    const button = group.querySelector<HTMLButtonElement>('.ui-menu__button')!
    button.focus()
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement?.getAttribute('href')).toBe('/wall/')
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(button)
  })

  it('folded, it is a titled part of 更多 (no menu in a menu), set apart by lines; 更多 is marked for a page in it', () => {
    // Room for one item and 更多: 校园实况, the group and GitHub fold.
    barWidth = 200 + 300 + 100 + 80 + 1
    const nav = build()
    expect(nav.querySelector<HTMLElement>('[data-nav-group]')!.hidden).toBe(true)
    const shown = visible(more(nav))
    expect(shown.map((li) => li.getAttribute('role') ?? li.className)).toEqual(['none', 'separator', 'none', 'separator', 'none'])
    const part = shown[2]
    expect(part.classList.contains('ui-menu__group')).toBe(true)
    const list = part.querySelector('ul')!
    expect(list.getAttribute('role')).toBe('group')
    expect(document.getElementById(list.getAttribute('aria-labelledby')!)?.textContent).toBe('课外活动')
    expect([...list.querySelectorAll('.ui-menu__item')].map((a) => a.getAttribute('href'))).toEqual(['/wall/', '/art/', '/replays/'])
    expect(list.querySelectorAll('[role="separator"]')).toHaveLength(1)
    expect(list.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/art/')
    expect(more(nav).querySelectorAll('.ui-menu__button, [role="menu"] [role="menu"]')).toHaveLength(0)
    expect(nav.querySelector('[data-nav-more] .ui-menu')!.hasAttribute('data-current')).toBe(true)
  })

  it('folded last of all but GitHub, no line before it; still in the bar, no line at all', () => {
    // Room for two items and 更多 (a pixel short of three): the group and GitHub fold.
    barWidth = 200 + 300 + 300 + 80
    let nav = build('/docs/enroll/')
    let shown = visible(more(nav))
    expect(shown.map((li) => li.getAttribute('role'))).toEqual(['none', 'separator', 'none'])
    expect(shown[0].classList.contains('ui-menu__group')).toBe(true)
    expect(nav.querySelector('[data-nav-more] .ui-menu')!.hasAttribute('data-current')).toBe(false)
    document.body.replaceChildren()
    // Room for three items and 更多: only GitHub folds.
    barWidth = 200 + 300 + 300 + 80 + 1
    nav = build()
    shown = visible(more(nav))
    expect(shown.map((li) => li.textContent)).toEqual(['GitHub'])
  })
})
