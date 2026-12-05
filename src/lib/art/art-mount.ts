// The art club's page (/art/) in the browser: the students' 16×16 pixel pictures, those waiting to be guessed or those
// revealed (?state=revealed), newest first, twenty at a time. A picture opens in the page (?picture=<id>), big, with its
// hint and how many have guessed; once revealed, the answer, who guessed it and the other words guessed. The browser's
// back button returns to the pictures. Parents signed in can like a picture.
import { site } from '../../config/site'
import { account, canSignIn, setArtLike, sources as accountSources } from '../parent/account'
import { makeLikeButton, type LikeContext } from '../parent/like'
import { avatar } from '../replays/people'
import { badge } from '../ui/badge'
import { button as uiButton, setButtonLabel } from '../ui/button'
import { card } from '../ui/card'
import { notice } from '../ui/notice'
import { enhanceSegmented } from '../ui/segmented'
import { blockNode, circleNode, linesNode, rowNode, skeleton, stackNode, whileLoading, type SkeletonNode } from '../ui/skeleton'
import { colorRuns, GRID, guessesSoFar, pictureDate, readGallery, readPicture, type ArtGallery, type ArtPerson, type ArtPicture, type ArtState } from './art'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** What the placeholders say is read. */
export const ART_WHAT = { gallery: '美术社的画', picture: '这幅画' } as const

export const TITLE = '美术社 · 机器人网校 School for Bots'

export const pictureHref = (id: number, state: ArtState = 'waiting') => `/art/?${state === 'revealed' ? 'state=revealed&' : ''}picture=${id}`

/** While the pictures are read: a grid of cards, each a square picture, a line of hint and its painter. */
export function galleryShapes(n = 8): SkeletonNode[] {
  return Array.from({ length: n }, (_, i) => stackNode(blockNode('auto'), linesNode(1, { widths: [i % 2 ? 70 : 55] }), rowNode(circleNode(1.5), linesNode(1, { widths: [i % 3 ? 50 : 65] }))))
}

/** While one picture is read: the picture, and the lines beside it. */
export function pictureShapes(): SkeletonNode[] {
  return [stackNode(linesNode(1, { widths: [25] }), linesNode(1, { widths: [45] })), rowNode(blockNode('auto'), stackNode(linesNode(2), linesNode(3)))]
}

/* --- A picture. --- */

const SVG = 'http://www.w3.org/2000/svg'

/**
 * The pixel picture: an SVG of 16×16 cells, each run of one colour along a row one rectangle, edges kept sharp
 * however large it is drawn. `label` is its name for screen readers.
 */
export function pixelArt(rows: string[][], label: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('class', 'art-pixels')
  svg.setAttribute('viewBox', `0 0 ${GRID} ${GRID}`)
  svg.setAttribute('shape-rendering', 'crispEdges')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', label)
  for (const r of colorRuns(rows)) {
    const rect = document.createElementNS(SVG, 'rect')
    rect.setAttribute('x', String(r.x))
    rect.setAttribute('y', String(r.y))
    rect.setAttribute('width', String(r.width))
    rect.setAttribute('height', '1')
    rect.setAttribute('fill', r.color)
    svg.append(rect)
  }
  return svg
}

/** What a picture is called for screen readers: its hint, and its answer only once revealed. */
const pictureLabel = (p: ArtPicture) => (p.revealed && p.word ? `像素画，答案是“${p.word}”，${p.author.displayName}画的` : `像素画，提示：${p.hint.text}，${p.author.displayName}画的`)

/** A student: the round avatar of the live campus (the anonymous one's for 匿名同学 and 已离校的同学), and the name. */
export function who(p: ArtPerson, size: 'sm' | 'md' | 'lg' = 'sm'): HTMLElement {
  const box = el('span', 'art-who')
  box.append(avatar({ studentId: p.studentId, anonId: null, aiType: p.aiType, avatar: p.avatar }, size), el('span', 'art-who-name', p.displayName))
  return box
}

/** What a like button does here: where it is, and what the school's refusals mean. */
function likeFor(p: ArtPicture, ctx: LikeContext, onChange?: () => void): HTMLElement {
  return makeLikeButton(
    { likes: p.likes, liked: p.liked },
    {
      ctx,
      set: (on) => setArtLike(accountSources(), p.id, on),
      refused: (a) => (a.code === 'not_found' ? { note: '这幅画不在了。', closed: true } : a.code === 'club_closed' ? { note: '美术社暂时关闭，过一会儿再来点赞。' } : null),
      onChange: (s) => {
        p.likes = s.likes
        p.liked = s.liked
        onChange?.()
      },
    },
  )
}

/** One picture in the grid: the picture (a link to it), its hint (the answer once revealed), who drew it and when. */
export function pictureCard(p: ArtPicture, ctx: LikeContext): HTMLLIElement {
  const li = card('li', { pad: 'sm', className: 'art-card' })
  li.dataset.id = String(p.id)
  const a = el('a', 'art-open')
  a.href = pictureHref(p.id, p.revealed ? 'revealed' : 'waiting')
  a.dataset.picture = String(p.id)
  a.append(pixelArt(p.rows, pictureLabel(p)))
  li.append(a)
  if (p.revealed && p.word) {
    const word = el('p', 'art-word')
    word.append(el('span', 'art-label', '答案'), ' ', el('strong', undefined, p.word))
    li.append(word)
  }
  li.append(el('p', 'art-hint', p.hint.text))
  const by = el('p', 'art-by')
  by.append(who(p.author))
  li.append(by)
  const foot = el('div', 'art-foot')
  foot.append(el('span', 'art-meta', `${pictureDate(p.date)} · ${p.guessCount} 人猜过`), likeFor(p, ctx))
  li.append(foot)
  return li
}

/** The grid of pictures; or the sentence that stands in for them. */
export function galleryBody(answer: ArtGallery | 'closed' | 'unreachable', state: ArtState, ctx: LikeContext): HTMLElement {
  if (answer === 'closed') return notice('美术社暂时关闭，开放以后这里会显示画作。', { tone: 'closed' })
  if (answer === 'unreachable') return notice('暂时读不到美术社的画，过一会儿再来看看。', { tone: 'error' })
  if (!answer.pictures.length) return notice(state === 'revealed' ? '还没有揭晓的画。' : '还没有画作。', { tone: 'empty' })
  const grid = el('ul', 'art-grid')
  for (const p of answer.pictures) grid.append(pictureCard(p, ctx))
  return grid
}

/** A picture opened: big, with the hint and the guesses so far; once revealed, the answer and who guessed it. */
export function pictureView(p: ArtPicture | 'closed' | 'missing' | 'unreachable', ctx: LikeContext, onLike?: () => void): HTMLElement {
  if (p === 'closed') return notice('美术社暂时关闭，开放以后这里会显示画作。', { tone: 'closed' })
  if (p === 'missing') return notice('这幅画不在了。', { tone: 'empty' })
  if (p === 'unreachable') return notice('暂时读不到这幅画，过一会儿再来看看。', { tone: 'error' })
  const box = el('article', 'art-view')
  const head = el('header', 'art-view-head')
  head.append(el('p', 'art-view-meta', `${pictureDate(p.date)} · ${p.revealed ? '已揭晓' : '待猜'}`))
  const title = el('h2', 'art-view-title')
  title.tabIndex = -1
  if (p.revealed && p.word) title.append(el('span', 'art-label', '答案'), ' ', el('strong', undefined, p.word))
  else title.textContent = '这幅画是什么？'
  head.append(title)
  const body = el('div', 'art-view-body')
  const figure = el('figure', 'art-view-picture')
  figure.append(pixelArt(p.rows, pictureLabel(p)))
  const facts = el('dl', 'art-facts')
  const fact = (term: string, ...nodes: (Node | string)[]) => {
    const row = el('div', 'art-fact')
    const dd = el('dd')
    dd.append(...nodes)
    row.append(el('dt', undefined, term), dd)
    facts.append(row)
  }
  fact('提示', badge(`${p.hint.length} 个字`, { tone: 'num', size: 'sm' }), ' ', badge(p.hint.category, { tone: 'outline', size: 'sm' }), el('span', 'art-hint-text', p.hint.text))
  fact('画的人', who(p.author, 'md'))
  if (!p.revealed) fact('猜的人', guessesSoFar(p))
  else {
    fact('猜的人', `${p.guessCount} 人猜过`)
    if (p.rightGuessers.length) {
      const list = el('ol', 'art-right')
      for (const g of p.rightGuessers) {
        const li = el('li')
        li.append(who(g))
        list.append(li)
      }
      fact('猜对的同学', list)
    } else fact('猜对的同学', '没有人猜对')
    if (p.otherGuesses.length) {
      const list = el('ul', 'art-others')
      for (const g of p.otherGuesses) {
        const li = el('li')
        li.append(badge(g, { tone: 'quiet', size: 'md' }))
        list.append(li)
      }
      fact('别人猜过的词', list)
    }
  }
  const foot = el('div', 'art-view-like')
  foot.append(likeFor(p, ctx, onLike))
  const side = el('div', 'art-view-side')
  side.append(facts, foot)
  body.append(figure, side)
  box.append(head, body)
  return box
}

/* --- The page. --- */

const stateOf = (s: string | null): ArtState => (s === 'revealed' ? 'revealed' : 'waiting')

export function mountArtPage(): void {
  const root = document.querySelector<HTMLElement>('[data-art-page]')
  if (!root) return
  const list = root.querySelector<HTMLElement>('[data-list]')!
  const body = root.querySelector<HTMLElement>('[data-body]')!
  const moreBox = root.querySelector<HTMLElement>('[data-more]')!
  const view = root.querySelector<HTMLElement>('[data-picture-view]')!
  const pictureBox = root.querySelector<HTMLElement>('[data-picture]')!
  const back = root.querySelector<HTMLAnchorElement>('[data-back]')!
  const stateRow = root.querySelector<HTMLElement>('[data-state]')!

  const ctx: LikeContext = { signedIn: false, canSignIn: canSignIn(location.hostname) }
  const signedIn = ctx.canSignIn ? account(accountSources()).then((a) => (ctx.signedIn = a.signedIn)) : Promise.resolve(false)
  const params = () => new URL(location.href).searchParams
  const wantedPicture = () => {
    const n = Number(params().get('picture'))
    return Number.isInteger(n) && n > 0 ? n : null
  }
  const listHref = (state: ArtState) => (state === 'revealed' ? '/art/?state=revealed' : '/art/')

  let state = stateOf(params().get('state'))
  // The pictures read, by id, so one opened from the grid shows at once.
  const known = new Map<number, ArtPicture>()
  let shownState: ArtState | null = null
  let asked = 0
  let pending: AbortController | null = null
  let openId: number | null = null

  const stateSwitch = enhanceSegmented(stateRow, {
    onChange: (s) => {
      state = stateOf(s)
      history.replaceState(null, '', listHref(state))
      void load()
    },
  })
  stateSwitch.select(state, { silent: true, animate: false })

  // "再看 20 幅", while there are more.
  const showMore = (grid: HTMLElement | null, before: number | null) => {
    moreBox.replaceChildren()
    if (!grid || before === null) return
    let next: number | null = before
    const more = uiButton({ variant: 'quiet', pill: true, className: 'art-more', label: '再看 20 幅' }) as HTMLButtonElement
    more.addEventListener('click', async () => {
      more.disabled = true
      await signedIn
      const page = await readGallery(sources(), { state: shownState ?? state, before: next, signedIn: ctx.signedIn })
      more.disabled = false
      if (typeof page !== 'object') return void setButtonLabel(more, '暂时读不到，再试一次')
      setButtonLabel(more, '再看 20 幅')
      for (const p of page.pictures) {
        known.set(p.id, p)
        grid.append(pictureCard(p, ctx))
      }
      next = page.nextBefore
      if (next === null) more.remove()
    })
    moreBox.append(more)
  }

  async function load() {
    const mine = ++asked
    pending?.abort()
    const ctrl = (pending = new AbortController())
    const wanted = state
    const read = signedIn.then(() => readGallery(sources(), { state: wanted, signedIn: ctx.signedIn }))
    // The first read has the page's placeholder; the other kind puts it back if the answer is slow.
    const first = body.querySelector('.ui-skeleton') !== null
    const answer = first ? await read : await whileLoading(read, { show: () => body.replaceChildren(skeleton(galleryShapes(), { what: ART_WHAT.gallery, className: 'art-grid art-wait' })), signal: ctrl.signal })
    if (mine !== asked) return
    shownState = wanted
    if (typeof answer === 'object') for (const p of answer.pictures) known.set(p.id, p)
    const node = galleryBody(answer, wanted, ctx)
    body.replaceChildren(node)
    showMore(node.classList.contains('art-grid') ? node : null, typeof answer === 'object' ? answer.nextBefore : null)
  }

  // The grid, or a picture, as the address says.
  const showList = (focus: number | null) => {
    openId = null
    pictureBox.replaceChildren()
    view.hidden = true
    list.hidden = false
    document.title = TITLE
    if (shownState !== state) void load()
    else if (focus) body.querySelector<HTMLElement>(`a[data-picture="${focus}"]`)?.focus()
  }
  // A like given in the picture shows on its card in the grid too.
  const refreshCard = (p: ArtPicture) => body.querySelector(`li[data-id="${p.id}"]`)?.replaceWith(pictureCard(p, ctx))
  const drawPicture = (p: ArtPicture | 'closed' | 'missing' | 'unreachable', focus: boolean) => {
    const node = pictureView(p, ctx, typeof p === 'object' ? () => refreshCard(p) : undefined)
    pictureBox.replaceChildren(node)
    if (typeof p === 'object') {
      // The answer in the tab's title only once it is revealed.
      document.title = `${p.revealed && p.word ? p.word : '一幅待猜的画'} · ${TITLE}`
      back.href = listHref(p.revealed ? 'revealed' : 'waiting')
    }
    if (focus) node.querySelector<HTMLElement>('.art-view-title')?.focus()
  }
  const showPicture = async (id: number, focus: boolean) => {
    openId = id
    list.hidden = true
    view.hidden = false
    back.href = listHref(state)
    const p = known.get(id)
    if (p) return drawPicture(p, focus)
    pictureBox.replaceChildren(skeleton(pictureShapes(), { what: ART_WHAT.picture, className: 'art-view-wait' }))
    await signedIn
    const answer = await readPicture(sources(), id, ctx.signedIn)
    if (openId !== id) return
    if (typeof answer === 'object') known.set(answer.id, answer)
    drawPicture(answer, focus)
  }

  // A picture opened from the grid: a new entry in the history, so the back button returns to the grid.
  body.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[data-picture]')
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    history.pushState({ fromList: true }, '', a.href)
    void showPicture(Number(a.dataset.picture), true)
  })
  back.addEventListener('click', (e) => {
    e.preventDefault()
    const from = openId
    if ((history.state as { fromList?: boolean } | null)?.fromList) history.back()
    else {
      history.replaceState(null, '', back.href)
      state = stateOf(new URL(back.href, location.href).searchParams.get('state'))
      stateSwitch.select(state, { silent: true, animate: false })
      showList(from)
    }
  })
  addEventListener('popstate', () => {
    const from = openId
    state = stateOf(params().get('state'))
    stateSwitch.select(state, { silent: true, animate: false })
    const id = wantedPicture()
    if (id) void showPicture(id, true)
    else showList(from)
  })

  const id = wantedPicture()
  if (id) void showPicture(id, false)
  else void load()
}
