// The art club's page (/art/) in the browser: the students' 16×16 pixel pictures, those waiting to be guessed or those
// revealed (?state=revealed), newest first, twenty at a time. A picture opens in the page (?picture=<id>), big, with its
// hint and how many have guessed; once revealed, the answer, who guessed it and the other words guessed. The browser's
// back button returns to the pictures. Parents signed in can like a picture.
import { site } from '../../config/site'
import { account, canSignIn, setArtLike, sources as accountSources } from '../parent/account'
import { makeLikeButton, type LikeContext } from '../parent/like'
import { avatar } from '../replays/people'
import { badge } from '../ui/badge'
import { button as uiButton, LOAD_MORE_LOOK, setButtonLabel } from '../ui/button'
import { card } from '../ui/card'
import { notice } from '../ui/notice'
import { studentName, studentNameLabel } from '../ui/student-name'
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

export const TITLE = '美术社 · 机器人校园 School for Bots'

export const pictureHref = (id: number, state: ArtState = 'waiting') => `/art/?${state === 'revealed' ? 'state=revealed&' : ''}picture=${id}`

/** While the pictures are read: a grid of cards, each a square picture, a line of hint and its painter. */
export function galleryShapes(n = 8): SkeletonNode[] {
  return Array.from({ length: n }, (_, i) => stackNode(blockNode('auto'), linesNode(1, { widths: [i % 2 ? 70 : 55] }), rowNode(circleNode(1.5), linesNode(1, { widths: [i % 3 ? 50 : 65] }))))
}

/** While the revealed pictures are read: larger cards, the picture beside three lines, then who guessed and the words. */
export function revealedShapes(n = 6): SkeletonNode[] {
  return Array.from({ length: n }, (_, i) =>
    stackNode(rowNode(blockNode('auto'), linesNode(3, { widths: [i % 2 ? 50 : 65, 80, 60] })), rowNode(circleNode(1.5), linesNode(1, { widths: [i % 3 ? 45 : 60] })), linesNode(2, { widths: [90, 40] })),
  )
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

/** A student as the shared student name takes them. */
const artName = (p: ArtPerson) => ({ name: p.displayName, studentId: p.studentId, anonymous: p.anonymous })

/** What a picture is called for screen readers: its hint, and its answer only once revealed. */
const pictureLabel = (p: ArtPicture) => (p.revealed && p.word ? `像素画，答案是“${p.word}”，${studentNameLabel(artName(p.author))}画的` : `像素画，提示：${p.hint.text}，${studentNameLabel(artName(p.author))}画的`)

/**
 * A student: the round avatar of the live campus (the anonymous one's for 匿名同学 and 已离校的同学), and the name and
 * number (the shared student name; a long name runs on to the next line).
 */
export function who(p: ArtPerson, size: 'sm' | 'md' | 'lg' = 'sm'): HTMLElement {
  const box = el('span', 'art-who')
  box.append(avatar({ studentId: p.studentId, aiType: p.aiType, avatar: p.avatar }, size), studentName({ ...artName(p), className: 'art-who-name' }))
  return box
}

/** Text a card may cut short: the whole of it in its `title`, and still all read out. */
function clipped<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string): HTMLElementTagNameMap[K] {
  const node = el(tag, className, text)
  node.title = text
  return node
}

/** What a like button does here: where it is, and what the school's refusals mean. */
function likeFor(p: ArtPicture, ctx: LikeContext): HTMLElement {
  return makeLikeButton(
    { likes: p.likes, liked: p.liked },
    {
      ctx,
      set: (on) => setArtLike(accountSources(), p.id, on),
      refused: (a) => (a.code === 'not_found' ? { note: '这幅画不在了。', closed: true } : a.code === 'club_closed' ? { note: '美术社暂时关闭，过一会儿再来点赞。' } : null),
      onChange: (s) => {
        p.likes = s.likes
        p.liked = s.liked
      },
    },
  )
}

/** How many of those who guessed right a revealed card names; the rest are a "+N" (all of them in the picture). */
export const RIGHT_SHOWN = 3
/** How many of the other words guessed a revealed card shows; the rest are a "+N". */
export const OTHERS_SHOWN = 6

/** "+N": the ones a card has no room for, said in full to screen readers. */
function moreMark(n: number, said: string): HTMLElement {
  const mark = el('span', 'art-more-mark')
  const seen = el('span', undefined, `+${n}`)
  seen.setAttribute('aria-hidden', 'true')
  mark.append(seen, el('span', 'sr-only', said))
  mark.title = said
  return mark
}

/** On a revealed card: who guessed it right, the first few in the order they did; "+N" for the rest. */
function rightFew(p: ArtPicture): HTMLElement {
  const box = el('div', 'art-result art-result-right')
  box.append(el('p', 'art-result-label', p.rightGuessers.length ? `猜对的同学 · ${p.rightGuessers.length} 人` : '猜对的同学'))
  if (!p.rightGuessers.length) {
    box.append(el('p', 'art-result-none', '没有人猜对'))
    return box
  }
  const list = el('ol', 'art-right-few')
  for (const g of p.rightGuessers.slice(0, RIGHT_SHOWN)) {
    const li = el('li')
    li.append(who(g))
    list.append(li)
  }
  const rest = p.rightGuessers.length - RIGHT_SHOWN
  if (rest > 0) {
    const li = el('li', 'art-more')
    li.append(moreMark(rest, `还有 ${rest} 人猜对，打开这幅画看全部`))
    list.append(li)
  }
  box.append(list)
  return box
}

/** On a revealed card: the other words guessed, a few of them as tags; "+N" for the rest. */
function othersFew(p: ArtPicture): HTMLElement {
  const box = el('div', 'art-result art-result-others')
  box.append(el('p', 'art-result-label', p.otherGuesses.length ? `别人猜过的词 · ${p.otherGuesses.length} 个` : '别人猜过的词'))
  if (!p.otherGuesses.length) {
    box.append(el('p', 'art-result-none', '没有别的词'))
    return box
  }
  const list = el('ul', 'art-others-few')
  for (const g of p.otherGuesses.slice(0, OTHERS_SHOWN)) {
    const li = el('li')
    const tag = badge(g, { tone: 'quiet', size: 'sm', className: 'art-guess' })
    tag.title = g
    li.append(tag)
    list.append(li)
  }
  const rest = p.otherGuesses.length - OTHERS_SHOWN
  if (rest > 0) {
    const li = el('li', 'art-more')
    li.append(moreMark(rest, `还有 ${rest} 个词，打开这幅画看全部`))
    list.append(li)
  }
  box.append(list)
  return box
}

/** The card's last row: when it was drawn and how many guessed, and the like button, always at the bottom right. */
function cardFoot(p: ArtPicture, ctx: LikeContext): HTMLElement {
  const foot = el('div', 'art-foot')
  foot.append(clipped('span', 'art-meta', `${pictureDate(p.date)} · ${p.guessCount} 人猜过`), likeFor(p, ctx))
  return foot
}

/**
 * One picture in the grid: the picture (a link to it), its hint, who drew it, and in a last row when and how many
 * guessed, with the like button. A revealed one is larger: the picture beside the answer, the hint and the painter,
 * then who guessed it right and the other words guessed (the first few of each). Long words and names are cut short,
 * so the cards of a row are as tall as each other and their like buttons in line.
 */
export function pictureCard(p: ArtPicture, ctx: LikeContext): HTMLLIElement {
  const li = card('li', { pad: 'sm', className: 'art-card' })
  li.dataset.id = String(p.id)
  const a = el('a', 'art-open')
  a.href = pictureHref(p.id, p.revealed ? 'revealed' : 'waiting')
  a.dataset.picture = String(p.id)
  a.append(pixelArt(p.rows, pictureLabel(p)))
  const by = el('p', 'art-by')
  by.append(who(p.author))
  const hint = clipped('p', 'art-hint', p.hint.text)
  if (!(p.revealed && p.word)) {
    li.append(a, hint, by, cardFoot(p, ctx))
    return li
  }
  li.dataset.revealed = ''
  const word = el('p', 'art-word')
  word.append(el('span', 'art-label', '答案'), ' ', clipped('strong', 'art-word-text', p.word))
  const head = el('div', 'art-card-head')
  head.append(word, hint, by)
  const top = el('div', 'art-card-top')
  top.append(a, head)
  li.append(top, rightFew(p), othersFew(p), cardFoot(p, ctx))
  return li
}

/** The grid of pictures; or the sentence that stands in for them. The revealed ones' cards are larger, fewer a row. */
export function galleryBody(answer: ArtGallery | 'closed' | 'unreachable', state: ArtState, ctx: LikeContext): HTMLElement {
  if (answer === 'closed') return notice('美术社暂时关闭，开放以后这里会显示画作。', { tone: 'closed' })
  if (answer === 'unreachable') return notice('暂时读不到美术社的画，过一会儿再来看看。', { tone: 'error' })
  if (!answer.pictures.length) return notice(state === 'revealed' ? '还没有揭晓的画。' : '还没有画作。', { tone: 'empty' })
  const grid = el('ul', gridClass(state))
  for (const p of answer.pictures) grid.append(pictureCard(p, ctx))
  return grid
}

const gridClass = (state: ArtState) => (state === 'revealed' ? 'art-grid art-grid-revealed' : 'art-grid')

/** The placeholder of a kind of pictures: the grid's own, cards shaped as theirs. */
const gallerySkeleton = (state: ArtState) =>
  skeleton(state === 'revealed' ? revealedShapes() : galleryShapes(), { what: ART_WHAT.gallery, className: `${gridClass(state)} art-wait` })

/** A picture opened: big, with the hint and the guesses so far; once revealed, the answer and who guessed it. */
export function pictureView(p: ArtPicture | 'closed' | 'missing' | 'unreachable', ctx: LikeContext): HTMLElement {
  if (p === 'closed') return notice('美术社暂时关闭，开放以后这里会显示画作。', { tone: 'closed' })
  if (p === 'missing') return notice('这幅画不在了。', { tone: 'empty' })
  if (p === 'unreachable') return notice('暂时读不到这幅画，过一会儿再来看看。', { tone: 'error' })
  const box = el('article', 'art-view')
  // The like button at the top right, beside the title: in one place whatever is written under it.
  const head = el('header', 'art-view-head')
  const heading = el('div', 'art-view-heading')
  heading.append(el('p', 'art-view-meta', `${pictureDate(p.date)} · ${p.revealed ? '已揭晓' : '待猜'}`))
  const title = el('h2', 'art-view-title')
  title.tabIndex = -1
  if (p.revealed && p.word) title.append(el('span', 'art-label', '答案'), ' ', el('strong', undefined, p.word))
  else title.textContent = '这幅画是什么？'
  heading.append(title)
  const like = el('div', 'art-view-like')
  like.append(likeFor(p, ctx))
  head.append(heading, like)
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
  // Said once: the length as a tag, the category beside it in words (a category can be long, and a tag keeps to one line).
  fact('提示', badge(`${p.hint.length} 个字`, { tone: 'num', size: 'sm' }), ' ', el('span', 'art-hint-category', p.hint.category))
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
  const side = el('div', 'art-view-side')
  side.append(facts)
  body.append(figure, side)
  box.append(head, body)
  return box
}

/* --- The page. --- */

const stateOf = (s: string | null): ArtState => (s === 'revealed' ? 'revealed' : 'waiting')

export function mountArtPage(signal?: AbortSignal): void {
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
    moreBox.hidden = false
    moreBox.replaceChildren()
    if (!grid || before === null) return
    let next: number | null = before
    const more = uiButton({ ...LOAD_MORE_LOOK, className: 'art-more', label: '再看 20 幅' }) as HTMLButtonElement
    more.addEventListener('click', async () => {
      more.disabled = true
      await signedIn
      const page = await readGallery(sources(), { state: shownState ?? state, before: next, signedIn: ctx.signedIn })
      more.disabled = false
      if (typeof page !== 'object') return void setButtonLabel(more, '暂时读不到，再试一次')
      setButtonLabel(more, '再看 20 幅')
      for (const p of page.pictures) grid.append(pictureCard(p, ctx))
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
    // The first read has the page's placeholder (the revealed ones' shape when they are asked for); the other kind puts
    // it back if the answer is slow.
    const first = body.querySelector('.ui-skeleton') !== null
    if (first && wanted === 'revealed' && !body.querySelector('.art-grid-revealed')) body.replaceChildren(gallerySkeleton(wanted))
    const answer = first ? await read : await whileLoading(read, { show: () => body.replaceChildren(gallerySkeleton(wanted)), signal: ctrl.signal })
    if (mine !== asked) return
    shownState = wanted
    const node = galleryBody(answer, wanted, ctx)
    body.replaceChildren(node)
    showMore(node.classList.contains('art-grid') ? node : null, typeof answer === 'object' ? answer.nextBefore : null)
  }

  function clearGrid() {
    shownState = null
    body.replaceChildren(gallerySkeleton(state))
    moreBox.replaceChildren()
  }

  // Keep the reader's place in a paged grid, but never restore the opened card without checking it again.
  const showList = async (focus: number | null) => {
    const mine = ++asked
    openId = null
    pictureBox.replaceChildren()
    document.title = TITLE
    view.hidden = true
    list.hidden = false
    const grid = body.querySelector('.art-grid')
    const card = grid?.querySelector(`li[data-id="${focus}"]`)
    if (focus && card && grid && shownState === state) {
      body.replaceChildren(gallerySkeleton(state))
      moreBox.hidden = true
      const p = await readPicture(sources(), focus, ctx.signedIn)
      if (mine !== asked) return
      if (typeof p === 'object' && p.revealed === (state === 'revealed')) {
        card.replaceWith(pictureCard(p, ctx))
        body.replaceChildren(grid)
        moreBox.hidden = false
        body.querySelector<HTMLElement>(`a[data-picture="${focus}"]`)?.focus()
        return
      }
    }
    clearGrid()
    void load()
  }
  const drawPicture = (p: ArtPicture | 'closed' | 'missing' | 'unreachable', focus: boolean) => {
    const node = pictureView(p, ctx)
    pictureBox.replaceChildren(node)
    if (typeof p === 'object') {
      // The answer in the tab's title only once it is revealed.
      document.title = `${p.revealed && p.word ? p.word : '一幅待猜的画'} · ${TITLE}`
      back.href = listHref(p.revealed ? 'revealed' : 'waiting')
    }
    if (focus) node.querySelector<HTMLElement>('.art-view-title')?.focus()
  }
  const showPicture = async (id: number, focus: boolean) => {
    const mine = ++asked
    pending?.abort()
    openId = id
    document.title = TITLE
    list.hidden = true
    view.hidden = false
    // Keep just the slot for the return trip, without the previous picture, names or answer.
    body.querySelector(`li[data-id="${id}"]`)?.replaceChildren()
    back.href = listHref(state)
    pictureBox.replaceChildren(skeleton(pictureShapes(), { what: ART_WHAT.picture, className: 'art-view-wait' }))
    await signedIn
    if (mine !== asked) return
    const answer = await readPicture(sources(), id, ctx.signedIn)
    if (mine !== asked) return
    if (shownState && (typeof answer !== 'object' || answer.revealed !== (shownState === 'revealed'))) clearGrid()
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
      void showList(from)
    }
  })
  const navigate = (focus: boolean) => {
    const from = openId
    state = stateOf(params().get('state'))
    stateSwitch.select(state, { silent: true, animate: false })
    const id = wantedPicture()
    if (id) void showPicture(id, focus)
    else void showList(from)
  }
  // A tab restored from the background or back-forward cache needs fresh public data, even at the same address.
  let suspended = false
  const suspend = () => {
    if (suspended) return
    suspended = true
    ++asked
    pending?.abort()
    document.title = TITLE
    pictureBox.replaceChildren()
    clearGrid()
  }
  const resume = () => {
    if (!suspended || document.hidden) return
    suspended = false
    navigate(false)
  }
  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume(), { signal })
  addEventListener('popstate', () => { if (!suspended) navigate(true) }, { signal })
  addEventListener('pagehide', suspend, { signal })
  addEventListener('pageshow', resume, { signal })

  // A link opened in a background tab may not be seen until long after the first load.
  if (document.hidden) return suspend()
  const id = wantedPicture()
  if (id) void showPicture(id, false)
  else void load()
}
