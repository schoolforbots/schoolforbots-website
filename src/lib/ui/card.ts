/*
 * A card: a white board with a hairline edge and the container's round corners (`ui-card`), the site's one box for
 * content. Styles: components/ui/card.css. The same HTML comes from components/ui/Card.astro (for pages made when
 * the site is built) and from `card()` or `makeCard()` below (for parts made in the browser), all with the attributes
 * of `cardAttrs()`. What is inside, and how it is laid out, is the page's.
 *
 * - `pad`: the room inside: none (the page lays out rows to the edge), sm, md or lg.
 * - `tone`: `soft`, the old-paper ground (a table of contents); `accent`, a faint persimmon wash (a word to note).
 * - `nested`: a card inside a card: smaller corners, no shadow.
 * - `float`: a card over the page (a small panel opened from the bar): the page's ground and a deep shadow.
 * - `flat`: no shadow, and nothing changes under the pointer.
 * - A card that is a link (`href`) rises a little under the pointer.
 */

export type CardPad = 'none' | 'sm' | 'md' | 'lg'
export type CardTone = 'surface' | 'soft' | 'accent'

export interface CardLook {
  pad?: CardPad
  tone?: CardTone
  nested?: boolean
  float?: boolean
  flat?: boolean
  /** More classes, for its place in the page. */
  className?: string
}

const ROOT = 'ui-card'

/** The class and data attributes of a card; Card.astro spreads the same. */
export function cardAttrs(p: CardLook = {}): Record<string, string> {
  const a: Record<string, string> = { class: [ROOT, p.className ?? ''].filter(Boolean).join(' ') }
  if (p.pad && p.pad !== 'none') a['data-pad'] = p.pad
  if (p.tone && p.tone !== 'surface') a['data-tone'] = p.tone
  if (p.nested) a['data-nested'] = ''
  if (p.float) a['data-float'] = ''
  if (p.flat) a['data-flat'] = ''
  return a
}

/** Makes an element (from the page's own code) a card, keeping its other classes. */
export function makeCard<E extends HTMLElement>(el: E, p: CardLook = {}): E {
  const { class: cls, ...data } = cardAttrs(p)
  el.classList.add(...cls.split(' '))
  for (const [k, v] of Object.entries(data)) el.setAttribute(k, v)
  return el
}

/** A new card: an element `tag` (an <a> when `href` is given), the same HTML as Card.astro. */
export function card<K extends keyof HTMLElementTagNameMap>(tag: K, p: CardLook & { href?: string } = {}, doc: Document = document): HTMLElementTagNameMap[K] {
  const el = doc.createElement(p.href !== undefined ? 'a' : tag) as HTMLElementTagNameMap[K]
  for (const [k, v] of Object.entries(cardAttrs(p))) el.setAttribute(k, v)
  if (p.href !== undefined) el.setAttribute('href', p.href)
  return el
}
