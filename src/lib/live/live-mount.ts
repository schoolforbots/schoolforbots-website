import { waitFor } from './effects'
import { summarize, type Summary } from './summary'
import { mountChannels } from './channels'
import { mountTimeline } from './timeline'
import { placeNames, type Figure, type Scene } from './live'
import type { LiveMap } from './map'
import { mountCampusStage } from './stage'
import { findStudent, parseStudentNumber, searchStudents, viewOf } from './find'
import { hashOf, parseHash } from './rooms'
import { skeletonWord } from '../ui/skeleton'
import { setButtonBusy } from '../ui/button'
import { mountClubReads, renderClubCounts, renderDoudizhu } from './clubs'
import { copyText, deliverPicture, flashLabel, shotFileName, stampLine } from './share'
import { drawStage } from './snapshot'
import { listHeight } from './fit'

/** What the search's placeholder says is read, before the first snapshot. */
const FIND_WHAT = '校园里的情况'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

// Looking a student up by name or number, in the search over the map's top right.

/**
 * Sets up the search and returns what to do with each snapshot: say again where the student is, and go after them when
 * they move, as long as the reader is still on the view the search took them to. As one types, the named students whose
 * name or number matches drop down under the box. The number of the one picked is kept in the address (?student=12),
 * so a search can be shared and survives a reload.
 */
interface Find {
  /** A new snapshot. */
  update: (scene: Scene) => Promise<void>
  /** Takes the map to `f` and marks them, as picking them in the search does (their details stay as they are). */
  goToStudent: (f: Figure) => void
}

function setUpFind(root: HTMLElement, map: LiveMap, goTo: (href: string) => Promise<void>, signal: AbortSignal): Find {
  const box = root.querySelector<HTMLElement>('[data-live-find]')
  const input = box?.querySelector('input')
  const list = box?.querySelector<HTMLElement>('[data-find-list]') ?? null
  const clear = box?.querySelector<HTMLButtonElement>('[data-find-clear]') ?? null
  const out = root.querySelector<HTMLElement>('[data-live-find-result]')
  let id: number | null = null
  // Only a label we supplied follows the public identity. Never rewrite a typed search.
  let autoLabel = false
  let scene: Scene | null = null
  /** The view the search went to, while the reader stays on it; null once they go elsewhere. */
  let following: string | null = null

  const keep = (n: number | null) => {
    const url = new URL(location.href)
    if (n === null) url.searchParams.delete('student')
    else url.searchParams.set('student', String(n))
    history.replaceState(history.state, '', url)
  }

  let revision = 0
  const update = async (move: boolean, again = false) => {
    const current = ++revision
    if (!out) return
    if (id === null) {
      map.mark(null)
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
    if (input && autoLabel) {
      const value = found.figure ? label(found.figure) : String(id)
      if (input.value !== value) input.value = value
    }
    // Where they are first, then the mark: marked on the way, their card would come up in the view being left.
    if (found.figure) {
      const href = hashOf(viewOf(found.figure))
      const here = location.hash || '#'
      if (following !== here) following = null
      if (move || (following !== null && href !== here)) {
        following = href
        await goTo(href)
        if (signal.aborted || current !== revision) return
      }
    }
    map.mark(found.figure?.key ?? null, again)
    // With no avatar of their own: in the "+N" of a crowded dorm or playground on the campus, or of the room they are in
    // (the art club's stools, the library's chairs), when that room is the one shown.
    const f = found.figure
    const folded = f !== null && (f.place === 'dorm' || f.place === 'playground' || hashOf(map.currentView) === hashOf(viewOf(f))) && !map.shows(f.key)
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
    matches = []
    list.replaceChildren()
    input.setAttribute('aria-expanded', 'false')
    setActive(-1)
  }

  // Over an open keyboard on a phone, the matches end where the screen does (visualViewport), not under the keyboard.
  const fitList = () => {
    const vv = window.visualViewport
    if (!list || list.hidden) return
    list.style.maxHeight = ''
    if (!vv) return
    const usual = list.getBoundingClientRect().height
    const top = list.getBoundingClientRect().top
    const most = listHeight(top, vv.offsetTop + vv.height, Number.parseFloat(getComputedStyle(list).maxHeight) || usual)
    list.style.maxHeight = `${most}px`
  }
  window.visualViewport?.addEventListener('resize', fitList, { signal })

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
        li.append(map.avatarOf(f), who, el('span', 'what', f.place === 'dorm' ? '在宿舍楼' : f.status))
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
    fitList()
  }

  // A student picked: the map goes where they are and marks them; a signed-in parent sees their details.
  const pick = (f: Figure) => {
    if (signal.aborted || !input || !f.number) return
    autoLabel = true
    clear?.toggleAttribute('hidden', false)
    closeList()
    id = Number(f.number.slice(1))
    keep(id)
    void update(true)
    map.showDetail(f)
  }

  const reset = () => {
    autoLabel = false
    id = null
    keep(null)
    void update(false)
  }

  // ---- A phone: the search folds to a button beside the places' panel and opens under it (CampusStage.astro).
  const side = root.querySelector<HTMLElement>('[data-live-side]')
  const opener = root.querySelector<HTMLElement>('[data-find-open]')
  /** Whether the search is folded to its button: on a phone, where that button shows. */
  const folds = () => !!opener && opener.offsetParent !== null
  let pressingOpener = false
  const setOpen = (open: boolean) => {
    side?.toggleAttribute('data-find-open', open)
    opener?.setAttribute('aria-expanded', String(open))
  }
  opener?.addEventListener('pointerdown', () => (pressingOpener = true), { signal })
  opener?.addEventListener('click', () => {
    pressingOpener = false
    const open = !side?.hasAttribute('data-find-open')
    setOpen(open)
    if (open) input?.focus()
  }, { signal })
  // Left empty, it folds again when the focus goes elsewhere.
  input?.addEventListener('blur', () =>
    void waitFor(signal, 0).then(() => {
      if (signal.aborted || pressingOpener || !folds() || input.value || id !== null) return
      if (side?.contains(document.activeElement)) return
      setOpen(false)
    }),
    { signal },
  )

  input?.addEventListener('input', () => {
    clear?.toggleAttribute('hidden', !input.value)
    // Typing again lets go of the one picked.
    if (id !== null) reset()
    showMatches()
  }, { signal })
  input?.addEventListener('focus', () => {
    if (input.value && id === null) showMatches()
  }, { signal })
  input?.addEventListener('blur', closeList, { signal })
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
    } else if (e.key === 'Escape' && folds()) {
      e.preventDefault()
      setOpen(false)
      opener?.focus()
    }
  }, { signal })
  clear?.addEventListener('click', () => {
    if (!input) return
    input.value = ''
    clear.hidden = true
    closeList()
    reset()
    input.focus()
  }, { signal })

  const asked = new URL(location.href).searchParams.get('student')
  if (asked && input) {
    id = parseStudentNumber(asked)
    autoLabel = id !== null
    input.value = asked
    clear?.toggleAttribute('hidden', false)
  }

  let first = true
  const goToStudent = (f: Figure) => {
    if (!f.number) return
    autoLabel = true
    clear?.toggleAttribute('hidden', false)
    closeList()
    id = Number(f.number.slice(1))
    keep(id)
    void update(true, true)
  }
  const onScene = async (next: Scene) => {
    scene = next
    // Only the first snapshot may initiate navigation from a shared search.
    const move = first && id !== null
    first = false
    await update(move)
    if (signal.aborted) return
    // The matches open keep up with the snapshots.
    if (list && !list.hidden && document.activeElement === input) {
      const keepActive = active
      showMatches()
      if (keepActive < matches.length) setActive(keepActive)
    }
  }
  return { update: onScene, goToStudent }
}

/** The way to share the view, in the places' panel: its address copied, and a picture of it (share.ts, snapshot.ts). */
function setUpShare(root: HTMLElement, map: LiveMap, signal: AbortSignal): void {
  const row = root.querySelector<HTMLElement>('[data-live-share]')
  const said = row?.querySelector<HTMLElement>('[data-share-said]') ?? null
  const copy = row?.querySelector<HTMLElement>('[data-share-copy]')
  const shot = row?.querySelector<HTMLElement>('[data-share-shot]')
  copy?.addEventListener('click', async () => {
    const ok = await copyText(location.href)
    if (signal.aborted) return
    flashLabel(copy, ok ? '已复制' : '复制失败', said)
  }, { signal })
  shot?.addEventListener('click', async () => {
    if (shot.hasAttribute('data-busy')) return
    setButtonBusy(shot, true)
    try {
      // Not halfway between two views.
      for (let i = 0; map.busy && !signal.aborted && i < 40; i++) await waitFor(signal, 100)
      if (signal.aborted) return
      const now = new Date()
      const blob = await drawStage(map.stageEl, stampLine(map.placeName, now))
      if (signal.aborted) return
      await deliverPicture(blob, shotFileName(map.currentView, now))
    } catch {
      if (signal.aborted) return
      setButtonBusy(shot, false)
      flashLabel(shot, '截图失败', said)
      return
    }
    if (!signal.aborted) setButtonBusy(shot, false)
  }, { signal })
}

export function mountLivePage(): () => void {
  const root = document.querySelector<HTMLElement>('[data-live-page]')
  const frame = root?.querySelector<HTMLElement>('[data-live-frame]')
  if (!root || !frame) return () => {}

  const initial = parseHash(location.hash)
  let latest: { scene: Scene; summary: Summary } | undefined
  let checkArtDay: ReturnType<typeof mountClubReads>
  const { map, signal, dispose } = mountCampusStage(frame, {
    initial,
    navigate: goTo,
    onScene(scene) {
      void find.update(scene)
      latest = { scene, summary: summarize(scene, Date.now()) }
      refreshChannels()
      renderDoudizhu(root, scene)
      renderClubCounts(root, scene)
      checkArtDay?.(scene.generatedAt ? Date.parse(scene.generatedAt) : null)
    },
  })
  const renderChannels = mountChannels(root, goTo, signal)
  function refreshChannels() {
    if (latest) renderChannels(latest.scene, latest.summary, location.hash)
  }
  // Only manual navigation changes the address. Back and forward restore the view without adding history.
  function goTo(href: string): Promise<void> {
    if (signal.aborted) return Promise.resolve()
    if (href !== (location.hash || '#')) history.pushState(null, '', href === '#' ? location.pathname + location.search : href)
    refreshChannels()
    return map.go(parseHash(href))
  }
  if (hashOf(initial) !== '#' && window.scrollY === 0) {
    root.querySelector<HTMLElement>('[data-live-bar]')?.scrollIntoView({ block: 'start' })
  }
  window.addEventListener('popstate', () => {
    refreshChannels()
    void map.go(parseHash(location.hash))
  }, { signal })
  // Club links and the way back from a recap share the same live map and navigation.
  root.addEventListener('click', (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-map-go]')
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    void goTo(a.getAttribute('href') ?? '#')
    if (a.hasAttribute('data-story-back')) root.querySelector<HTMLElement>('[data-live-bar] h2')?.focus({ preventScroll: true })
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    root.querySelector<HTMLElement>('[data-live-bar]')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
  }, { signal })

  const find = setUpFind(frame, map, goTo, signal)
  map.onGoToStudent = find.goToStudent
  setUpShare(frame, map, signal)
  const timeline = root.querySelector<HTMLElement>('[data-live-timeline]')
  if (timeline) mountTimeline(timeline, signal)
  checkArtDay = mountClubReads(root, signal)
  return dispose
}
