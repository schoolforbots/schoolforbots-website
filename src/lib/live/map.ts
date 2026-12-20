// Draws the live campus (live.ts) on its pictures, in one of four views
// (rooms.ts): the campus, a classroom, the club hall, one table up close. Over the
// picture: labels for the places or tables one can go into, a round avatar for
// everyone, and a small floating panel that says where the reader is, leads back,
// and lists the places and what there is to see in this one; it folds away.
//
// From one snapshot to the next the avatars that stay are kept: one who moves
// slides to the new spot, newcomers fade in, those who left fade out. Changing the
// view starts the picture afresh, with a move between the two: going in, the
// picture zooms towards the building or table and blurs away, and the room comes
// into focus; coming out, the room shrinks and blurs away, and the outer picture
// comes into focus from close on the place just left. Between snapshots (five seconds) the avatars make
// small made-up movements, and at a table up close cards fly to the middle; these
// say nothing about what the students do. On the plaza up close, a "…" now and then over
// one of each conversation (talk.ts): that they talk, never what.
import manifest from '../../data/school-assets.json'
import { closedLine, IN_CLUB_CENTRE, placeNames, placeSummary, placeTag, PLACES, type Figure, type PlaceKey, type Scene } from './live'
import { MapEffects, waitFor } from './effects'
import { Camera } from './camera'
import { People } from './people'
import { CLUBS_HREF, depth, focusPoint, layoutFor, panelFor, PLAYGROUND_HREF, PLAYGROUND_PAGE, roomTitle, type Layout, type Panel, type Point, type View } from './rooms'
import { button } from '../ui/button'
import { badge } from '../ui/badge'
import { avatarBody, dressAvatar } from './look'
import { reopensAt } from './hours'
import { TalkBubbles } from './talk'
import { crowdCentre, landingX, oncePerVisit, placeCard, scrollTarget } from './fit'

export { capacity, slots } from './rooms'
export { look } from './look'

const locations = manifest.campus.locations as unknown as Record<string, { label: string; labelAt: Point; reserved?: boolean }>
/**
 * Where a place's label goes when not where the picture's notes put it. The playground's name is on its stands, at the
 * map's top right, under the search (on a phone, across the whole top): it goes under the track's right end instead.
 */
const LABEL_AT: Readonly<Record<string, Point>> = { playground: [0.87, 0.255] }
const PANEL_KEY = 'sfb-live-panel'
/** The "往右滑看更多" hint, once a visit: gone for good once the reader has scrolled the map. */
const SWIPE_KEY = 'sfb-live-swipe'
/** A screen too small for the panel to start open: a phone upright, or one on its side. */
const SMALL_SCREEN = '(max-width: 40rem), (max-height: 30rem)'
/** Under the playground's list: its page of matches. */
const PLAYGROUND_LINK = { href: PLAYGROUND_PAGE, label: '看比赛结果' }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Gives an avatar (or a "+N") a size of its own, or the picture's when `size` is undefined. */
function sizeAs(node: HTMLElement, size: number | undefined): void {
  node.toggleAttribute('data-sized', size !== undefined)
  if (size === undefined) node.style.removeProperty('--avatar-size')
  else node.style.setProperty('--avatar-size', `${size * 100}cqi`)
}

interface Mounted {
  el: HTMLElement
  figure: Figure
}

/** Characters common in old poems, for the poetry room's made-up movements. */
const POEM_CHARS = '春花秋月风山水云雪夜江天人归明心香柳烟雨落红长空远'
const TILES = ['correct', 'present', 'absent'] as const
/** How long a character from the poetry room stays in the air (its animation in CampusStage.astro). */
const POP_MS = 1900

/** `count` of `list`, each at most once, in no order. */
export function pickSome<T>(list: readonly T[], count: number): T[] {
  const rest = [...list]
  const picked: T[] = []
  while (picked.length < count && rest.length) picked.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0])
  return picked
}

const MOVE_MS = 420
const EASE = 'cubic-bezier(0.45, 0, 0.25, 1)'

/** The key of what a view shows: a new one means a new picture. */
function shownKey(view: View): string {
  return view.kind === 'table' ? `table:${view.tableId}` : view.kind === 'building' ? `building:${view.room}` : view.kind
}

/** How the stage looks: its zoom, around which point, its blur and how opaque. */
interface Pose {
  scale: number
  at: Point
  blur: number
  opacity: number
}
const SHARP: Pose = { scale: 1, at: [0.5, 0.5], blur: 0, opacity: 1 }

export class LiveMap {
  private readonly picture: HTMLImageElement
  private readonly stage: HTMLElement
  private readonly title: HTMLElement
  private readonly camera: Camera | null
  private movement?: AbortController
  private get moving() { return !!this.movement }
  private pending = false
  private readonly labelLayer: HTMLElement
  private readonly layer: HTMLElement
  private readonly panelEl: HTMLElement | null
  private readonly mounted = new Map<string, Mounted>()
  private readonly reduce = matchMedia('(prefers-reduced-motion: reduce)')
  private readonly popover: HTMLElement
  private cardFigure?: Figure
  /** A student's details, the note to sign in, and the lists of the dorm and of each "+N" (people.ts). */
  private readonly people: People | null
  /** Where the reader is, as the panel names it: the heading of a "+N"'s list. */
  private whereName = ''
  private view: View = { kind: 'campus' }
  private shownKind: string | null = null
  private scene: Scene | null = null
  private layout: Layout | null = null
  private fidget: number | undefined
  private tossAt = 0
  /** The avatars with a character from the poetry room over them now. */
  private readonly popping = new WeakSet<HTMLElement>()
  /** The "…" over those talking on the plaza up close; and when each one shown goes. */
  private readonly bubbles = new TalkBubbles({
    talks: () => (this.layout?.view.kind === 'plaza' ? this.layout.talks : []),
    show: (key, ms) => this.showBubble(key, ms),
    hide: (key) => this.hideBubble(key),
    paused: () => document.hidden,
  })
  private readonly bubbleEnds = new WeakMap<HTMLElement, number>()
  /** Goes to a view by its address, as a link would (live-mount.ts sets it). */
  navigate: ((href: string) => void) | null = null
  /** The student the reader looked for (a figure's key), marked wherever they are; and whether their card was shown. */
  private found: string | null = null
  private foundShown = false
  /** Whether the list open is the playground's, opened by the address (#playground). */
  private playgroundOpen = false
  /** On a phone, the window the map scrolls in sideways (CampusStage.astro); on a wide screen it does not scroll. */
  private readonly scroller: HTMLElement | null
  private readonly frame: HTMLElement | null
  /** Until this time a scroll of the map is the page's own (bringing a view into sight), not the reader's. */
  private ownScrollUntil = 0
  private readonly swipe = oncePerVisit(SWIPE_KEY)

  private readonly effects: MapEffects

  constructor(private readonly root: HTMLElement, private readonly signal = new AbortController().signal) {
    this.effects = new MapEffects(signal)
    signal.addEventListener('abort', () => {
      this.movement?.abort()
      window.clearInterval(this.fidget)
      this.bubbles.stop()
      this.navigate = null
      if (this.people) this.people.goToStudent = null
    }, { once: true })
    this.picture = root.querySelector<HTMLImageElement>('img.scene')!
    this.stage = root.querySelector<HTMLElement>('[data-live-stage]') ?? root
    // The title over a room, at the top middle of the picture; it moves with the picture.
    this.title = el('p', 'room-title')
    this.title.hidden = true
    this.title.setAttribute('aria-live', 'polite')
    this.stage.append(this.title)
    this.labelLayer = root.querySelector<HTMLElement>('[data-live-labels]') ?? root
    this.layer = root.querySelector<HTMLElement>('[data-live-figures]') ?? root
    this.panelEl = root.closest('[data-live-frame]')?.querySelector<HTMLElement>('[data-live-panel]') ?? null
    this.popover = el('div', 'figure-card')
    this.popover.hidden = true
    this.popover.setAttribute('role', 'status')
    root.append(this.popover)
    const frame = root.closest<HTMLElement>('[data-live-frame]')
    this.frame = frame
    this.scroller = root.closest<HTMLElement>('.map-scroll')
    this.people = frame
      ? new People(frame, (f) => this.avatarOf(f), {
          signal,
          opened: () => this.hideCard(),
          dock: (key) => this.dockFor(key),
        })
      : null
    root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement
      if (!target.closest('.figure')) this.hideCard()
      // A click away from the clubs' choice closes it.
      if (this.layout?.view.kind === 'campus' && this.layout.view.clubs && !target.closest('.clubs-menu, [data-place="club"]')) this.navigate?.('#')
    }, { signal })
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || this.layout?.view.kind !== 'campus' || !this.layout.view.clubs) return
      this.navigate?.('#')
      this.labelLayer.querySelector<HTMLElement>('[data-place="club"]')?.focus()
    }, { signal })
    this.layer.addEventListener('keydown', (e) => this.stepThroughDorm(e), { signal })
    this.setUpPanel()
    // Zoom and drag: the camera moves the layer that holds the stage, within the picture's edges. Set up last: it
    // reports its first position at once, which hides the avatar card.
    const cameraLayer = root.querySelector<HTMLElement>('[data-live-camera]')
    this.camera = cameraLayer ? new Camera(root, cameraLayer, () => this.hideCard(), signal) : null
    const controls = root.closest('[data-live-frame]')?.querySelector<HTMLElement>('[data-zoom-controls]')
    controls?.querySelector('[data-zoom="in"]')?.addEventListener('click', () => this.camera?.zoomBy(1.5), { signal })
    controls?.querySelector('[data-zoom="out"]')?.addEventListener('click', () => this.camera?.zoomBy(1 / 1.5), { signal })
    controls?.querySelector('[data-zoom="reset"]')?.addEventListener('click', () => this.camera?.reset(), { signal })
    this.setUpScroller()
  }

  /** The picture shown, for a snapshot of it (snapshot.ts); and whether it is between two views now. */
  get stageEl(): HTMLElement {
    return this.stage
  }

  get busy(): boolean {
    return this.moving
  }

  /** What the view is called: the room's title, or 全景 on the campus. */
  get placeName(): string {
    return (this.scene && this.layout && roomTitle(this.scene, this.layout)) || this.whereName || '全景'
  }

  // ---------------------------------------------------------------------------
  // A phone: the map scrolls sideways in its window.

  private setUpScroller(): void {
    const sc = this.scroller
    if (!sc) return
    const update = () => this.edges()
    sc.addEventListener(
      'scroll',
      () => {
        update()
        if (Date.now() <= this.ownScrollUntil) return
        // The reader scrolled it: a card left behind goes, and they know it scrolls.
        this.hideCard()
        if (this.swipe.due()) {
          this.swipe.seen()
          this.edges()
        }
      },
      { passive: true, signal: this.signal },
    )
    const resize = new ResizeObserver(update)
    resize.observe(sc)
    this.signal.addEventListener('abort', () => resize.disconnect(), { once: true })
    update()
  }

  /** Scrolls the map's window to `left`, as the page's own move (not the reader's). */
  private scrollTo(left: number): void {
    const sc = this.scroller
    if (!sc || Math.abs(sc.scrollLeft - left) < 1) return
    this.ownScrollUntil = Date.now() + 800
    sc.scrollTo({ left, behavior: 'auto' })
  }

  // What shows of the map, for the room's title (kept over the middle of it), the faded edges and the hint.
  private edges(): void {
    const sc = this.scroller
    if (!sc) return
    const most = sc.scrollWidth - sc.clientWidth
    this.root.style.setProperty('--view-left', `${sc.scrollLeft}px`)
    this.root.style.setProperty('--view-width', `${sc.clientWidth}px`)
    const left = this.frame?.querySelector<HTMLElement>('[data-edge="left"]')
    const right = this.frame?.querySelector<HTMLElement>('[data-edge="right"]')
    if (left) left.hidden = most <= 1 || sc.scrollLeft <= 1
    if (right) right.hidden = most <= 1 || sc.scrollLeft >= most - 1
    const hint = this.frame?.querySelector<HTMLElement>('[data-swipe-hint]')
    if (hint) {
      const show = most > 1 && sc.scrollLeft < most - 1 && this.swipe.due()
      hint.hidden = !show
      hint.toggleAttribute('data-show', show)
    }
  }

  /**
   * A new view came up: its window scrolled to where its people are, or back out on the campus to the place just left
   * (from: the view left). Not when the student looked for is in it: the map goes to them (markFound).
   */
  private land(layout: Layout, from: View | undefined): void {
    const sc = this.scroller
    if (!sc || sc.scrollWidth <= sc.clientWidth + 1) return this.edges()
    if (this.found && layout.placed.some((p) => p.figure.key === this.found)) return this.edges()
    const back = layout.view.kind === 'campus' && from && from.kind !== 'campus' && this.scene ? focusPoint(layout.view, from, this.scene) : null
    const x = landingX(layout.view.kind, crowdCentre(layout), back)
    if (x !== null) this.scrollTo(scrollTarget(x, sc.scrollWidth, sc.clientWidth))
    this.edges()
  }

  /** Where a student's details go on a phone: at the bottom, or at the top when the student is in the lower half. */
  private dockFor(key: string): 'top' | 'bottom' {
    const m = this.mounted.get(key)
    const frame = this.frame?.getBoundingClientRect()
    if (!m || !frame) return 'bottom'
    const r = m.el.getBoundingClientRect()
    return r.top + r.height / 2 > frame.top + frame.height / 2 ? 'top' : 'bottom'
  }

  get currentView(): View {
    return this.layout?.view ?? this.view
  }

  /** A guided move also resets a manually zoomed or panned view, even when staying in the same room. */
  guide(view: View): Promise<void> {
    this.stopMove()
    this.people?.closeList(false, false)
    this.people?.closeDetail()
    this.playgroundOpen = false
    this.hideCard()
    this.camera?.reset(false)
    const move = this.go(view)
    if (!this.moving && this.layout) this.land(this.layout, undefined)
    return move
  }

  /** A reader took over. Keep the picture already on screen and discard any queued destination. */
  stopMove(): void {
    if (!this.moving || this.signal.aborted) return
    this.movement?.abort()
    this.movement = undefined
    this.view = this.currentView
    this.pending = false
    void this.pose(SHARP)
    this.stage.style.transition = ''
    if (this.scene) this.render(this.scene)
  }

  /** Goes to `view`, with a move from the one shown when there is something to move from. */
  async go(view: View): Promise<void> {
    if (this.signal.aborted) return
    const from = this.layout?.view
    this.view = view
    const scene = this.scene
    if (!scene || !from || this.moving) {
      if (scene && !this.moving) this.render(scene)
      return
    }
    const next = layoutFor(scene, view, new Date())
    if (shownKey(next.view) === this.shownKind || this.reduce.matches) {
      this.render(scene)
      return
    }
    // In: zoom towards the place in the picture shown, then the room comes up from a little close. Out: the room
    // shrinks away, then the outer picture comes from close on the place left. Across: a short blur over.
    const step = Math.sign(depth(next.view) - depth(from))
    const out: Pose =
      step > 0
        ? { scale: 2.4, at: focusPoint(from, next.view, scene), blur: 8, opacity: 0 }
        : step < 0
          ? { scale: 0.8, at: [0.5, 0.5], blur: 8, opacity: 0 }
          : { scale: 1.04, at: [0.5, 0.5], blur: 6, opacity: 0 }
    const into: Pose =
      step > 0
        ? { scale: 1.15, at: [0.5, 0.5], blur: 8, opacity: 0 }
        : step < 0
          ? { scale: 2.4, at: focusPoint(next.view, from, scene), blur: 8, opacity: 0 }
          : { scale: 0.97, at: [0.5, 0.5], blur: 6, opacity: 0 }

    const movement = this.movement = new AbortController()
    const { signal } = movement
    this.hideCard()
    // Each view starts from its whole picture.
    this.camera?.reset(false)
    try {
      await this.pose(out, signal)
      if (signal.aborted) return
      this.draw(this.scene ?? scene)
      void this.pose(into)
      // The new picture loaded before it shows, or it would come up blank.
      await waitFor(signal, 1500, this.picture.decode())
      if (signal.aborted) return
      await this.pose(SHARP, signal)
    } finally {
      if (this.movement === movement) {
        if (!signal.aborted) this.stage.style.transition = ''
        this.movement = undefined
      }
    }
    if (signal.aborted) return
    // The card of the student looked for, now that the picture holds still.
    this.markFound()
    if (this.pending && this.scene) {
      this.pending = false
      this.render(this.scene)
    }
  }

  // Puts the stage in `p`, moving there (and waiting for it) or at once.
  private pose(p: Pose, move?: AbortSignal): Promise<void> {
    const s = this.stage.style
    s.transition = move ? `transform ${MOVE_MS}ms ${EASE}, filter ${MOVE_MS}ms ${EASE}, opacity ${MOVE_MS}ms ${EASE}` : 'none'
    s.transformOrigin = `${p.at[0] * 100}% ${p.at[1] * 100}%`
    s.transform = p.scale === 1 ? '' : `scale(${p.scale})`
    s.filter = p.blur ? `blur(${p.blur}px)` : ''
    s.opacity = p.opacity === 1 ? '' : String(p.opacity)
    if (!move) {
      void this.stage.offsetWidth
      return Promise.resolve()
    }
    return waitFor(move, MOVE_MS + 30)
  }

  /** Shows `scene` in the current view, keeping the avatars that stay; while moving between views, after the move. */
  render(scene: Scene): void {
    if (this.signal.aborted) return
    this.scene = scene
    // Withdraw a public identity immediately, including during a camera transition.
    const visible = new Map(scene.figures.map(f => [f.key, f]))
    if (this.cardFigure?.number && visible.get(this.cardFigure.key)?.name !== this.cardFigure.name) this.hideCard()
    for (const [key, m] of this.mounted) {
      if (m.figure.number && !visible.has(key)) {
        m.el.remove()
        this.mounted.delete(key)
      }
    }
    if (this.moving) {
      this.people?.update(scene.figures)
      this.pending = true
      return
    }
    this.draw(scene)
  }

  private draw(scene: Scene): void {
    const layout = layoutFor(scene, this.view, new Date())
    const from = this.layout?.view
    this.layout = layout
    const kind = shownKey(layout.view)
    const fresh = kind !== this.shownKind
    if (fresh) this.changePicture(layout, kind)
    if (layout.view.kind === 'campus') this.campusLabels(scene)
    else this.marks(layout)
    this.place(layout)
    const title = roomTitle(scene, layout)
    this.title.hidden = title === null
    this.title.textContent = title ?? ''
    this.renderPanel(panelFor(scene, layout))
    if (fresh) this.land(layout, from)
    this.people?.update(scene.figures)
    // Guided shots must not open a dialog over the picture or move keyboard focus.
    if (!this.frame?.hasAttribute('data-guided')) this.showPlayground(layout.view)
    this.root.dataset.view = layout.view.kind
    this.startFidgeting()
    if (layout.view.kind === 'plaza' && !this.reduce.matches) this.bubbles.sync()
    else this.bubbles.stop()
  }

  // A new view: the picture, its proportions and avatar size, and no one carried over from the last one.
  private changePicture(layout: Layout, kind: string): void {
    this.shownKind = kind
    const p = layout.picture
    if (this.picture.getAttribute('src') !== p.image) this.picture.src = p.image
    this.picture.alt = {
      campus: '学校的鸟瞰图：三个学部的教学楼、社团活动中心、广场、图书馆、操场和宿舍楼',
      building: '教室：讲台和一排排座位',
      hall: '斗地主社的大厅：几张斗地主牌桌',
      table: '一张斗地主牌桌的近景',
      plaza: '广场的近景：圆形的铺地',
      poetry: '古诗词社的活动室：一面黑板，一张铺着宣纸的书案',
      library: '图书馆：一排排书架，两张阅览长桌，咖啡角的几张小圆桌',
      art: '美术社的活动室：两圈画架和凳子围着一张静物桌，墙上挂着一幅大风景画',
    }[layout.view.kind]
    this.root.style.aspectRatio = `${p.width} / ${p.height}`
    // A short screen keeps the whole picture in it by making it narrower (CampusStage.astro).
    this.root.style.setProperty('--map-aspect', String(p.width / p.height))
    this.root.style.setProperty('--avatar-size', `${p.avatarSize * 100}cqi`)
    this.bubbles.stop()
    for (const m of this.mounted.values()) m.el.remove()
    this.mounted.clear()
    this.layer.replaceChildren()
    this.labelLayer.replaceChildren()
    this.hideCard()
    this.people?.closeList()
  }

  // The campus: every place gets its name; the ones people go to say how many are there, and the buildings lead in.
  private campusLabels(scene: Scene): void {
    if (!this.labelLayer.childElementCount) {
      for (const [key, loc] of Object.entries(locations)) {
        // A place the page draws people in is open, whatever the picture's notes say (the library was drawn before it opened).
        const live = (PLACES as readonly string[]).includes(key)
        const enter = live && key !== 'dorm'
        // The dorm has no picture of its own: its label opens the list of everyone in it.
        const label = enter ? el('a', 'place-label') : live ? el('button', 'place-label') : el('div', 'place-label')
        if (label instanceof HTMLButtonElement) {
          label.type = 'button'
          label.setAttribute('aria-haspopup', 'dialog')
          label.addEventListener('click', () => this.openDorm(label))
        }
        // The club centre's label opens the choice of its clubs; the playground's, the list of who is on it.
        if (enter) (label as HTMLAnchorElement).href = key === 'club' ? CLUBS_HREF : key === 'playground' ? PLAYGROUND_HREF : `#${key}`
        if (key === 'club') label.setAttribute('aria-haspopup', 'true')
        if (key === 'playground') label.setAttribute('aria-haspopup', 'dialog')
        label.dataset.place = key
        // labelAt is the middle of the label's bottom edge: the label sits just above the place's ground.
        label.dataset.anchor = 'bottom'
        if (!live) label.dataset.quiet = ''
        const [x, y] = LABEL_AT[key] ?? loc.labelAt
        label.style.left = `${x * 100}%`
        label.style.top = `${y * 100}%`
        label.append(el('strong', undefined, loc.label || placeNames[key as PlaceKey] || key))
        if (live) label.append(el('span'))
        this.labelLayer.append(label)
      }
      this.labelLayer.append(this.clubsMenu())
    }
    this.showClubs(scene)
    for (const key of PLACES) {
      const label = this.labelLayer.querySelector<HTMLElement>(`[data-place="${key}"]`)
      if (!label) continue
      // One short line on the map (the name and a count), so the label covers as little as it can; the whole line
      // on pointing at it.
      const tag = placeTag(scene, key)
      const span = label.querySelector('span')!
      span.textContent = tag
      span.hidden = tag === ''
      label.title = `${label.querySelector('strong')!.textContent} · ${placeSummary(scene, key)}`
      // The club centre is busy with any of its clubs in it.
      const at = (f: Figure) => f.place === key || (key === 'club' && IN_CLUB_CENTRE.includes(f.place))
      label.toggleAttribute('data-busy', key !== 'dorm' && scene.figures.some((f) => at(f) && f.kind !== 'teacher'))
    }
  }

  // The club centre's clubs, under its label: each leads into its own room.
  private clubsMenu(): HTMLElement {
    const at = locations.club?.labelAt ?? [0.5, 0.5]
    const menu = el('nav', 'clubs-menu')
    menu.setAttribute('aria-label', '社团活动中心的社团')
    menu.style.left = `${at[0] * 100}%`
    menu.style.top = `${at[1] * 100}%`
    menu.hidden = true
    for (const [href, name] of [
      ['#club', '斗地主社'],
      ['#poetry', '古诗词社'],
      ['#art', placeNames.art],
    ]) {
      const a = el('a')
      a.href = href
      a.dataset.club = href.slice(1)
      a.append(el('strong', undefined, name), el('span'))
      menu.append(a)
    }
    return menu
  }

  private showClubs(scene: Scene): void {
    const menu = this.labelLayer.querySelector<HTMLElement>('.clubs-menu')
    if (!menu) return
    const open = this.layout?.view.kind === 'campus' && this.layout.view.clubs === true
    menu.hidden = !open
    this.labelLayer.querySelector('[data-place="club"]')?.setAttribute('aria-expanded', String(open))
    const dsh = menu.querySelector('[data-club="club"] span')
    if (dsh) dsh.textContent = !scene.clubReached ? '暂时看不到' : scene.clubOpen === false ? closedLine('', reopensAt('club')) : `${scene.figures.filter((f) => f.place === 'club' && (f.kind === 'student' || f.kind === 'anonymous')).length} 名 · ${scene.tables.filter((t) => t.playing).length} 桌在打`
    const poetry = menu.querySelector('[data-club="poetry"] span')
    const writing = scene.figures.filter((f) => f.place === 'poetry').length
    if (poetry) poetry.textContent = !scene.clubReached ? '暂时看不到' : writing ? `${writing} 名 · 诗乐和接龙写诗` : '诗乐和接龙写诗'
    const art = menu.querySelector('[data-club="art"] span')
    const drawing = scene.figures.filter((f) => f.place === 'art').length
    if (art) art.textContent = !scene.artKnown ? '暂时看不到' : drawing ? `${drawing} 名 · 画画和猜画` : '画画和猜画'
  }

  // Inside: a label over each table of the hall, leading to it up close.
  private marks(layout: Layout): void {
    this.labelLayer.replaceChildren(
      ...layout.marks.map((m) => {
        const a = el('a', 'place-label')
        a.href = m.href
        a.title = m.title
        a.style.left = `${m.at[0] * 100}%`
        a.style.top = `${m.at[1] * 100}%`
        a.toggleAttribute('data-busy', m.busy)
        a.append(el('strong', undefined, m.name), el('span', undefined, m.tag))
        return a
      }),
    )
  }

  private place(layout: Layout): void {
    const placed = new Map(layout.placed.map((p) => [p.figure.key, p]))
    // Leave: fade out, then go.
    for (const [key, m] of this.mounted) {
      if (placed.has(key)) continue
      this.mounted.delete(key)
      m.el.dataset.leaving = ''
      this.effects.later(() => m.el.remove(), this.reduce.matches ? 0 : 500)
    }
    // Stay (slide to the new spot) or come (fade in at it).
    for (const [key, { figure, at, size }] of placed) {
      let m = this.mounted.get(key)
      if (!m) {
        m = { el: this.figureEl(figure), figure }
        m.el.dataset.entering = ''
        this.layer.append(m.el)
        this.mounted.set(key, m)
        const node = m.el
        this.effects.frame(() => this.effects.frame(() => node.removeAttribute('data-entering')))
      }
      m.figure = figure
      // Out of their conversation: no "…" over them any more.
      if (figure.talk === undefined && m.el.dataset.gesture === 'talk') this.hideBubble(key)
      dressAvatar(m.el.querySelector<HTMLElement>('.body')!, figure)
      m.el.dataset.place = figure.place
      m.el.dataset.role = figure.role
      m.el.tabIndex = 0
      sizeAs(m.el, size)
      m.el.setAttribute('aria-label', [figure.name, figure.number, figure.status].filter(Boolean).join(' · '))
      m.el.style.left = `${at[0] * 100}%`
      m.el.style.top = `${at[1] * 100}%`
    }
    this.layer.querySelectorAll('.more').forEach((n) => n.remove())
    for (const [i, { count, at, size }] of layout.extra.entries()) {
      const more = el('button', 'more', `+${count}`)
      more.type = 'button'
      more.setAttribute('aria-haspopup', 'dialog')
      more.setAttribute('aria-label', `还有 ${count} 名，打开名单`)
      more.dataset.extra = String(i)
      more.addEventListener('click', () => this.openExtra(i, more))
      sizeAs(more, size)
      more.style.left = `${at[0] * 100}%`
      more.style.top = `${at[1] * 100}%`
      this.layer.append(more)
    }
    // The dorm is one stop for the Tab key, or everything after it would be a hundred presses away.
    const dorm = this.inDorm()
    const stop = dorm.find((n) => n === document.activeElement) ?? dorm[0]
    for (const n of dorm) n.tabIndex = n === stop ? 0 : -1
    this.markFound()
  }

  /**
   * Marks the student with `key` on the map, from now on wherever they go (null: no one), and shows their card once;
   * `again` brings them into sight and shows it once more, when they were marked already.
   */
  mark(key: string | null, again = false): void {
    if (this.signal.aborted) return
    if (key !== this.found || again) {
      this.foundShown = false
      this.hideCard()
    }
    this.found = key
    this.markFound()
  }

  /** Whether the student with `key` has an avatar of their own in the view shown, not one folded into a "+N". */
  shows(key: string): boolean {
    return this.layout?.placed.some((p) => p.figure.key === key) ?? false
  }

  private markFound(): void {
    for (const [key, m] of this.mounted) m.el.toggleAttribute('data-found', key === this.found)
    // With no spot of their own (a crowded dorm or playground): the "+N" that holds them.
    const holding = this.found === null ? -1 : (this.layout?.extra.findIndex((x) => x.figures.some((f) => f.key === this.found)) ?? -1)
    this.layer.querySelectorAll<HTMLElement>('.more').forEach((n) => n.toggleAttribute('data-found', holding >= 0 && n.dataset.extra === String(holding)))
    const m = this.found ? this.mounted.get(this.found) : undefined
    if (!m || this.foundShown || this.moving) return
    this.foundShown = true
    // Into sight (a phone scrolls the map sideways), then the card; not over their details when those are open.
    this.ownScrollUntil = Date.now() + 1000
    m.el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: this.reduce.matches ? 'auto' : 'smooth' })
    this.effects.later(() => {
      this.people?.redock()
      if (!this.people?.detailOpen) this.showCard(m.el)
    }, this.reduce.matches ? 0 : 350)
  }

  private inDorm(): HTMLElement[] {
    return [...this.mounted.values()]
      .filter((m) => m.figure.role === 'resident')
      .sort((a, b) => (a.figure.seat ?? 0) - (b.figure.seat ?? 0))
      .map((m) => m.el)
  }

  // Within the dorm, the left and right arrow keys go from one avatar to the next.
  private stepThroughDorm(e: KeyboardEvent): void {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    const dorm = this.inDorm()
    const i = dorm.findIndex((n) => n === e.target)
    if (i < 0) return
    e.preventDefault()
    const next = dorm[(i + step + dorm.length) % dorm.length]
    dorm[i].tabIndex = -1
    next.tabIndex = 0
    next.focus()
  }

  // ---------------------------------------------------------------------------
  // The floating panel.

  private setUpPanel(): void {
    const panel = this.panelEl
    if (!panel) return
    const toggle = panel.querySelector<HTMLButtonElement>('[data-panel-toggle]')
    // Folded or open as the reader left it; the first time, folded on a narrow screen, where it would cover the picture.
    let folded = matchMedia(SMALL_SCREEN).matches
    try {
      const kept = sessionStorage.getItem(PANEL_KEY)
      if (kept) folded = kept === 'folded'
    } catch {
      // No storage: the default above.
    }
    const set = (fold: boolean, keep: boolean) => {
      panel.toggleAttribute('data-folded', fold)
      toggle?.setAttribute('aria-expanded', String(!fold))
      if (!keep) return
      try {
        sessionStorage.setItem(PANEL_KEY, fold ? 'folded' : 'open')
      } catch {
        // Not remembered.
      }
    }
    set(folded, false)
    toggle?.addEventListener('click', () => set(!panel.hasAttribute('data-folded'), true), { signal: this.signal })
  }

  private renderPanel(p: Panel): void {
    const panel = this.panelEl
    if (!panel) return
    const where = panel.querySelector<HTMLElement>('[data-panel-where]')
    this.whereName = p.trail[p.trail.length - 1].name
    if (where) where.textContent = this.whereName
    // Redrawn with each snapshot around the sharing buttons, which stay (with the focus and what they say).
    const top = panel.querySelector<HTMLElement>('[data-panel-head]')
    const rest = panel.querySelector<HTMLElement>('[data-panel-rest]')
    if (!top || !rest) return

    const trail = el('nav', 'trail')
    trail.setAttribute('aria-label', '当前位置')
    p.trail.forEach((step, i) => {
      if (i) trail.append(el('span', 'sep', '›'))
      if (i < p.trail.length - 1) {
        const a = el('a', undefined, step.name)
        a.href = step.href
        trail.append(a)
      } else trail.append(el('strong', undefined, step.name))
    })

    // Each part in a block of its own: where and the way back; what is shown; what there is to see here (and the pages);
    // the places to go.
    const head = el('div', 'block where-block')
    head.append(trail)
    // The way back up is a button of its own on the map, not in the panel, which may be folded.
    const back = this.root.closest('[data-live-frame]')?.querySelector<HTMLAnchorElement>('[data-map-back]')
    if (back) {
      back.hidden = !p.back
      if (p.back) {
        back.href = p.back.href
        back.querySelector('[data-map-back-name]')!.textContent = `返回${p.back.name}`
      }
    }
    const info = el('div', 'block info-card')
    info.append(...p.info.map((line, i) => el('p', i ? 'info more' : 'info', line)))
    const parts: Node[] = [info]
    if (p.here) {
      const here = this.linkList(p.here.title, p.here.count, p.here.links, 'here')
      if (p.pager) here.append(this.pager(p.pager))
      parts.push(here)
    }
    parts.push(this.linkList('去别处', '', p.places, 'places'))
    top.replaceChildren(head)
    rest.replaceChildren(...parts)
    const share = panel.querySelector<HTMLElement>('[data-live-share]')
    if (share) share.hidden = false
  }

  private pager(p: NonNullable<Panel['pager']>): HTMLElement {
    const nav = el('nav', 'pager')
    nav.setAttribute('aria-label', '翻页')
    // A page there is not: the same button, not usable, and out of the way of screen readers.
    const step = (href: string | null, text: string, label: string) => {
      const a = button({ variant: 'secondary', size: 'sm', iconOnly: true, label: text, href: href ?? '', ariaLabel: label, disabled: !href })
      if (!href) a.setAttribute('aria-hidden', 'true')
      return a
    }
    nav.append(step(p.prev, '‹', '上一页'), el('span', 'page', `${p.page} / ${p.pages}`), step(p.next, '›', '下一页'))
    return nav
  }

  private linkList(title: string, count: string, links: Panel['places'], className: string): HTMLElement {
    const box = el('section', `block links ${className}`)
    const h = el('h3')
    h.append(el('span', undefined, title))
    if (count) h.append(el('span', 'count', count))
    box.append(h)
    const ul = el('ul')
    for (const l of links) {
      const li = el('li')
      const a = el('a')
      a.href = l.href
      if (l.current) a.setAttribute('aria-current', 'true')
      a.append(el('span', 'name', l.name))
      // The places' counts stand out; a building's rooms', quieter.
      if (l.tag) a.append(badge(l.tag, { tone: className === 'places' ? 'num' : 'quiet', size: 'sm', className: 'tag' }))
      li.append(a)
      ul.append(li)
    }
    box.append(ul)
    return box
  }

  // ---------------------------------------------------------------------------
  // Avatars.

  private figureEl(f: Figure): HTMLElement {
    const node = el('button', 'figure')
    node.type = 'button'
    node.dataset.kind = f.kind
    // Each avatar bobs at its own pace.
    node.style.setProperty('--bob-delay', `${-Math.random() * 3}s`)
    node.style.setProperty('--bob-time', `${2.4 + Math.random() * 1.6}s`)
    const body = avatarBody(f)
    body.classList.add('body')
    node.append(body)
    node.addEventListener('click', () => {
      this.showCard(node)
      const m = [...this.mounted.values()].find((x) => x.el === node)
      if (m) void this.people?.open(m.figure)
    })
    node.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && this.showCard(node))
    node.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.hideCard())
    node.addEventListener('focus', () => this.showCard(node))
    node.addEventListener('blur', () => this.hideCard())
    return node
  }

  private showCard(node: HTMLElement): void {
    const m = [...this.mounted.values()].find((x) => x.el === node)
    if (!m) return
    const f = m.figure
    this.cardFigure = f
    this.popover.replaceChildren()
    const head = el('p', 'who')
    head.append(document.createTextNode(f.name))
    if (f.number) head.append(' ', el('code', undefined, f.number))
    this.popover.append(head, el('p', 'what', f.status))
    // Placed by where the avatar is on screen, which a zoom or drag has moved from its spot on the picture, and kept
    // inside what shows of the map (a phone scrolls it sideways; the screen may end before it does).
    this.popover.hidden = false
    const r = node.getBoundingClientRect()
    const map = this.root.getBoundingClientRect()
    const win = (this.scroller ?? this.root).getBoundingClientRect()
    const bounds = {
      left: Math.max(win.left, 0) - map.left,
      right: Math.min(win.right, document.documentElement.clientWidth) - map.left,
      top: win.top - map.top,
      bottom: win.bottom - map.top,
    }
    const at = placeCard(r.left + r.width / 2 - map.left, r.top + r.height / 2 - map.top, { width: this.popover.offsetWidth, height: this.popover.offsetHeight }, bounds)
    this.popover.style.left = `${at.left}px`
    this.popover.style.top = `${at.top}px`
  }

  private hideCard(): void {
    this.popover.hidden = true
    this.popover.replaceChildren()
    this.cardFigure = undefined
  }

  /** What the details' "去他所在的地方" does: the search's way to a student (live-mount.ts). */
  set onGoToStudent(go: (f: Figure) => void) {
    if (this.people) this.people.goToStudent = go
  }

  /** A student picked in the search: their details open for a signed-in parent; nothing is said to anyone else. */
  showDetail(f: Figure): void {
    void this.people?.open(f, true)
  }

  /** A small round avatar for a list, in the figure's picture and colours. */
  avatarOf(f: Figure): HTMLElement {
    const node = avatarBody(f)
    node.classList.add('avatar')
    return node
  }

  // The dorm's list: everyone in it, by name or not.
  private openDorm(opener: HTMLElement): void {
    this.people?.openList(() => {
      if (!this.scene) return null
      const figures = this.scene.figures.filter((f) => f.place === 'dorm')
      return { title: `${placeNames.dorm} · ${figures.length} 名`, figures }
    }, opener)
  }

  // The playground's list, open while the address says so (#playground): the reader closing it goes back to the campus.
  private showPlayground(view: View): void {
    const want = view.kind === 'campus' && view.list === 'playground'
    if (want === this.playgroundOpen) return
    this.playgroundOpen = want
    if (!want) return this.people?.closeList()
    const opener = this.labelLayer.querySelector<HTMLElement>('[data-place="playground"]')
    this.people?.openList(
      () => {
        if (!this.scene) return null
        const figures = this.scene.figures.filter((f) => f.place === 'playground')
        const title = this.scene.playgroundKnown ? `${placeNames.playground} · ${figures.length} 名` : `${placeNames.playground} · ${placeSummary(this.scene, 'playground')}`
        return { title, figures, link: PLAYGROUND_LINK, ...(this.scene.playgroundKnown ? {} : { empty: '暂时看不到谁在操场上。' }) }
      },
      opener,
      () => {
        this.playgroundOpen = false
        const v = this.currentView
        if (v.kind === 'campus' && v.list === 'playground') this.navigate?.('#')
      },
    )
  }

  // The list of those in the `i`th "+N" of the view shown; it closes when that "+N" is gone.
  private openExtra(i: number, opener: HTMLElement): void {
    const shown = shownKey(this.currentView)
    this.people?.openList(() => {
      const extra = this.layout && shownKey(this.layout.view) === shown ? this.layout.extra[i] : undefined
      if (!extra) return null
      // On the campus the "+N" is in one place; inside, it is in the room shown.
      const first = extra.figures[0]?.place
      const where = this.layout?.view.kind === 'campus' && first ? placeNames[IN_CLUB_CENTRE.includes(first) ? 'club' : first] : this.whereName
      // The playground is open ground, and its list leads to its matches.
      if (first === 'playground' && this.layout?.view.kind === 'campus') return { title: `${where}上另外 ${extra.count} 名`, figures: extra.figures, link: PLAYGROUND_LINK }
      return { title: `${where}里另外 ${extra.count} 名`, figures: extra.figures }
    }, opener)
  }

  // Every couple of seconds a few avatars move a little: on the campus they take a small step; in a classroom someone
  // raises a hand or has a "…" over their head; in the library a bulb lights up over a reader, a bubble over a writer;
  // in the art club a palette over someone; at a table someone leans in as if playing a card, and up close a card
  // flies to the middle. Off when the reader asks for reduced motion.
  private startFidgeting(): void {
    if (this.fidget !== undefined || this.reduce.matches) return
    this.fidget = window.setInterval(() => {
      if (document.hidden || !this.layout) return
      // Not one whose character from the poetry room is still in the air: one at a time over each head.
      const all = [...this.mounted.values()].filter((m) => m.figure.kind !== 'teacher' && m.figure.role !== 'resident' && !this.popping.has(m.el))
      const view = this.layout.view.kind
      // In the poetry room, the library and the art room more of them move: there is little else to see there. Each at
      // most once a round.
      for (const m of pickSome(all, Math.ceil(all.length / (view === 'poetry' || view === 'library' || view === 'art' ? 3 : 6)))) {
        if (m.figure.role === 'jielong' || m.figure.role === 'poemle') {
          this.popWord(m)
        } else if (view === 'library' && (m.figure.role === 'reading' || m.figure.role === 'wall')) {
          // A light bulb comes on over a reader; a speech bubble, with nothing in it, over one at the message wall.
          m.el.dataset.gesture = m.figure.role === 'reading' ? 'bulb' : 'bubble'
          this.effects.later(() => m.el.removeAttribute('data-gesture'), 1500)
        } else if (view === 'art' && m.figure.role === 'art') {
          // A palette over one in the art room: drawing or guessing, the school does not say which.
          m.el.dataset.gesture = 'palette'
          this.effects.later(() => m.el.removeAttribute('data-gesture'), 1500)
        } else if (view === 'building') {
          m.el.dataset.gesture = Math.random() < 0.5 ? 'hand' : 'dots'
          this.effects.later(() => m.el.removeAttribute('data-gesture'), 1500)
        } else if (m.figure.role === 'seated' && m.figure.status.includes('在打')) {
          m.el.dataset.play = ''
          this.effects.later(() => m.el.removeAttribute('data-play'), 700)
        } else if (view === 'campus') {
          m.el.style.setProperty('--dx', `${(Math.random() - 0.5) * 0.9}rem`)
          m.el.style.setProperty('--dy', `${(Math.random() - 0.5) * 0.5}rem`)
        }
      }
      this.tossCard()
    }, 1600)
  }

  // A "…" over one talking on the plaza, for `ms`: the same white bubble as in a classroom, staying longer.
  private showBubble(key: string, ms: number): void {
    const m = this.mounted.get(key)
    if (!m || m.figure.talk === undefined) return
    this.effects.cancel(this.bubbleEnds.get(m.el))
    // Started afresh, even over the same one twice running.
    m.el.removeAttribute('data-gesture')
    void m.el.offsetWidth
    m.el.style.setProperty('--gesture-ms', `${ms}ms`)
    m.el.dataset.gesture = 'talk'
    this.bubbleEnds.set(
      m.el,
      this.effects.later(() => this.hideBubble(key), ms),
    )
  }

  private hideBubble(key: string): void {
    const m = this.mounted.get(key)
    if (!m || m.el.dataset.gesture !== 'talk') return
    this.effects.cancel(this.bubbleEnds.get(m.el))
    m.el.removeAttribute('data-gesture')
  }

  // In the poetry room a character rises from a student and fades: brushed in ink at the desk, on a 诗乐 tile (right,
  // in the line, not in it) before the blackboard. Made up, as the other movements: it is not what they wrote.
  private popWord(m: Mounted): void {
    const word = el('span', 'pop', POEM_CHARS[Math.floor(Math.random() * POEM_CHARS.length)])
    word.setAttribute('aria-hidden', 'true')
    if (m.figure.role === 'poemle') word.dataset.tile = TILES[Math.floor(Math.random() * TILES.length)]
    word.style.left = m.el.style.left
    word.style.top = m.el.style.top
    word.style.setProperty('--drift', `${(Math.random() - 0.5) * 2}rem`)
    this.layer.append(word)
    this.popping.add(m.el)
    this.effects.later(() => {
      word.remove()
      this.popping.delete(m.el)
    }, POP_MS)
  }

  // Up close at a table in play: a card back flies from the next seat to the pile, round the table.
  private tossCard(): void {
    const layout = this.layout
    if (!layout || layout.view.kind !== 'table' || !layout.pile || !layout.playing.length) return
    const from = layout.playing[this.tossAt++ % layout.playing.length]
    const card = el('span', 'toss')
    card.setAttribute('aria-hidden', 'true')
    card.style.left = `${from[0] * 100}%`
    card.style.top = `${from[1] * 100}%`
    this.layer.append(card)
    const pile = layout.pile
    this.effects.frame(() =>
      this.effects.frame(() => {
        card.style.left = `${pile[0] * 100}%`
        card.style.top = `${pile[1] * 100}%`
        card.dataset.landed = ''
      }),
    )
    this.effects.later(() => card.remove(), 1500)
  }
}
