/*
 * Moving to another page of the site: the browser keeps showing the old page until the new one is ready, which on a
 * slow connection looks as if the click did nothing. So when a link to another page is followed and the new page has
 * not come within SKELETON_DELAY_MS, the old page's content (Starlight's <main>, title and all) is put away and the
 * shared placeholder shaped like a page of text (lib/ui/skeleton.ts, documentNode) is shown in its place, until the
 * browser shows the new page. A quick page shows no placeholder at all.
 *
 * The old content is only hidden, not removed, so it comes back as it was when the page is still there after all:
 * - the page left after all (`pagehide`): put back as it was before it goes, so coming back to it with the Back
 *   button, from the browser's back-forward cache, finds it as it was, scrolled where it was (and `pageshow` with
 *   `persisted` checks again);
 * - the move stopped (Esc, or the browser's stop button: the Navigation API's `navigateerror` where there is one);
 * - nothing come after a long while (a link that answered with no page, say).
 *
 * The homepage (`data-has-hero`) has no page of text to stand in for, and keeps itself as it is while the next page
 * comes. The page's own view transition (styles/starlight.css) is not touched: the old page it fades out is the
 * placeholder.
 */
import { documentNode, skeleton, SKELETON_DELAY_MS } from './ui/skeleton'

/** What is being read, for the placeholder's line for screen readers (lib/ui/skeleton.ts, skeletonLabel). */
export const PAGE_WHAT = '页面'
/** With no new page by then, the move is taken to have come to nothing, and the old content comes back. */
export const GIVE_UP_MS = 20_000

/** Marks <main> while its content is put away; styles/starlight.css hides all but the placeholder. */
const LEAVING = 'data-leaving'
/** Marks the placeholder in <main>. */
const PLACEHOLDER = 'data-page-placeholder'
/**
 * Marks the whole page meanwhile, for what stands outside <main> and speaks of the old page: the name of the section
 * read in the 本页内容 bar (styles/starlight.css hides it).
 */
const PAGE_LEAVING = 'data-page-leaving'

/** Pages of the site that are not pages to read: the components' preview, under astro dev only. */
const NOT_PAGES = /^\/dev\//
/** A file, not a page: a picture, a feed, robots.txt. */
const FILE = /\.(?!html?$)[a-z0-9]+$/i

/**
 * The link `event` follows, if it takes this tab to another page of the site: a plain click (or Enter) on a link to
 * this site, not to a place on this same page, not opening elsewhere or downloading, not stopped by another script.
 */
export function pageLink(event: MouseEvent, here: Location | URL = location): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) return null
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null
  const target = event.target
  if (!target || typeof (target as Element).closest !== 'function') return null
  const link = (target as Element).closest('a[href]')
  // An <a> in an SVG has an object for its href, not an address.
  if (!link || typeof (link as HTMLAnchorElement).href !== 'string') return null
  const a = link as HTMLAnchorElement
  if (a.hasAttribute('download')) return null
  const opens = (a.getAttribute('target') ?? '').trim().toLowerCase()
  if (opens && opens !== '_self') return null
  let url: URL
  try {
    url = new URL(a.href, here.href)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  if (url.origin !== here.origin) return null
  // A place on this same page: the browser scrolls to it, without leaving.
  if (url.hash && url.pathname === here.pathname && url.search === here.search) return null
  if (NOT_PAGES.test(url.pathname) || FILE.test(url.pathname)) return null
  return a
}

/**
 * Puts the page's content away and the placeholder in its place; returns what puts the content back. The placeholder
 * sits in a copy of the page's first panel (Starlight's `.content-panel` and `.sl-container`, without their content),
 * so it lines up with the title and the text it stands in for.
 *
 * A window scrolled down past the top of the content goes up to it at once, so the placeholder shows whole from its
 * title, under the top bar (its scroll-margin-top, styles/starlight.css); putting the content back scrolls the window
 * back where it was.
 */
export function showPlaceholder(main: HTMLElement, doc: Document = main.ownerDocument): () => void {
  const win = doc.defaultView!
  const focused = doc.activeElement instanceof win.HTMLElement ? doc.activeElement : null
  const scrolled = win.scrollY

  const panel = main.querySelector('.content-panel')
  const container = panel?.querySelector('.sl-container')
  const shell = panel && container ? (panel.cloneNode(false) as HTMLElement) : doc.createElement('div')
  const inner = panel && container ? (container.cloneNode(false) as HTMLElement) : shell
  if (inner !== shell) shell.append(inner)
  shell.removeAttribute('id')
  inner.removeAttribute('id')
  shell.setAttribute(PLACEHOLDER, '')
  inner.append(skeleton(documentNode(), { what: PAGE_WHAT }, doc))

  main.append(shell)
  main.setAttribute(LEAVING, '')
  doc.documentElement.setAttribute(PAGE_LEAVING, '')
  const top = shell.getBoundingClientRect().top - (parseFloat(win.getComputedStyle(shell).scrollMarginTop) || 0)
  if (top < 0) win.scrollTo({ top: win.scrollY + top, behavior: 'instant' })

  let done = false
  return () => {
    if (done) return
    done = true
    shell.remove()
    main.removeAttribute(LEAVING)
    doc.documentElement.removeAttribute(PAGE_LEAVING)
    win.scrollTo({ top: scrolled, behavior: 'instant' })
    if (focused?.isConnected && doc.activeElement !== focused) focused.focus({ preventScroll: true })
  }
}

export interface PlaceholderOptions {
  win?: Window
  delay?: number
  giveUp?: number
}

/** Shows the placeholder while the site moves to another page; returns what stops it (for the tests). */
export function placeholderWhileLeaving(o: PlaceholderOptions = {}): () => void {
  const win = o.win ?? window
  const doc = win.document
  const delay = o.delay ?? SKELETON_DELAY_MS
  const giveUp = o.giveUp ?? GIVE_UP_MS

  let timer: ReturnType<typeof setTimeout> | undefined
  let giveUpTimer: ReturnType<typeof setTimeout> | undefined
  let restore: (() => void) | null = null

  /** Back to the page as it was: no placeholder, none coming. */
  const reset = () => {
    clearTimeout(timer)
    clearTimeout(giveUpTimer)
    timer = giveUpTimer = undefined
    restore?.()
    restore = null
  }

  const main = () => (doc.documentElement.hasAttribute('data-has-hero') ? null : doc.querySelector<HTMLElement>('main'))

  const onClick = (event: MouseEvent) => {
    if (!pageLink(event, win.location) || !main()) return
    reset()
    timer = setTimeout(() => {
      timer = undefined
      const el = main()
      if (!el) return
      // On a phone the docs menu covers the page: close it, so the placeholder is seen.
      const menu = doc.querySelector<HTMLElement>('#starlight__sidebar')
      try {
        if (menu?.matches(':popover-open')) menu.hidePopover()
      } catch {
        // A browser without popovers shows the menu otherwise, and has no open menu to close.
      }
      restore = showPlaceholder(el, doc)
      giveUpTimer = setTimeout(reset, giveUp)
    }, delay)
  }
  const onKey = (event: KeyboardEvent) => {
    // Esc stops the page loading in the browser.
    if (event.key === 'Escape' && (timer || restore)) reset()
  }
  const onShow = (event: PageTransitionEvent) => {
    if (event.persisted) reset()
  }
  // Left, or put in the back-forward cache: the page as it was, for coming back to (a timer would otherwise run on
  // return). The new page is already shown by then, and the view transition has its picture of the old one.
  const onHide = reset

  // Bubbling, so a script that handles the click itself (and stops the move) has had its turn.
  win.addEventListener('click', onClick)
  win.addEventListener('keydown', onKey)
  win.addEventListener('pageshow', onShow)
  win.addEventListener('pagehide', onHide)
  const nav = (win as Window & { navigation?: EventTarget }).navigation
  nav?.addEventListener('navigateerror', reset)

  return () => {
    reset()
    win.removeEventListener('click', onClick)
    win.removeEventListener('keydown', onKey)
    win.removeEventListener('pageshow', onShow)
    win.removeEventListener('pagehide', onHide)
    nav?.removeEventListener('navigateerror', reset)
  }
}
