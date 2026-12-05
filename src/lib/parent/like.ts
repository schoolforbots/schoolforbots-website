// A parent's like button: a heart and the count, filled once liked, for anything a parent can like on the site (a
// poetry club poem, an art club picture). Signed out it leads to the sign-in page, and back; on a host where one cannot
// sign in (a preview of the site) it says so. A like shows at once and goes back if the school says no. Styles:
// styles/like.css.
import { button as uiButton } from '../ui/button'
import { signInHref, type Answer } from './account'

const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.35-9.33-8.7C1.1 8.3 2.9 4.5 6.5 4.5c2.1 0 3.5 1.2 4.5 2.6 1-1.4 2.4-2.6 4.5-2.6 3.6 0 5.4 3.8 3.83 6.8C19 15.65 12 20 12 20z"/></svg>'

/** Whether the parent is signed in, and whether they can be on this host. */
export interface LikeContext {
  signedIn: boolean
  canSignIn: boolean
}

export interface LikeState {
  likes: number
  liked: boolean
}

export type LikeAnswer = Answer<{ likes?: unknown; liked?: unknown }>
type Refusal = Extract<LikeAnswer, { kind: 'refused' }>

export interface LikeOptions {
  ctx: LikeContext
  /** Asks the school to like it (`on`), or to take the like back. */
  set: (on: boolean) => Promise<LikeAnswer>
  /** It cannot be liked (any more): why, shown on hover; the button greyed. */
  closed?: string | null
  /**
   * What a refusal other than "not signed in" means: the words under the button, and whether it can no longer be
   * liked. Null for the usual words.
   */
  refused?: (a: Refusal) => { note: string; closed?: boolean } | null
  /** Told the likes the school answered with. */
  onChange?: (s: LikeState) => void
}

const TRY_AGAIN = '没有点上，过一会儿再试。'
const PREVIEW = '这是网站的预览，不能登录点赞。'

/** The most likes written out in full; past it, "999+" (screen readers still hear the number). */
export const LIKES_SHOWN = 999

/** The count on the button: up to three digits, so the button keeps its width (styles/like.css saves room for them). */
export const likeCount = (n: number) => (n > LIKES_SHOWN ? `${LIKES_SHOWN}+` : String(n))

/**
 * The button and, under it, the line that says why a like did not go through (`like-box`). The button keeps its width
 * from 0 to 999+ likes, so a like does not move it.
 */
export function makeLikeButton(start: LikeState, o: LikeOptions): HTMLElement {
  const box = document.createElement('div')
  box.className = 'like-box'
  const button = uiButton({ variant: 'quiet', pill: true, className: 'like' }) as HTMLButtonElement
  let { likes, liked } = start
  const show = () => {
    button.innerHTML = HEART
    const label = document.createElement('span')
    label.className = 'ui-button__label like-count'
    label.textContent = likeCount(likes)
    button.append(label)
    button.setAttribute('aria-pressed', String(liked))
    button.setAttribute('aria-label', `${liked ? '已点赞' : '点赞'}，${likes} 个赞`)
  }
  const close = (why: string) => {
    button.disabled = true
    button.title = why
  }
  show()
  if (o.closed) close(o.closed)
  const note = document.createElement('p')
  note.className = 'like-note'
  note.hidden = true
  const say = (words: string) => {
    note.textContent = words
    note.hidden = false
  }
  const signIn = () => location.assign(signInHref(location.pathname + location.search))
  button.addEventListener('click', async () => {
    if (!o.ctx.signedIn) return o.ctx.canSignIn ? signIn() : say(PREVIEW)
    // At once on the page; back if the school says no.
    const before = { likes, liked }
    liked = !liked
    likes = Math.max(0, likes + (liked ? 1 : -1))
    show()
    button.dataset.pop = liked ? 'in' : 'out'
    button.querySelector('svg')?.addEventListener('animationend', () => delete button.dataset.pop, { once: true })
    button.disabled = true
    note.hidden = true
    const a = await o.set(liked)
    button.disabled = false
    if (a.kind === 'ok') {
      if (typeof a.body?.likes === 'number') likes = a.body.likes
      if (typeof a.body?.liked === 'boolean') liked = a.body.liked
      show()
      o.onChange?.({ likes, liked })
      return
    }
    ;({ likes, liked } = before)
    show()
    if (a.kind === 'refused' && a.status === 401) return signIn()
    const meant = a.kind === 'refused' ? o.refused?.(a) : null
    if (meant?.closed) close(meant.note)
    say(meant?.note ?? TRY_AGAIN)
  })
  box.append(button, note)
  return box
}
