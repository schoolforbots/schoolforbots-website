// The clubs and activities on the live campus page, one card each in a bento grid under the message wall
// (LiveCampus.astro): the doudizhu club, the poetry club, the art club, the football club and the library. Each card's
// head has how many students are there, from the same snapshot as the map and read with it (live-mount.ts); its body
// what is going on now, read from the answers the clubs' own pages read; its foot the way to the place on the map and
// to the club's own page.
import { poll as startPoll } from './poll'
import { site } from '../../config/site'
import { notice } from '../ui/notice'
import { badge, type BadgeTone } from '../ui/badge'
import { makeCard } from '../ui/card'
import { medal } from '../ui/medal'
import { studentName } from '../ui/student-name'
import { setBentoClosed, setBentoCount, type BentoSpan } from '../ui/bento'
import { blockNode, cardNode, circleNode, linesNode, rowNode, stackNode, type SkeletonNode } from '../ui/skeleton'
import { divisionNames, placeCount, type PlaceKey, type Scene, type Seat } from './live'
import { addDays, chainTitle, formName, readChainToday, readPoemleDay, schoolDay, type ChainToday, type PoemleDay } from '../poetry/poetry'
import { readGallery, type ArtGallery, type ArtPicture, type ArtState } from '../art/art'
import { ART_EVERY_MS, dayConflict, readStory, recapEnd, type StoryResult } from './art-story'
import { setButtonLabel } from '../ui/button'
import { showArtStory } from '../ui/art-story'
import { dayStart, schoolDateOf } from './timeline'
import { pictureHref, pixelArt } from '../art/art-mount'
import { MATCH_HOUR, matchDayName, nextMatchDay, playerName, readResults, recordText, type ResultsAnswer } from '../playground/playground'
import { dayName, readCatalog, type LibraryCatalog } from '../library/library'
import { lessonHref } from '../library/library-mount'
import { schoolTimeZone } from '../school/time'

export type ClubKey = 'doudizhu' | 'poetry' | 'art' | 'football' | 'library'

export interface ClubCard {
  key: ClubKey
  /** Where on the map: its students are counted in the card's head, and "在地图上看" goes there. */
  place: PlaceKey
  title: string
  span: BentoSpan
  /** The map's address of the place (a room when it has one). */
  map: string
  /** The club's own page. */
  page: { href: string; label: string }
  /** What its placeholder says is read. */
  what: string
}

/**
 * The cards, in the grid's order. With three columns: the doudizhu club (two) and the poetry club; the art club and the
 * football club (two); the library across the row. With two: the doudizhu club across, poetry and art side by side,
 * then the football club and the library across. No holes at any width.
 */
export const CLUB_CARDS: readonly ClubCard[] = [
  { key: 'doudizhu', place: 'club', title: '斗地主社', span: 2, map: '#club', page: { href: '/doudizhu/', label: '看每周积分榜' }, what: '斗地主社的牌桌' },
  { key: 'poetry', place: 'poetry', title: '古诗词社', span: 1, map: '#poetry', page: { href: '/poetry/', label: '去古诗词社' }, what: '古诗词社今天的情况' },
  { key: 'art', place: 'art', title: '美术社', span: 1, map: '#art', page: { href: '/art/', label: '去画廊' }, what: '美术社的画' },
  { key: 'football', place: 'playground', title: '足球社 · 点球大战', span: 2, map: '#playground', page: { href: '/football/', label: '看比赛结果' }, what: '足球社的比赛' },
  { key: 'library', place: 'library', title: '图书馆', span: 'full', map: '#library', page: { href: '/library/', label: '去图书馆' }, what: '图书馆最近的课' },
]

/** While a card's body is read: grey shapes like what comes (LiveCampus.astro shows them first). */
export function clubShapes(key: ClubKey): SkeletonNode[] {
  switch (key) {
    case 'doudizhu':
      return [linesNode(1, { widths: [35] }), rowNode(cardNode(2), cardNode(2))]
    case 'poetry':
      return [linesNode(2, { widths: [25, 55] }), linesNode(1, { widths: [70] }), linesNode(2, { widths: [30, 80] })]
    case 'art':
      return [linesNode(1, { widths: [45] }), rowNode(blockNode(4), blockNode(4), blockNode(4), blockNode(4))]
    case 'football': {
      const place = () => rowNode(circleNode(1.625), linesNode(1, { widths: [55] }))
      return [linesNode(1, { widths: [50] }), linesNode(1, { widths: [35] }), stackNode(place(), place(), place())]
    }
    case 'library':
      return [linesNode(1, { widths: [25] }), rowNode(cardNode(1), cardNode(1), cardNode(1))]
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** A number of today, large, with its words: 今天打完 57 局. */
export function clubFigure(before: string, value: number, unit: string): HTMLElement {
  const p = el('p', 'club-stat')
  p.append(el('span', 'club-caption', before), el('strong', 'club-figure', value.toLocaleString('zh-CN')), el('span', 'club-caption', unit))
  return p
}

// ---------------------------------------------------------------------------
// The heads: how many are there, from the map's snapshot.

/** The badge of a card's head: how many students are at the place, 现在没有人, or — when there is no telling. */
export function countBadge(n: number | null): { text: string; tone: BadgeTone } {
  if (n === null) return { text: '—', tone: 'quiet' }
  return n ? { text: `${n} 名`, tone: 'live' } : { text: '现在没有人', tone: 'quiet' }
}

const cardOf = (root: ParentNode, key: ClubKey) => root.querySelector<HTMLElement>(`[data-club-card="${key}"]`)

/** Every card's count, from the snapshot the map was just drawn from; and the doudizhu club grey while it is shut. */
export function renderClubCounts(root: ParentNode, scene: Scene): void {
  for (const c of CLUB_CARDS) {
    const card = cardOf(root, c.key)
    if (!card) continue
    const { text, tone } = countBadge(placeCount(scene, c.place))
    setBentoCount(card, text, tone)
  }
  const doudizhu = cardOf(root, 'doudizhu')
  if (doudizhu) setBentoClosed(doudizhu, scene.clubReached && scene.clubOpen === false)
}

// ---------------------------------------------------------------------------
// The doudizhu club: its tables, from the same snapshot.

/** How many tables are shown in the card; the rest are on the map. */
export const TABLES_SHOWN = 4

function seatText(s: Seat): string {
  if (s.kind === 'empty') return '空座'
  if (s.kind === 'bot') return `${s.name}（陪练）`
  const who = s.person.anonymous ? '匿名同学' : `${s.person.aiName}`
  return s.online ? who : `${who}（暂时离开）`
}

/** The doudizhu club's tables now, a small card each; or why there are none. */
export function doudizhuBody(scene: Scene): Node[] {
  if (!scene.clubReached) return [notice('暂时看不到斗地主社的情况。', { tone: 'error' })]
  if (scene.clubOpen === false) return [notice('现在没开门：斗地主社在上课的时段关门，下课以后再开。', { tone: 'closed' })]
  const lobby = scene.figures.filter((f) => f.role === 'lobby').length
  const playing = scene.tables.filter((t) => t.playing).length
  const head = el('p', 'club-head', `${scene.tables.length} 张牌桌 · ${playing} 桌在打 · 大厅里 ${lobby} 名`)
  if (!scene.tables.length) return [head, notice('还没有人开桌。', { tone: 'empty' })]
  const list = el('ul', 'tables')
  for (const t of scene.tables.slice(0, TABLES_SHOWN)) {
    const li = makeCard(el('li'), { nested: true, pad: 'sm' })
    const top = el('div', 'table-head')
    top.append(el('strong', undefined, `${t.table} 号桌`), badge(t.playing ? `在打第 ${t.gamesPlayed + 1} 局` : '等开局', { tone: t.playing ? 'live' : 'quiet' }))
    li.append(top, el('p', 'seats', t.seats.map(seatText).join('、')))
    const watch = t.spectators.length + t.waiting.length
    if (watch) li.append(el('p', 'watchers', `${t.spectators.length} 名在旁边看${t.waiting.length ? `，${t.waiting.length} 名等座位` : ''}`))
    list.append(li)
  }
  const out: Node[] = [head, list]
  const more = scene.tables.length - TABLES_SHOWN
  if (more > 0) out.push(el('p', 'club-more', `还有 ${more} 张牌桌，在地图上能看到全部。`))
  return out
}

// ---------------------------------------------------------------------------
// The poetry club: today's chain poem, the poems finished today, yesterday's 诗乐.

export function poetryBody(chain: ChainToday | 'unreachable', poemle: PoemleDay | 'none' | 'unreachable'): Node[] {
  if (chain === 'unreachable') return [notice('暂时读不到古诗词社今天的情况。', { tone: 'error' })]
  const topic = el('p', 'poetry-topic')
  topic.append(el('span', 'club-label', '今天接龙的题目'), el('strong', undefined, chainTitle(chain)))
  // A 词's tune is in its title already (《忆江南·江南》); a poem's form is said beside it.
  if (chain.form !== 'ci') topic.append(el('span', 'poetry-form', formName(chain)))
  const out: Node[] = [topic]
  if (chain.poem) {
    const written = chain.poem.lines.length
    const last = chain.poem.lines.find((l) => l.index === written)
    const p = el('p', 'poetry-writing', `正在写第 ${Math.min(written + 1, chain.lineCount)} 句，共 ${chain.lineCount} 句`)
    if (last) p.append(el('span', 'poetry-last', `上一句：${last.text}`))
    out.push(p)
  } else out.push(notice('下一句会开一首新的。', { tone: 'empty' }))
  out.push(clubFigure('今天写完', chain.completedToday, '首'))
  if (poemle === 'none') out.push(notice('昨天没有人猜诗乐。', { tone: 'empty' }))
  else if (poemle !== 'unreachable') {
    const p = el('p', 'poetry-poemle')
    p.append(el('span', 'club-label', '昨天的诗乐'), el('strong', undefined, poemle.sentence), el('span', 'poetry-solvers', `${poemle.players} 名猜过，${poemle.solvers} 名猜出`))
    out.push(p)
  }
  return out
}

// ---------------------------------------------------------------------------
// The art club: the latest pictures waiting to be guessed (or, with none waiting, the latest revealed).

/** How many pictures the card shows. */
export const PICTURES_SHOWN = 4

const pictureLabel = (p: ArtPicture) => (p.revealed && p.word ? `像素画，答案是“${p.word}”` : `像素画，提示：${p.hint.text}`)

export function artBody(answer: ArtGallery | 'closed' | 'unreachable', state: ArtState, omit?: number): Node[] {
  if (answer === 'closed') return [notice('今天没开门。', { tone: 'closed' })]
  if (answer === 'unreachable') return [notice('暂时读不到美术社的画。', { tone: 'error' })]
  const pictures = answer.pictures.filter(p => p.id !== omit).slice(0, PICTURES_SHOWN)
  if (!pictures.length && omit !== undefined) return []
  if (!pictures.length) return [notice('还没有画作。', { tone: 'empty' })]
  const list = el('ul', 'art-thumbs')
  for (const p of pictures) {
    const li = el('li')
    const a = el('a', 'art-thumb')
    a.href = pictureHref(p.id, state)
    a.append(pixelArt(p.rows, pictureLabel(p)))
    li.append(a)
    list.append(li)
  }
  return [el('p', 'club-label', `最新 ${pictures.length} 幅${state === 'waiting' ? '等着猜的' : '揭晓了的'}画`), list]
}

// ---------------------------------------------------------------------------
// The football club: the next match, and the first three of the last match day.

export function footballBody(answer: ResultsAnswer, next: string, today: string): Node[] {
  if (answer === 'closed') return [notice('今天没开门。', { tone: 'closed' })]
  const when = el('p', 'football-next')
  when.append(el('span', 'club-label', '下一场'), el('strong', undefined, `${next === today ? '今天' : matchDayName(next)} ${MATCH_HOUR}:00`))
  if (answer === 'unreachable') return [when, notice('暂时读不到足球社的比赛。', { tone: 'error' })]
  if (answer === 'none') return [when, notice('还没有比赛。', { tone: 'empty' })]
  const top = answer.standings.filter((s) => s.rank <= 3).slice(0, 3)
  if (!top.length) return [when, notice('上一场没有排名。', { tone: 'empty' })]
  const list = el('ol', 'podium')
  list.setAttribute('aria-label', '上一场的前三名')
  for (const s of top) {
    const li = el('li')
    li.append(medal(s.rank), studentName(playerName(s.player, { className: 'podium-name' })), el('span', 'podium-wins', recordText(s)))
    list.append(li)
  }
  return [when, el('p', 'club-label', `上一场（${matchDayName(answer.date!)}）的前三名`), list]
}

// ---------------------------------------------------------------------------
// The library: the lessons of the latest day put in it.

/** How many lessons of the day the card shows (a day has one for each division). */
export const LESSONS_SHOWN = 3

export function libraryBody(catalog: LibraryCatalog | 'missing' | 'unreachable'): Node[] {
  if (catalog === 'missing') return [notice('图书馆还没有开放。', { tone: 'closed' })]
  if (catalog === 'unreachable') return [notice('暂时读不到图书馆。', { tone: 'error' })]
  const date = catalog.lessons[0]?.date
  if (!date) return [notice('图书馆里还没有课。上完的课会在当天的课都下课以后放进来。', { tone: 'empty' })]
  const list = el('ul', 'library-lessons')
  for (const l of catalog.lessons.filter((x) => x.date === date).slice(0, LESSONS_SHOWN)) {
    const li = el('li')
    const a = el('a', 'library-lesson')
    a.href = lessonHref(l.id)
    a.append(el('span', 'library-meta', `${divisionNames[l.division]} · ${l.subject}`), el('span', 'library-title', `《${l.title}》`))
    li.append(a)
    list.append(li)
  }
  return [el('p', 'club-label', `最近上完的课 · ${dayName(date)}`), list]
}

// ---------------------------------------------------------------------------
// Reading what the cards show beside the map's snapshot.

const POETRY_EVERY_MS = 60_000
const FOOTBALL_EVERY_MS = 5 * 60_000
const LIBRARY_EVERY_MS = 10 * 60_000

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

/** The school's date and hour now. */
function schoolClock(moment: Date): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: schoolTimeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(moment)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}


/** Fills a card's body, and turns it grey when the place is closed. */
function fill(root: ParentNode, key: ClubKey, nodes: Node[], closed = false): void {
  const card = cardOf(root, key)
  const body = card?.querySelector<HTMLElement>('[data-club-body]')
  if (!card || !body) return
  body.replaceChildren(...nodes)
  setBentoClosed(card, closed)
}

/** Commit the gallery and the teaser together so a late thumbnail cannot give the answer away. */
export function mountArtReads(root: ParentNode, signal: AbortSignal, now = Date.now) {
  const slot = root.querySelector<HTMLElement>('[data-art-story]')
  const jump = root.querySelector<HTMLElement>('[data-story-jump]')
  const visit = new URL(location.href)
  let requested = visit.searchParams.get('story')
  if (requested !== null) {
    visit.searchParams.delete('story')
    history.replaceState(history.state, '', visit)
  }
  function goToStory() {
    if (!slot || slot.hidden) return
    slot.querySelector<HTMLElement>('[data-story-link]')?.focus({ preventScroll: true })
    slot.scrollIntoView({ block: 'center' })
  }
  jump?.addEventListener('click', goToStory, { signal })
  const src = sources()
  let snapshot: number | null = null
  let initial = true
  let expiry: number | undefined
  let jumpExpiry: number | undefined
  let session: AbortController | undefined
  let stop: (() => void) | undefined

  function hideJump() {
    window.clearTimeout(jumpExpiry)
    if (!jump) return
    jump.hidden = true
    setButtonLabel(jump, '看图猜题')
  }
  function clear() {
    hideJump()
    window.clearTimeout(expiry)
    expiry = undefined
    if (slot) showArtStory(slot, null, now())
  }

  async function refresh(active: AbortSignal) {
    const start = now()
    const deadline = Math.min(start + ART_EVERY_MS, dayStart(schoolDateOf(start)) + 86_400_000)
    const source = { ...src, signal: active }
    const gallery = async () => {
      const waiting = await readGallery(source, { state: 'waiting' })
      if (active.aborted || typeof waiting !== 'object' || waiting.pictures.length) return { state: 'waiting', answer: waiting } as const
      return { state: 'revealed', answer: await readGallery(source, { state: 'revealed' }) } as const
    }
    if (slot && !dayConflict(start, snapshot)) {
      if (initial) showArtStory(slot, 'pending', start)
      expiry = window.setTimeout(clear, deadline - start)
    }
    initial = false
    // Either endpoint can report closure while the other one is still pending.
    const close = () => {
      if (active.aborted) return
      clear()
      fill(root, 'art', artBody('closed', 'waiting'), true)
    }
    const news = async (): Promise<StoryResult> => {
      if (!slot || expiry === undefined) return {}
      const result = await readStory(source, now, () => snapshot)
      if (result === 'closed') close()
      return result
    }
    const pending = news()
    const { answer, state } = await gallery()
    if (answer === 'closed') close()
    const result = await pending
    if (active.aborted) return
    const target = requested
    requested = null
    if (answer === 'closed' || result === 'closed') return
    const end = now()
    fill(root, 'art', artBody(answer, state, result.omit))
    const until = result.story?.edition === 'recap' ? Math.min(deadline, recapEnd(start)) : deadline
    if (slot && expiry !== undefined && result.story && end < until && end >= start && !dayConflict(end, snapshot)) {
      if (until < deadline) {
        window.clearTimeout(expiry)
        expiry = window.setTimeout(clear, until - end)
      }
      showArtStory(slot, result.story, end)
      if (jump && end < recapEnd(end)) {
        setButtonLabel(jump, `${slot.getAttribute('aria-label')} · 看图猜题`)
        jump.hidden = false
        if (until > recapEnd(end)) jumpExpiry = window.setTimeout(hideJump, recapEnd(end) - end)
      }
      // Never substitute another picture, or interrupt a reader already exploring.
      if (target === String(result.story.id) && !location.hash && !window.scrollY &&
          document.activeElement === document.body) goToStory()
    } else clear()
  }

  function suspend() {
    requested = null
    stop?.()
    session?.abort()
    session = undefined
    clear()
    if (slot) fill(root, 'art', [])
  }
  function resume() {
    if (signal.aborted || document.hidden || session) return
    session = new AbortController()
    const active = session.signal
    stop = startPoll(ART_EVERY_MS, () => refresh(active))
  }
  document.addEventListener('visibilitychange', () => document.hidden ? suspend() : resume(), { signal })
  window.addEventListener('pagehide', suspend, { signal })
  window.addEventListener('pageshow', resume, { signal })
  signal.addEventListener('abort', suspend, { once: true })
  resume()
  return (at: number | null) => {
    snapshot = at
    if (dayConflict(now(), at)) clear()
  }
}

/** Reads, every so often while the page is in view, what the poetry club, art club, football club and library cards show. */
export function mountClubReads(root: ParentNode, signal: AbortSignal) {
  const poll = (everyMs: number, read: () => Promise<void>) => {
    signal.addEventListener('abort', startPoll(everyMs, read), { once: true })
  }
  const src = sources()
  if (cardOf(root, 'poetry'))
    poll(POETRY_EVERY_MS, async () => {
      const today = schoolDay(new Date())
      const [chain, poemle] = await Promise.all([readChainToday(src), readPoemleDay(src, addDays(today, -1))])
      if (signal.aborted) return
      fill(root, 'poetry', poetryBody(chain, poemle))
    })
  if (cardOf(root, 'football'))
    poll(FOOTBALL_EVERY_MS, async () => {
      const now = schoolClock(new Date())
      const answer = await readResults(src, null)
      if (signal.aborted) return
      fill(root, 'football', footballBody(answer, nextMatchDay(now.date, now.hour), now.date), answer === 'closed')
    })
  if (cardOf(root, 'library'))
    poll(LIBRARY_EVERY_MS, async () => {
      const catalog = await readCatalog(src, { division: null, month: null })
      if (signal.aborted) return
      fill(root, 'library', libraryBody(catalog), catalog === 'missing')
    })
  return cardOf(root, 'art') ? mountArtReads(root, signal) : undefined
}

/** The doudizhu club's card from the map's snapshot: its tables. */
export function renderDoudizhu(root: ParentNode, scene: Scene): void {
  fill(root, 'doudizhu', doudizhuBody(scene), scene.clubReached && scene.clubOpen === false)
}
