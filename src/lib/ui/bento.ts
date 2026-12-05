/*
 * A bento grid (`ui-bento`): cards of different widths laid out without holes, three columns where there is room, two
 * on a tablet, one on a phone. Each card (`ui-bento-card`, a `ui-card`) has a head (an icon, a name, a badge at the
 * right for a live count), a body and a row of actions at its foot. Styles: components/ui/bento.css. The same HTML
 * comes from components/ui/Bento.astro and BentoCard.astro (for pages made when the site is built) and from
 * `bentoCard()` below (for parts made in the browser), all with the attributes of `bentoCardAttrs()`.
 *
 * - `span`: how many columns the card takes: 1 (default), 2 (two of three, or the whole row of two), or `full` (the
 *   whole row at every width).
 * - `closed`: the place is not open; the card turns grey (`setBentoClosed()` from a script).
 */
import { badge, type BadgeTone } from './badge'
import { cardAttrs } from './card'

export type BentoSpan = 1 | 2 | 'full'

export interface BentoCardLook {
  span?: BentoSpan
  closed?: boolean
  /** More classes, for its place in the page. */
  className?: string
}

const ROOT = 'ui-bento-card'

/** The class and data attributes of the grid; Bento.astro spreads the same. */
export function bentoAttrs(p: { className?: string } = {}): Record<string, string> {
  return { class: ['ui-bento', p.className ?? ''].filter(Boolean).join(' ') }
}

/** The class and data attributes of a card of the grid; BentoCard.astro spreads the same. */
export function bentoCardAttrs(p: BentoCardLook = {}): Record<string, string> {
  const a = cardAttrs({ pad: 'md', className: [ROOT, p.className ?? ''].filter(Boolean).join(' ') })
  if (p.span && p.span !== 1) a['data-span'] = String(p.span)
  if (p.closed) a['data-closed'] = ''
  return a
}

/** The class of each part of a card, the same in BentoCard.astro. */
export const BENTO_PARTS = {
  head: `${ROOT}__head`,
  icon: `${ROOT}__icon`,
  title: `${ROOT}__title`,
  count: `${ROOT}__count`,
  body: `${ROOT}__body`,
  foot: `${ROOT}__foot`,
} as const

export interface BentoCardProps extends BentoCardLook {
  title: string
  /** An icon (an <svg>), before the name. */
  icon?: Element
  /** The badge at the right of the head, and its tone. */
  count?: { text: string; tone?: BadgeTone }
  /** What is in the body, and the actions (buttons) at the foot. */
  body?: Node[]
  actions?: Node[]
  /** The heading's level; 3 unless said. */
  level?: 2 | 3 | 4
}

function part<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, cls: string): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag)
  el.className = cls
  return el
}

/** A card of the grid, the same HTML as BentoCard.astro. */
export function bentoCard(p: BentoCardProps, doc: Document = document): HTMLElement {
  const card = doc.createElement('article')
  for (const [k, v] of Object.entries(bentoCardAttrs(p))) card.setAttribute(k, v)
  const head = part(doc, 'header', BENTO_PARTS.head)
  if (p.icon) {
    const icon = part(doc, 'span', BENTO_PARTS.icon)
    icon.setAttribute('aria-hidden', 'true')
    icon.append(p.icon)
    head.append(icon)
  }
  const title = part(doc, `h${p.level ?? 3}` as 'h3', BENTO_PARTS.title)
  title.textContent = p.title
  head.append(title)
  if (p.count) head.append(badge(p.count.text, { tone: p.count.tone ?? 'quiet', className: BENTO_PARTS.count }, doc))
  const body = part(doc, 'div', BENTO_PARTS.body)
  body.append(...(p.body ?? []))
  card.append(head, body)
  if (p.actions?.length) {
    const foot = part(doc, 'div', BENTO_PARTS.foot)
    foot.append(...p.actions)
    card.append(foot)
  }
  return card
}

/** Turns a card grey (the place is not open), or back. */
export function setBentoClosed(card: HTMLElement, closed: boolean): void {
  card.toggleAttribute('data-closed', closed)
}

/** Sets the words and tone of the badge in a card's head (the one with the count class), making it if there is none. */
export function setBentoCount(card: HTMLElement, text: string, tone: BadgeTone = 'quiet'): void {
  const head = card.querySelector<HTMLElement>(`.${BENTO_PARTS.head}`)
  if (!head) return
  const old = head.querySelector<HTMLElement>(`.${BENTO_PARTS.count}`)
  // Kept from the page (data-*, aria-live): only the look and the words change.
  if (old) {
    old.dataset.tone = tone
    old.textContent = text
  } else head.append(badge(text, { tone, className: BENTO_PARTS.count }, card.ownerDocument))
}
