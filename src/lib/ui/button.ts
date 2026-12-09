/*
 * A button, or a link that looks like one (`ui-button`). Styles: components/ui/button.css. The same HTML comes from
 * components/ui/Button.astro (for pages made when the site is built) and from `button()` below (for parts made in the
 * browser): the attributes from `buttonAttrs()`, an icon before the words, the words in `ui-button__label`, an icon
 * after them.
 *
 * Variants, each one kind of action:
 * - `primary`: the one main action of a place, in the school's brick (the homepage's 报名入学).
 * - `strong`: a dark action that stands out in a quiet place (the bar's 让机器人去上学, signing in, "去…看全部").
 * - `secondary`: an action beside a primary one, or on its own where a dark one would be too loud.
 * - `quiet`: a tool: a hairline frame, plain words (the bar's 菜单, copying a number, the days, a like).
 * - `ghost`: no frame until the pointer is on it: a small icon (closing a panel, clearing a search, zooming).
 * - `text`: words in the link colour with the highlighter band, no frame. Only for a link that goes to another page
 *   ("看怎么报名 →", a homepage card's "看…→", a section's "看全部 →"), so always with `href`.
 *
 * Not `text`, though they may read like links:
 * - the way back from something opened to its list ("回到画廊"): BackButton.astro / `backButton()` (lib/ui/back-button.ts);
 * - an action on the page ("重新发送", "换一个邮箱"): `quiet`, `sm`;
 * - opening and folding more in place ("还有 N 个同类的问题", "展开其余 N 场"): `quiet`, `sm`;
 * - loading more of a list ("再看 20 条", "更早写完的诗"): `LOAD_MORE_LOOK` below.
 * tests/unit/ui/no-adhoc-ui.test.ts checks every `text` one has an `href` and none says 回到.
 */

export type ButtonVariant = 'primary' | 'strong' | 'secondary' | 'quiet' | 'ghost' | 'text'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonLook {
  variant?: ButtonVariant
  /** sm 2rem high, md 2.5rem, lg 3rem. */
  size?: ButtonSize
  /** Round ends (and, with `iconOnly`, a circle). */
  pill?: boolean
  /** Only an icon: as wide as it is high. Give it a name (`ariaLabel`). */
  iconOnly?: boolean
  /** More classes, for its place in the page. */
  className?: string
}

/**
 * Every "load more" under a list (the replays, the wall, the art club's pictures, the poems): `secondary`, the
 * variant for an action standing on its own where a dark one would be too loud, centred under what it adds to.
 */
export const LOAD_MORE_LOOK = { variant: 'secondary' } as const satisfies ButtonLook

const ROOT = 'ui-button'
const LABEL = 'ui-button__label'

/** The class and data attributes of a button; Button.astro spreads the same. */
export function buttonAttrs(p: ButtonLook = {}): Record<string, string> {
  const a: Record<string, string> = {
    class: [ROOT, p.className ?? ''].filter(Boolean).join(' '),
    'data-variant': p.variant ?? 'secondary',
    'data-size': p.size ?? 'md',
  }
  if (p.pill) a['data-pill'] = ''
  if (p.iconOnly) a['data-icon-only'] = ''
  return a
}

export interface ButtonProps extends ButtonLook {
  /** The words; none for an icon-only button. */
  label?: string | Node
  /** A link to this address instead of a button. */
  href?: string
  /** A button's type; default "button". */
  type?: 'button' | 'submit'
  /** An icon before the words, and one after them (an arrow, say). */
  icon?: Node
  iconEnd?: Node
  /** Its name for screen readers, when the words are not enough (or there are none). */
  ariaLabel?: string
  /** Cannot be used now: a button is `disabled`, a link `aria-disabled` and taken out of the Tab order. */
  disabled?: boolean
  /** Why it cannot be used, shown on hover. */
  disabledReason?: string
}

/** Builds a button or a link, the same HTML as Button.astro. */
export function button(p: ButtonProps, doc: Document = document): HTMLButtonElement | HTMLAnchorElement {
  const el = p.href !== undefined ? doc.createElement('a') : doc.createElement('button')
  for (const [k, v] of Object.entries(buttonAttrs(p))) el.setAttribute(k, v)
  if (p.href !== undefined) el.setAttribute('href', p.href)
  else el.setAttribute('type', p.type ?? 'button')
  if (p.ariaLabel) el.setAttribute('aria-label', p.ariaLabel)
  if (p.icon) el.append(p.icon)
  if (p.label !== undefined && p.label !== '') {
    const label = doc.createElement('span')
    label.className = LABEL
    label.append(p.label)
    el.append(label)
  }
  if (p.iconEnd) el.append(p.iconEnd)
  setButtonDisabled(el, !!p.disabled, p.disabledReason)
  return el
}

/** New words for a button made by `button()` or Button.astro, its icons kept. */
export function setButtonLabel(el: HTMLElement, label: string): void {
  let span = el.querySelector<HTMLElement>(`.${LABEL}`)
  if (!span) {
    span = el.ownerDocument.createElement('span')
    span.className = LABEL
    // Between the icons: before the last one when there are two (the icon after the words).
    const icons = el.querySelectorAll(':scope > svg')
    el.insertBefore(span, icons.length > 1 ? icons[icons.length - 1] : null)
  }
  span.textContent = label
}

/**
 * Says a button is at work (making a picture, say): a turning ring in place of its icon, not usable meanwhile, and
 * `aria-busy` for screen readers. Its words stay. Off again with `busy` false.
 */
export function setButtonBusy(el: HTMLElement, busy: boolean): void {
  el.toggleAttribute('data-busy', busy)
  if (busy) el.setAttribute('aria-busy', 'true')
  else el.removeAttribute('aria-busy')
  setButtonDisabled(el, busy)
}

/**
 * Makes a button (or a link made to look like one) usable or not. A link has no `disabled`: it is marked
 * `aria-disabled` and leaves the Tab order, and its address is kept aside until it can be used again.
 */
export function setButtonDisabled(el: HTMLElement, disabled: boolean, reason?: string): void {
  if (el.tagName === 'BUTTON') (el as HTMLButtonElement).disabled = disabled
  else {
    if (disabled) {
      el.setAttribute('aria-disabled', 'true')
      el.setAttribute('tabindex', '-1')
      const href = el.getAttribute('href')
      if (href !== null) {
        el.dataset.href = href
        el.removeAttribute('href')
      }
    } else {
      el.removeAttribute('aria-disabled')
      el.removeAttribute('tabindex')
      if (el.dataset.href !== undefined) {
        el.setAttribute('href', el.dataset.href)
        delete el.dataset.href
      }
    }
  }
  if (disabled && reason) el.title = reason
  else if (!disabled && reason) el.removeAttribute('title')
}
