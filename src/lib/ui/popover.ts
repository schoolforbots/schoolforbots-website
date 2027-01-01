/*
 * A small panel a button opens over the page (`ui-popover`): a few lines and links that are there when asked for.
 * Styles: components/ui/popover.css; the HTML: components/ui/Popover.astro. Not modal: the page goes on behind it, and
 * the keyboard walks from the button into the panel and out again.
 *
 * It closes with its button, with Escape (the focus goes back to the button), with a press elsewhere, and when the
 * keyboard's focus leaves it. That Escape is the panel's alone: the page's own keys do not hear it. It opens to the
 * side of its button, above or below, with more room, and never past the edge of the window or under the page's top
 * bar, also when the page is scrolled with it open. What does not fit is scrolled inside it.
 */
const HOST = 'ui-popover-host'
const PANEL = 'ui-popover'
/** Kept free between the panel and the edge of the window, in px. */
const EDGE = 8

export function mountPopover(host: HTMLElement, signal?: AbortSignal): void {
  const doc = host.ownerDocument
  const win = doc.defaultView!
  const opener = host.querySelector<HTMLElement>('[aria-expanded]')!
  const panel = host.querySelector<HTMLElement>(`.${PANEL}`)!
  const isOpen = () => host.hasAttribute('data-open')

  function set(open: boolean) {
    host.toggleAttribute('data-open', open)
    opener.setAttribute('aria-expanded', String(open))
    if (open) place()
  }
  function place() {
    const { scrollTop } = panel
    panel.style.maxHeight = panel.style.translate = ''
    const at = host.getBoundingClientRect()
    // A page with a bar over its top says so where it says how far to scroll to a heading.
    const top = Math.max(EDGE, parseFloat(win.getComputedStyle(doc.documentElement).scrollPaddingTop) || 0)
    const above = at.top - top - EDGE
    const below = win.innerHeight - at.bottom - 2 * EDGE
    const up = panel.offsetHeight > below && above > below
    host.dataset.side = up ? 'above' : 'below'
    panel.style.maxHeight = `${Math.max(0, up ? above : below)}px`
    // Its right edge is the host's; it moves over where the left one would be outside.
    const out = EDGE - (at.right - panel.offsetWidth)
    if (out > 0) panel.style.translate = `${out}px 0`
    panel.scrollTop = scrollTop
  }

  const listen = { signal }
  for (const moved of ['scroll', 'resize']) win.addEventListener(moved, () => isOpen() && place(), { signal, passive: true })
  opener.addEventListener('click', () => set(!isOpen()), listen)
  doc.addEventListener('click', (e) => isOpen() && !host.contains(e.target as Node) && set(false), listen)
  host.addEventListener('focusout', (e) => {
    const to = e.relatedTarget as Node | null
    if (to && isOpen() && !host.contains(to)) set(false)
  }, listen)
  // On the way down, before any other key handler of the page.
  doc.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !isOpen()) return
      e.stopPropagation()
      e.preventDefault()
      if (host.contains(doc.activeElement) || doc.activeElement === doc.body) opener.focus()
      set(false)
    },
    { signal, capture: true },
  )
}

/** Every one in `root`. */
export function mountPopovers(root: ParentNode, signal?: AbortSignal): void {
  for (const host of root.querySelectorAll<HTMLElement>(`.${HOST}`)) mountPopover(host, signal)
}
