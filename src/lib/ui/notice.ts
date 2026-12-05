/*
 * The sentence that stands where content would be (`ui-notice`): nothing there yet ("现在没有人。"), a place not open
 * yet ("图书馆还没有开放…"), something that could not be read ("暂时读不到…"), or a word about what just happened
 * (signing in). Styles: components/ui/notice.css. The same HTML comes from components/ui/Notice.astro and from
 * `notice()` below.
 *
 * The words say what happened, so the look does not depend on the kind: `tone` is there for the page's scripts and
 * tests, and to keep each sentence's kind written down. `center` for a sentence alone in a wide space; `boxed` for one
 * that stands out on a faint wash (a message after an action, a sentence over a picture).
 */

export type NoticeTone = 'empty' | 'closed' | 'error' | 'info'

export interface NoticeLook {
  tone?: NoticeTone
  center?: boolean
  boxed?: boolean
  /** More classes, for its place in the page. */
  className?: string
}

const ROOT = 'ui-notice'

/** The class and data attributes of a notice; Notice.astro spreads the same. */
export function noticeAttrs(p: NoticeLook = {}): Record<string, string> {
  const a: Record<string, string> = { class: [ROOT, p.className ?? ''].filter(Boolean).join(' '), 'data-tone': p.tone ?? 'empty' }
  if (p.center) a['data-center'] = ''
  if (p.boxed) a['data-boxed'] = ''
  return a
}

/** A notice: a paragraph (or `tag`, an <li> in a list, say) with the words, and a link after them if given. */
export function notice(
  text: string,
  p: NoticeLook & { tag?: 'p' | 'li' | 'div'; link?: { href: string; label: string } } = {},
  doc: Document = document,
): HTMLElement {
  const el = doc.createElement(p.tag ?? 'p')
  for (const [k, v] of Object.entries(noticeAttrs(p))) el.setAttribute(k, v)
  el.textContent = text
  if (p.link) {
    const a = doc.createElement('a')
    a.className = 'hl'
    a.href = p.link.href
    a.textContent = p.link.label
    el.append(' ', a)
  }
  return el
}
