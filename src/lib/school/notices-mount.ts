// Fills every [data-notice-list] on the page with the school's notices. A list
// is either brief (the homepage: a line per notice, linking to it on the notices
// page) or full (the notices page: each notice with its text, at #notice-<id>).
import { site } from '../../config/site'
import { makeCard } from '../ui/card'
import { notice, type NoticeTone } from '../ui/notice'
import { badge } from '../ui/badge'
import { safeSessionStorage } from '../status/mount'
import { renderBody } from './notice-body'
import { noticeTag, pickForHome, readCachedNotices, resolveNotices, writeCachedNotices, type Notice, type NoticesView } from './notices'
import { schoolDateTime, schoolSpan } from './time'

const CACHE_MS = 60_000
export const noticesPage = '/docs/notices/'
export const noticeAnchor = (id: number) => `notice-${id}`

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function stamp(n: Notice, now: Date): HTMLTimeElement {
  const t = el('time', 'when', schoolDateTime(new Date(n.publishedAt), now))
  t.dateTime = n.publishedAt
  return t
}

// The tag after a title (维护, 更新, 修复 or 优化), read from the title itself.
function appendTag(to: HTMLElement, n: Notice): void {
  const tag = noticeTag(n.title)
  if (!tag) return
  const span = badge(tag, { tone: 'outline', size: 'sm', className: 'tag' })
  // Each word has its own colour (NoticeList.astro).
  span.dataset.tag = tag
  to.append(span)
}

function brief(list: Notice[], now: Date): HTMLElement {
  const ul = el('ul', 'rows')
  for (const n of list) {
    const a = el('a')
    a.href = `${noticesPage}#${noticeAnchor(n.id)}`
    const title = el('span', 'title', n.title)
    a.append(stamp(n, now), title)
    appendTag(title, n)
    const li = el('li')
    li.append(a)
    ul.append(li)
  }
  return ul
}

function full(list: Notice[], now: Date): HTMLElement {
  const wrap = el('div', 'full')
  for (const n of list) {
    const article = makeCard(el('article', 'notice'), { pad: 'lg' })
    article.id = noticeAnchor(n.id)
    const h = el('h2', 'notice-title', n.title)
    appendTag(h, n)
    // On the notices page the title takes its tag's colour too.
    const tag = noticeTag(n.title)
    if (tag) h.dataset.tag = tag
    const meta = el('p', 'meta')
    meta.append('发布于 ', stamp(n, now))
    if (n.updatedAt) meta.append(`，${schoolDateTime(new Date(n.updatedAt), now)} 更新`)
    article.append(h, meta)
    if (n.window) {
      const when = el('p', 'window')
      when.append(el('strong', undefined, '维护时间：'), schoolSpan(new Date(n.window.startsAt), n.window.endsAt ? new Date(n.window.endsAt) : null, now))
      article.append(when)
    }
    const body = el('div', 'body')
    body.append(renderBody(document, n.body))
    article.append(body)
    wrap.append(article)
  }
  return wrap
}

function stateLine(text: string, tone: NoticeTone, link?: { href: string; label: string }): HTMLElement {
  return notice(text, { tone, link, className: 'state' })
}

export function renderNotices(root: HTMLElement, view: NoticesView, now: Date): void {
  const mode = root.dataset.mode === 'full' ? 'full' : 'brief'
  const limit = Number(root.dataset.limit) || Infinity
  root.replaceChildren()
  root.dataset.state = view.kind
  if (view.kind === 'unreachable') {
    root.append(stateLine('暂时连不上学校，公告读不到。', 'error', { href: '/docs/help/cannot-connect/', label: '怎么办' }))
    return
  }
  if (view.kind === 'sentinel') {
    root.append(stateLine(`暂时连不上学校。下面是 ${schoolDateTime(new Date(view.fetchedAt), now)} 留下的最近几条公告。`, 'info'))
  }
  const list = mode === 'brief' ? pickForHome(view.notices, limit) : view.notices.slice(0, limit)
  if (list.length === 0) {
    root.append(stateLine('还没有公告。', 'empty'))
    return
  }
  root.append(mode === 'full' ? full(list, now) : brief(list, now))
}

export async function mountAllNoticeLists(): Promise<void> {
  const roots = [...document.querySelectorAll<HTMLElement>('[data-notice-list]')]
  if (roots.length === 0) return
  const url = `${site.api}/v1/notices?limit=50`
  const storage = safeSessionStorage()
  let view: NoticesView
  try {
    view =
      readCachedNotices(storage, { now: Date.now(), maxAgeMs: CACHE_MS, url }) ??
      (await resolveNotices({
        schoolReadable: site.calendarCors,
        noticesUrl: url,
        statusFileUrl: site.statusFile,
        timeoutMs: site.statusTimeoutMs,
        fetch: (input, init) => fetch(input, init),
      }))
    writeCachedNotices(storage, view, { now: Date.now(), url })
  } catch {
    view = { kind: 'unreachable' }
  }
  const now = new Date()
  for (const root of roots) renderNotices(root, view, now)
  // A link to one notice lands on it once the list is drawn, and marks it: the notices arrive after
  // the page has loaded, so the browser's own :target does not pick them up.
  const target = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null
  if (target?.classList.contains('notice')) {
    target.classList.add('targeted')
    target.scrollIntoView()
  }
}
