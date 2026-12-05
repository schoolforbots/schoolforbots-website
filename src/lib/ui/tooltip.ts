/*
 * A tooltip: a short explanation in a small card over a word or a mark (`ui-tooltip`). Styles: components/ui/tooltip.css.
 *
 * Two ways to place one:
 * - Inside the thing it explains (`ui-tooltip-host`), shown while the pointer is on that thing or it has the keyboard's
 *   focus, by the stylesheet alone, so it works without script too: a glossary term in the docs
 *   (lib/glossary/hast-terms.mjs), or components/ui/Tooltip.astro, or `tooltipHost()` below.
 * - One card that a script moves from mark to mark and shows with `data-open` (`showTooltip()`): the live campus's
 *   timeline (lib/live/timeline.ts).
 *
 * Either way Escape hides it (`dismissTooltipsOnEscape()`, run once for the page), until the pointer or the focus
 * leaves and comes back. The card itself is `role="tooltip"`; what it explains points at it with aria-describedby.
 */

export const TOOLTIP = 'ui-tooltip'
export const TOOLTIP_HOST = 'ui-tooltip-host'

/** Where a card inside its host goes: centred above it, or below. Without one, the host's page places it. */
export type TooltipPlace = 'above' | 'below'

/** The card's attributes; Tooltip.astro and the glossary's terms use the same. */
export function tooltipAttrs(id: string, place?: TooltipPlace): Record<string, string> {
  const a: Record<string, string> = { class: TOOLTIP, role: 'tooltip', id }
  if (place) a['data-place'] = place
  return a
}

/** A card with these words (or nodes), hidden until shown. */
export function tooltip(id: string, content: string | Node[], doc: Document = document, place?: TooltipPlace): HTMLSpanElement {
  const tip = doc.createElement('span')
  for (const [k, v] of Object.entries(tooltipAttrs(id, place))) tip.setAttribute(k, v)
  if (typeof content === 'string') tip.textContent = content
  else tip.append(...content)
  return tip
}

/**
 * Makes `trigger` the host of a card with `text`: the card goes inside it, and the trigger points at it. A trigger the
 * keyboard cannot reach (not a link, button or field) becomes a stop of the Tab key.
 */
export function tooltipHost(trigger: HTMLElement, id: string, text: string, place: TooltipPlace = 'above'): HTMLElement {
  trigger.classList.add(TOOLTIP_HOST)
  trigger.setAttribute('aria-describedby', id)
  if (trigger.tabIndex < 0 && !trigger.hasAttribute('tabindex')) trigger.tabIndex = 0
  trigger.append(tooltip(id, text, trigger.ownerDocument, place))
  return trigger
}

/** Shows or hides a card moved by a script. */
export function showTooltip(tip: HTMLElement, open: boolean): void {
  tip.toggleAttribute('data-open', open)
}

const enhanced = new WeakSet<Document>()

/**
 * Escape hides the tooltip of what the pointer is on or what has the focus (and a script's open card), until the
 * pointer leaves that thing or the focus moves on. Once for a page; calling it again does nothing.
 */
export function dismissTooltipsOnEscape(doc: Document = document): void {
  if (enhanced.has(doc)) return
  enhanced.add(doc)
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    const hosts = new Set(doc.querySelectorAll<HTMLElement>(`.${TOOLTIP_HOST}:hover`))
    const focused = doc.activeElement?.closest<HTMLElement>(`.${TOOLTIP_HOST}`)
    if (focused) hosts.add(focused)
    for (const host of hosts) host.setAttribute('data-dismissed', '')
    for (const tip of doc.querySelectorAll<HTMLElement>(`.${TOOLTIP}[data-open]`)) {
      tip.removeAttribute('data-open')
      tip.dispatchEvent(new CustomEvent('tooltip-dismiss', { bubbles: true }))
    }
  })
  const leave = (e: Event) => {
    const host = (e.target as Element | null)?.closest?.(`.${TOOLTIP_HOST}[data-dismissed]`)
    const to = (e as PointerEvent | FocusEvent).relatedTarget as Node | null
    if (host && !(to && host.contains(to))) host.removeAttribute('data-dismissed')
  }
  doc.addEventListener('pointerout', leave)
  doc.addEventListener('focusout', leave)
}
