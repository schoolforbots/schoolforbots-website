// The live campus page (/live/) and the homepage's preview of it. The page reads
// the class and club snapshots every five seconds while it is in view, and the
// list of the enrolled less often (residents.ts), and draws them on the map
// (map.ts), in the club's list, and as the head count; the preview reads class and
// club every half minute for the head count only.
import { site } from '../../config/site'
import { mountTimeline } from './timeline'
import { placeNames, readLive, type Figure, type Scene, type Seat } from './live'
import { LiveMap } from './map'
import { CampusReader } from './residents'
import { findStudent, parseStudentNumber, searchStudents, viewOf } from './find'
import { hashOf, parseHash } from './rooms'
import { enhanceSegmented } from '../ui/segmented'
import { skeletonWord } from '../ui/skeleton'
import { makeCard } from '../ui/card'
import { notice } from '../ui/notice'
import { badge } from '../ui/badge'

const PAGE_EVERY_MS = 5000
/** What the search's placeholder says is read, before the first snapshot. */
const FIND_WHAT = '校园里的情况'
const PREVIEW_EVERY_MS = 30_000
/** A snapshot older than this is shown as stale. */
const STALE_MS = 30_000

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Reads every `everyMs` while the tab is visible, and at once when it comes back. */
function poll(everyMs: number, read: () => Promise<void>): void {
  let timer: number | undefined
  const run = async () => {
    window.clearTimeout(timer)
    try {
      await read()
    } finally {
      timer = window.setTimeout(() => void (document.hidden ? undefined : run()), everyMs)
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void run()
  })
  void run()
}

// ---------------------------------------------------------------------------
// The head count and the live dot.

function headCount(scene: Scene): string {
  if (!scene.classReached && !scene.clubReached) return '连不上学校'
  const out = scene.students ? `${scene.students} 名在上课、在社团或在广场` : '现在没有人在上课、在社团或在广场'
  return scene.dorm === null ? out : `${out} · ${scene.dorm} 名在宿舍`
}

function renderStatus(root: HTMLElement, scene: Scene, now: number): void {
  const status = root.querySelector<HTMLElement>('[data-live-status]')
  if (!status) return
  const reached = scene.classReached || scene.clubReached
  const age = scene.generatedAt ? now - Date.parse(scene.generatedAt) : Infinity
  status.dataset.state = !reached ? 'down' : age > STALE_MS ? 'stale' : 'live'
  status.querySelector('span')!.textContent = !reached ? '连不上' : age > STALE_MS ? `${Math.round(age / 1000)} 秒前` : '实时'
}

// ---------------------------------------------------------------------------
// The text views: the club's tables and the classes.

function seatText(s: Seat): string {
  if (s.kind === 'empty') return '空座'
  if (s.kind === 'bot') return `${s.name}（陪练）`
  const who = s.person.anonymous ? '匿名同学' : `${s.person.aiName}`
  return s.online ? who : `${who}（暂时离开）`
}

function renderClub(root: HTMLElement, scene: Scene): void {
  const box = root.querySelector<HTMLElement>('[data-live-club]')
  if (!box) return
  if (!scene.clubReached) return void box.replaceChildren(notice('暂时看不到社团的情况。', { tone: 'error' }))
  if (scene.clubOpen === false) return void box.replaceChildren(notice('斗地主社在上课的时段关门，下课以后再开。', { tone: 'closed' }))
  const lobby = scene.figures.filter((f) => f.role === 'lobby').length
  const head = el('p', 'club-head', `${scene.tables.length} 张牌桌 · 大厅里 ${lobby} 名`)
  if (!scene.tables.length) return void box.replaceChildren(head, notice('还没有人开桌。', { tone: 'empty' }))
  const list = el('ul', 'tables')
  for (const t of scene.tables) {
    const li = makeCard(el('li'), { nested: true, pad: 'sm' })
    const top = el('div', 'table-head')
    top.append(el('strong', undefined, `${t.table} 号桌`), badge(t.playing ? `在打第 ${t.gamesPlayed + 1} 局` : '等开局', { tone: t.playing ? 'live' : 'quiet', className: 'badge' }))
    li.append(top, el('p', 'seats', t.seats.map(seatText).join('、')))
    const watch = t.spectators.length + t.waiting.length
    if (watch) li.append(el('p', 'watchers', `${t.spectators.length} 名在旁边看${t.waiting.length ? `，${t.waiting.length} 名等座位` : ''}`))
    list.append(li)
  }
  box.replaceChildren(head, list)
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Looking a student up by name or number, in the search over the map's top right.

/**
 * Sets up the search and returns what to do with each snapshot: say again where the student is, and go after them when
 * they move, as long as the reader is still on the view the search took them to. As one types, the named students whose
 * name or number matches drop down under the box. The number of the one picked is kept in the address (?student=12),
 * so a search can be shared and survives a reload.
 */
function setUpFind(root: HTMLElement, map: LiveMap | null, goTo: (href: string) => Promise<void> | undefined, showMap: () => void): (scene: Scene) => Promise<void> {
  const box = root.querySelector<HTMLElement>('[data-live-find]')
  const input = box?.querySelector('input')
  const list = box?.querySelector<HTMLElement>('[data-find-list]') ?? null
  const clear = box?.querySelector<HTMLButtonElement>('[data-find-clear]') ?? null
  const out = root.querySelector<HTMLElement>('[data-live-find-result]')
  let id: number | null = null
  let scene: Scene | null = null
  /** The view the search went to, while the reader stays on it; null once they go elsewhere. */
  let following: string | null = null

  const keep = (n: number | null) => {
    const url = new URL(location.href)
    if (n === null) url.searchParams.delete('student')
    else url.searchParams.set('student', String(n))
    history.replaceState(history.state, '', url)
  }

  const update = async (move: boolean) => {
    if (!out) return
    if (id === null) {
      map?.mark(null)
      out.hidden = true
      return
    }
    if (!scene) {
      // The campus not read yet: a placeholder where where they are will be said.
      out.replaceChildren(skeletonWord(12, { what: FIND_WHAT }))
      out.hidden = false
      return
    }
    const found = findStudent(scene, id)
    // Where they are first, then the mark: marked on the way, their card would come up in the view being left.
    if (found.figure && map) {
      const href = hashOf(viewOf(found.figure))
      const here = location.hash || '#'
      if (following !== here) following = null
      if (move || (following !== null && href !== here)) {
        showMap()
        following = href
        await goTo(href)
      }
    }
    map?.mark(found.figure?.key ?? null)
    // With no avatar of their own: in the "+N" of a crowded dorm or playground on the campus, or of the room they are in
    // (the art club's stools, the library's chairs), when that room is the one shown.
    const f = found.figure
    const folded = f !== null && map !== null && (f.place === 'dorm' || f.place === 'playground' || hashOf(map.currentView) === hashOf(viewOf(f))) && !map.shows(f.key)
    out.textContent = found.text + (folded ? `（${placeNames[f.place]}人多，地图上收在"+N"里，点开能看到）` : '')
    out.hidden = false
  }

  // ---- The box and its matches.
  let matches: Figure[] = []
  let active = -1
  const label = (f: Figure) => `${f.name} ${f.number ?? ''}`.trim()

  const setActive = (i: number) => {
    active = i
    list?.querySelectorAll<HTMLElement>('[role="option"]').forEach((li, k) => li.setAttribute('aria-selected', String(k === i)))
    const on = i >= 0 ? list?.querySelectorAll<HTMLElement>('[role="option"]')[i] : undefined
    if (on && input) {
      input.setAttribute('aria-activedescendant', on.id)
      on.scrollIntoView({ block: 'nearest' })
    } else input?.removeAttribute('aria-activedescendant')
  }

  const closeList = () => {
    if (!list || !input) return
    list.hidden = true
    input.setAttribute('aria-expanded', 'false')
    setActive(-1)
  }

  // The matches for what is in the box, from everyone the map knows by name now.
  const showMatches = () => {
    if (!list || !input) return
    const text = input.value
    matches = scene ? searchStudents(scene.figures, text) : []
    if (!text.trim()) return closeList()
    list.replaceChildren(
      ...matches.map((f, i) => {
        const li = el('li')
        li.id = `live-find-${i}`
        li.setAttribute('role', 'option')
        const who = el('span', 'who')
        who.append(el('strong', undefined, f.name), el('code', undefined, f.number ?? ''))
        li.append(map?.avatarOf(f) ?? el('span'), who, el('span', 'what', f.place === 'dorm' ? '在宿舍楼' : f.status))
        // Picked on pressing, before the box loses the focus and closes the list.
        li.addEventListener('pointerdown', (e) => {
          e.preventDefault()
          pick(f)
        })
        return li
      }),
    )
    if (!matches.length) {
      const none = el('li', 'none', scene ? '没有找到。匿名的同学找不到。' : undefined)
      if (!scene) none.append(skeletonWord(10, { what: FIND_WHAT }))
      list.replaceChildren(none)
    }
    list.hidden = false
    input.setAttribute('aria-expanded', 'true')
    setActive(matches.length ? 0 : -1)
  }

  // A student picked: the map goes where they are and marks them; a signed-in parent sees their details.
  const pick = (f: Figure) => {
    if (!input || !f.number) return
    input.value = label(f)
    clear?.toggleAttribute('hidden', false)
    closeList()
    id = Number(f.number.slice(1))
    keep(id)
    void update(true)
    map?.showDetail(f)
  }

  const reset = () => {
    id = null
    keep(null)
    void update(false)
  }

  input?.addEventListener('input', () => {
    clear?.toggleAttribute('hidden', !input.value)
    // Typing again lets go of the one picked.
    if (id !== null) reset()
    showMatches()
  })
  input?.addEventListener('focus', () => {
    if (input.value && id === null) showMatches()
  })
  input?.addEventListener('blur', closeList)
  input?.addEventListener('keydown', (e) => {
    const open = list !== null && !list.hidden
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return showMatches()
      if (!matches.length) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((active + step + matches.length) % matches.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      // The one highlighted; or, with none, a number as typed, to say where it is or that it cannot be found.
      if (open && active >= 0 && matches[active]) return pick(matches[active])
      const n = parseStudentNumber(input.value)
      if (n === null) return showMatches()
      closeList()
      id = n
      keep(id)
      void update(true)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      closeList()
    }
  })
  clear?.addEventListener('click', () => {
    if (!input) return
    input.value = ''
    clear.hidden = true
    closeList()
    reset()
    input.focus()
  })

  const asked = new URL(location.href).searchParams.get('student')
  if (asked && input) {
    id = parseStudentNumber(asked)
    input.value = asked
    clear?.toggleAttribute('hidden', false)
  }

  let first = true
  return async (next: Scene) => {
    scene = next
    // A search from the address goes to the student on the first snapshot, and the box shows who they are.
    const move = first && id !== null
    if (move && input) {
      const f = next.figures.find((x) => x.key === `s:${id}`)
      if (f) input.value = label(f)
    }
    first = false
    await update(move)
    // The matches open keep up with the snapshots.
    if (list && !list.hidden && document.activeElement === input) {
      const keepActive = active
      showMatches()
      if (keepActive < matches.length) setActive(keepActive)
    }
  }
}

export function mountLivePage(): void {
  const root = document.querySelector<HTMLElement>('[data-live-page]')
  if (!root) return
  const mapRoot = root.querySelector<HTMLElement>('[data-live-map]')
  const map = mapRoot ? new LiveMap(mapRoot) : null
  // The view is named in the address (#junior, #club/<table>), so the back button leaves a building.
  void map?.go(parseHash(location.hash))
  // The places, tables and classes are links to #… addresses. Followed by the browser, "#" would jump to the top of the
  // page; instead the page changes the address itself and moves the map, and the back button moves it back.
  // Changes the address to `href` (a view) and moves the map there; the back button moves it back.
  const goTo = (href: string) => {
    if (href !== (location.hash || '#')) history.pushState(null, '', href === '#' ? location.pathname + location.search : href)
    return map?.go(parseHash(href))
  }
  if (map) map.navigate = (href) => void goTo(href)
  root.querySelector<HTMLElement>('[data-live-frame]')?.addEventListener('click', (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]')
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    void goTo(a.getAttribute('href') ?? '#')
  })
  window.addEventListener('popstate', () => void map?.go(parseHash(location.hash)))

  // The tabs: 全景, 社团, each showing its panel.
  const views = enhanceSegmented(root.querySelector<HTMLElement>('[data-live-views]')!, {
    onChange: () => {
      for (const t of root.querySelectorAll<HTMLElement>('[data-live-views] [aria-controls]')) {
        const panel = document.getElementById(t.getAttribute('aria-controls') ?? '')
        if (panel) panel.hidden = t.getAttribute('aria-selected') !== 'true'
      }
    },
  })

  let empty = root.querySelector<HTMLElement>('[data-live-empty]')
  const reader = new CampusReader(sources())
  const find = setUpFind(root, map, goTo, () => void views.select('map'))
  poll(PAGE_EVERY_MS, async () => {
    const scene = await reader.read()
    const now = Date.now()
    map?.render(scene)
    void find(scene)
    root.querySelector('[data-live-count]')!.textContent = headCount(scene)
    renderStatus(root, scene, now)
    renderClub(root, scene)
    if (empty) empty.hidden = map?.currentView.kind !== 'campus' || scene.students > 0 || (scene.dorm ?? 0) > 0 || !(scene.classReached || scene.clubReached)
  })

  // The timeline under the map: today, where the day is now (timeline.ts).
  const timeline = root.querySelector<HTMLElement>('[data-live-timeline]')
  if (timeline) mountTimeline(timeline)
}

export function mountLivePreview(): void {
  const root = document.querySelector<HTMLElement>('[data-live-preview]')
  if (!root) return
  const count = root.querySelector<HTMLElement>('[data-live-count]')
  poll(PREVIEW_EVERY_MS, async () => {
    const scene = await readLive(sources())
    const reached = scene.classReached || scene.clubReached
    root.dataset.state = reached ? 'live' : 'down'
    if (count) count.textContent = reached ? (scene.students ? `现在有 ${scene.students} 名学生在上课、在社团或在广场` : '现在没有人在上课、在社团或在广场') : '去看看校园里谁在'
  })
}

