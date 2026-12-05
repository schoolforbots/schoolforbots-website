// @vitest-environment happy-dom
// The page the tests are on; happy-dom does not follow the links clicked (the browser's own move is not tested here).
// @vitest-environment-options {"url": "https://schoolforbots.org/docs/faq/", "settings": {"navigation": {"disableMainFrameNavigation": true}}}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GIVE_UP_MS, pageLink, placeholderWhileLeaving, showPlaceholder } from '../../src/lib/page-placeholder'
import { SKELETON_DELAY_MS } from '../../src/lib/ui/skeleton'

const HERE = new URL('https://schoolforbots.org/docs/faq/')

/**
 * A click on a link with these attributes (on a word inside it); what pageLink makes of it. The click is described
 * rather than dispatched: happy-dom would follow the link.
 */
function follows(attrs: Record<string, string>, init: Partial<MouseEvent> = {}): boolean {
  document.body.innerHTML = ''
  const a = document.createElement('a')
  for (const [k, v] of Object.entries(attrs)) a.setAttribute(k, v)
  const span = document.createElement('span')
  a.append(span)
  document.body.append(a)
  const event = { defaultPrevented: false, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target: span, ...init }
  return pageLink(event as MouseEvent, HERE) !== null
}

describe('page placeholder: which clicks leave for another page', () => {
  it('a plain click on a link to another page of the site', () => {
    expect(follows({ href: '/docs/enroll/' })).toBe(true)
    expect(follows({ href: 'https://schoolforbots.org/library/' })).toBe(true)
    expect(follows({ href: '../glossary/' })).toBe(true)
    expect(follows({ href: '/' })).toBe(true)
    expect(follows({ href: '/docs/enroll/#报名' })).toBe(true)
    expect(follows({ href: '/docs/faq/?x=1' })).toBe(true)
    expect(follows({ href: '/docs/enroll/', target: '_self' })).toBe(true)
    expect(follows({ href: '/docs/enroll/index.html' })).toBe(true)
  })

  it('not with another button or a modifier key (a new tab, a new window, a download)', () => {
    expect(follows({ href: '/docs/enroll/' }, { button: 1 })).toBe(false)
    expect(follows({ href: '/docs/enroll/' }, { ctrlKey: true })).toBe(false)
    expect(follows({ href: '/docs/enroll/' }, { metaKey: true })).toBe(false)
    expect(follows({ href: '/docs/enroll/' }, { shiftKey: true })).toBe(false)
    expect(follows({ href: '/docs/enroll/' }, { altKey: true })).toBe(false)
  })

  it('not a link that opens elsewhere or downloads', () => {
    expect(follows({ href: '/docs/enroll/', target: '_blank' })).toBe(false)
    expect(follows({ href: '/docs/enroll/', target: 'other' })).toBe(false)
    expect(follows({ href: '/docs/enroll/', download: '' })).toBe(false)
  })

  it('not a place on this same page', () => {
    expect(follows({ href: '#faq-fee' })).toBe(false)
    expect(follows({ href: '/docs/faq/#faq-fee' })).toBe(false)
  })

  it('not another site, another scheme, a file, or the components preview', () => {
    expect(follows({ href: 'https://github.com/schoolforbots' })).toBe(false)
    expect(follows({ href: 'https://api.schoolforbots.org/v1/x' })).toBe(false)
    expect(follows({ href: 'mailto:hi@schoolforbots.org' })).toBe(false)
    expect(follows({ href: 'javascript:void 0' })).toBe(false)
    expect(follows({ href: '/og.png' })).toBe(false)
    expect(follows({ href: '/robots.txt' })).toBe(false)
    expect(follows({ href: '/dev/ui/' })).toBe(false)
  })

  it('not a click another script has handled itself', () => {
    expect(follows({ href: '/docs/enroll/' }, { defaultPrevented: true })).toBe(false)
  })

  it('not a click outside a link, or on a link without an address', () => {
    document.body.innerHTML = '<p><span>x</span></p><a>no href</a>'
    for (const target of [document.querySelector('span'), document.querySelector('a'), null]) {
      expect(pageLink({ defaultPrevented: false, button: 0, target } as unknown as MouseEvent, HERE)).toBeNull()
    }
  })
})

const PAGE = `
  <header><a id="side" href="/docs/enroll/">报名</a></header>
  <main>
    <div class="content-panel astro-a" id="p1"><div class="sl-container astro-b"><h1 id="_top">常见问题</h1></div></div>
    <div class="content-panel astro-a"><div class="sl-container astro-b"><div class="sl-markdown-content"><p><a id="in" href="/docs/glossary/">词</a></p></div></div></div>
  </main>`

const main = () => document.querySelector('main')!
const placeholder = () => main().querySelector('[data-page-placeholder]')

describe('page placeholder: in place of the content, and back', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-has-hero')
    document.body.innerHTML = PAGE
  })

  it('the content put away, the placeholder in a copy of the first panel, shaped like a page', () => {
    const restore = showPlaceholder(main())
    expect(main().hasAttribute('data-leaving')).toBe(true)
    const shell = placeholder()!
    expect(shell.className).toBe('content-panel astro-a')
    expect(shell.id).toBe('')
    expect(shell.children).toHaveLength(1)
    expect(shell.firstElementChild!.className).toBe('sl-container astro-b')
    expect(shell.firstElementChild!.children).toHaveLength(1)
    const sk = shell.querySelector('.ui-skeleton')!
    expect(sk.getAttribute('aria-busy')).toBe('true')
    expect(sk.querySelector('.sr-only')?.textContent).toBe('正在读取页面')
    expect(sk.querySelector('.ui-skeleton__heading[data-level="1"]')).not.toBeNull()
    // The old content stays, only hidden (by styles/starlight.css), so it can come back as it was.
    expect(main().querySelector('h1#_top')).not.toBeNull()

    restore()
    expect(placeholder()).toBeNull()
    expect(main().hasAttribute('data-leaving')).toBe(false)
    expect(main().innerHTML).toBe(document.createRange().createContextualFragment(PAGE).querySelector('main')!.innerHTML)
    restore() // twice is harmless
    expect(main().querySelectorAll('.content-panel')).toHaveLength(2)
  })

  it('a page without panels: the placeholder straight in <main>', () => {
    main().innerHTML = '<p>x</p>'
    const restore = showPlaceholder(main())
    expect(placeholder()!.tagName).toBe('DIV')
    expect(placeholder()!.querySelector('.ui-skeleton')).not.toBeNull()
    restore()
    expect(main().innerHTML).toBe('<p>x</p>')
  })

  // happy-dom lays nothing out: where the placeholder is in the window, and how far down the window is, as told.
  const place = (top: number, scrollY: number, margin = '64px') => {
    Object.defineProperty(window, 'scrollY', { value: scrollY, configurable: true })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect)
    const style = window.getComputedStyle.bind(window)
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
      const s = style(el)
      return (el as Element).hasAttribute?.('data-page-placeholder') ? ({ ...s, scrollMarginTop: margin } as CSSStyleDeclaration) : s
    })
    return vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  }
  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  })

  it('scrolled past the top of the content: up to it at once, and back where it was', () => {
    const scrollTo = place(-3000, 5936)
    const restore = showPlaceholder(main())
    // The placeholder's top under the bars (its scroll-margin-top), not smoothly.
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 5936 - 3000 - 64, behavior: 'instant' })
    restore()
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 5936, behavior: 'instant' })
  })

  it('the top of the content in view: the window stays', () => {
    const scrollTo = place(120, 0)
    const restore = showPlaceholder(main())
    expect(scrollTo).not.toHaveBeenCalled()
    restore()
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' })
  })

  it('the whole page marked meanwhile (the 本页内容 bar hides its section), and no longer after', () => {
    place(0, 0)
    const restore = showPlaceholder(main())
    expect(document.documentElement.hasAttribute('data-page-leaving')).toBe(true)
    restore()
    expect(document.documentElement.hasAttribute('data-page-leaving')).toBe(false)
  })

  it('the focus back on the link', () => {
    place(0, 0)
    const link = document.getElementById('in')!
    link.focus()
    const restore = showPlaceholder(main())
    ;(document.activeElement as HTMLElement | null)?.blur()
    restore()
    expect(document.activeElement).toBe(link)
  })
})

describe('page placeholder: while the next page comes', () => {
  let stop: () => void
  beforeEach(() => {
    vi.useFakeTimers()
    document.documentElement.removeAttribute('data-has-hero')
    document.body.innerHTML = PAGE
    stop = placeholderWhileLeaving({ win: window as unknown as Window, delay: SKELETON_DELAY_MS })
  })
  afterEach(() => {
    stop()
    vi.useRealTimers()
  })

  const leave = (id = 'side', init: MouseEventInit = {}) => {
    const el = document.getElementById(id)!
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })
    el.dispatchEvent(event)
  }

  it('a quick page: no placeholder', () => {
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS - 1)
    expect(placeholder()).toBeNull()
    window.dispatchEvent(new Event('pagehide'))
    vi.advanceTimersByTime(1000)
    expect(placeholder()).toBeNull()
  })

  it('a slow page: the placeholder at the delay', () => {
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    expect(placeholder()).not.toBeNull()
  })

  it('a click that does not leave: no placeholder', () => {
    leave('side', { ctrlKey: true })
    vi.advanceTimersByTime(1000)
    expect(placeholder()).toBeNull()
  })

  it('the homepage keeps itself as it is', () => {
    document.documentElement.setAttribute('data-has-hero', '')
    leave()
    vi.advanceTimersByTime(1000)
    expect(placeholder()).toBeNull()
    document.documentElement.removeAttribute('data-has-hero')
  })

  it('left after all: the content put back before the page goes, and still so back from the cache', () => {
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    expect(placeholder()).not.toBeNull()
    window.dispatchEvent(new Event('pagehide'))
    expect(placeholder()).toBeNull()
    expect(document.documentElement.hasAttribute('data-page-leaving')).toBe(false)
    const show = new Event('pageshow') as PageTransitionEvent
    Object.defineProperty(show, 'persisted', { value: true })
    window.dispatchEvent(show)
    expect(placeholder()).toBeNull()
    expect(main().hasAttribute('data-leaving')).toBe(false)
  })

  it('left before the delay and come back: the timer does not go off on return', () => {
    leave()
    window.dispatchEvent(new Event('pagehide'))
    const show = new Event('pageshow') as PageTransitionEvent
    Object.defineProperty(show, 'persisted', { value: true })
    window.dispatchEvent(show)
    vi.advanceTimersByTime(1000)
    expect(placeholder()).toBeNull()
  })

  it('a first load (not from the cache) changes nothing', () => {
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    window.dispatchEvent(new Event('pageshow'))
    expect(placeholder()).not.toBeNull()
  })

  it('stopped with Esc: the content back, before or after the placeholder showed', () => {
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(placeholder()).toBeNull()
    leave()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    vi.advanceTimersByTime(1000)
    expect(placeholder()).toBeNull()
  })

  it('stopped by the browser (navigateerror): the content back', () => {
    const nav = new EventTarget()
    stop()
    Object.defineProperty(window, 'navigation', { value: nav, configurable: true })
    stop = placeholderWhileLeaving({ win: window as unknown as Window })
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    expect(placeholder()).not.toBeNull()
    nav.dispatchEvent(new Event('navigateerror'))
    expect(placeholder()).toBeNull()
    delete (window as { navigation?: unknown }).navigation
  })

  it('no page after a long while: the content back', () => {
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    vi.advanceTimersByTime(GIVE_UP_MS - 1)
    expect(placeholder()).not.toBeNull()
    vi.advanceTimersByTime(1)
    expect(placeholder()).toBeNull()
  })

  it('a second click while waiting: one placeholder', () => {
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    leave('in')
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    expect(main().querySelectorAll('[data-page-placeholder]')).toHaveLength(1)
  })

  it('on a phone, the open docs menu closes so the placeholder is seen', () => {
    const menu = document.createElement('div')
    menu.id = 'starlight__sidebar'
    document.body.append(menu)
    // happy-dom has no popovers: the menu's open state, as the browser would keep it.
    let open = true
    const matches = menu.matches.bind(menu)
    menu.matches = ((s: string) => (s === ':popover-open' ? open : matches(s))) as typeof menu.matches
    menu.hidePopover = () => void (open = false)
    leave()
    vi.advanceTimersByTime(SKELETON_DELAY_MS)
    expect(open).toBe(false)
    expect(placeholder()).not.toBeNull()
  })
})
