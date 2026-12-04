// The message walls page in the browser: a switch over the four walls, and the chosen wall's latest notes under it,
// newest first. The wall chosen is kept in the address (?wall=junior), so a link can point at one.
import { site } from '../../config/site'
import { schoolDateTime } from '../school/time'
import { readWall, WALLS, type WallId, type WallNote, type WallPage } from './wall'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const wallOf = (s: string | null): WallId => WALLS.find((w) => w.id === s)?.id ?? 'school'

/** One note: who wrote it and when, what it answers, and what it says. */
export function noteItem(note: WallNote, now: Date): HTMLLIElement {
  const li = el('li', 'note')
  // Which note it is, so the live page's bubbles can drop one taken down (wall-feed.ts).
  li.dataset.note = String(note.id)
  const head = el('p', 'note-head')
  head.append(el('span', 'who', note.student.displayName))
  const at = el('time', 'when', schoolDateTime(new Date(note.createdAt), now))
  at.dateTime = note.createdAt
  head.append(at)
  li.append(head)
  if (note.replyTo) {
    const quote = el('p', note.replyTo.gone ? 'reply gone' : 'reply')
    if (note.replyTo.gone || !note.replyTo.student) quote.textContent = '回复：原留言已经不在了'
    else {
      quote.append('回复 ', el('span', 'who', note.replyTo.student.displayName), `：${note.replyTo.excerpt}`)
    }
    li.append(quote)
  }
  li.append(el('p', 'text', note.text))
  return li
}

/** A wall's notes, or the sentence that stands in for them. */
export function wallBody(page: WallPage | 'closed' | 'unreachable', now: Date): HTMLElement {
  if (page === 'closed') return el('p', 'quiet', '留言墙还没有开放，开放以后这里会显示学生的留言。')
  if (page === 'unreachable') return el('p', 'quiet', '暂时读不到留言墙，过一会儿再来看看。')
  if (!page.notes.length) return el('p', 'quiet', `${page.wall.name}的留言墙上还没有留言。`)
  const list = el('ol', 'notes')
  list.setAttribute('aria-label', `${page.wall.name}留言墙的留言，新的在前`)
  for (const note of page.notes) list.append(noteItem(note, now))
  return list
}

export function mountWallPage(): void {
  const root = document.querySelector<HTMLElement>('[data-wall-page]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-body]')!
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-wall]')]
  let asked = 0

  async function show(id: WallId, push: boolean) {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.wall === id))
    if (push) {
      const url = new URL(location.href)
      if (id === 'school') url.searchParams.delete('wall')
      else url.searchParams.set('wall', id)
      history.replaceState(null, '', url)
    }
    const mine = ++asked
    body.setAttribute('aria-busy', 'true')
    body.replaceChildren(el('p', 'quiet', '正在读…'))
    const page = await readWall(sources(), id)
    // A wall chosen meanwhile wins.
    if (mine !== asked) return
    body.replaceChildren(wallBody(page, new Date()))
    body.removeAttribute('aria-busy')
  }

  for (const b of buttons) b.addEventListener('click', () => void show(wallOf(b.dataset.wall ?? null), true))
  void show(wallOf(new URL(location.href).searchParams.get('wall')), false)
}
