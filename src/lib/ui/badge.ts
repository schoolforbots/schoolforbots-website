/*
 * A badge: a few words or a number in a pill (`ui-badge`). Styles: components/ui/badge.css. The same HTML comes from
 * components/ui/Badge.astro and from `badge()` below.
 *
 * Tones, each one kind of word:
 * - `num`: a number or a moment to read first, on straw ("50 名在上课", "现在 12:48", "下一个上课日").
 * - `live`: something under way, on sprout green, with a dot ("正在上课", "在打第 3 局").
 * - `soft`: not there yet, in a hairline frame on old paper ("即将支持").
 * - `quiet`: a small count or state beside a name, faint ("等开局", the number of people in a place).
 * - `outline`: a label in a coloured frame ("科学", "维护"); the colour is --ui-badge-accent (persimmon unless the
 *   page sets another, as the notices' tags do), the words --ui-badge-ink (the link colour unless set).
 */

export type BadgeTone = 'num' | 'live' | 'soft' | 'quiet' | 'outline'
export type BadgeSize = 'sm' | 'md' | 'lg'

export interface BadgeLook {
  tone?: BadgeTone
  /** sm 0.75rem, md 0.8125rem, lg 0.875rem. */
  size?: BadgeSize
  /** A dot before the words (`live` has one anyway). */
  dot?: boolean
  /** More classes, for its place in the page. */
  className?: string
}

const ROOT = 'ui-badge'

/** The class and data attributes of a badge; Badge.astro spreads the same. */
export function badgeAttrs(p: BadgeLook = {}): Record<string, string> {
  const a: Record<string, string> = {
    class: [ROOT, p.className ?? ''].filter(Boolean).join(' '),
    'data-tone': p.tone ?? 'num',
    'data-size': p.size ?? 'md',
  }
  if (p.dot) a['data-dot'] = ''
  return a
}

/** A badge with these words. */
export function badge(text: string, p: BadgeLook = {}, doc: Document = document): HTMLSpanElement {
  const el = doc.createElement('span')
  for (const [k, v] of Object.entries(badgeAttrs(p))) el.setAttribute(k, v)
  el.textContent = text
  return el
}
