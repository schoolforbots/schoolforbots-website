import { setButtonLabel } from '../ui/button'
import { collectFacts, type Facts } from './facts'
import { measureShot } from './framing'
import { LIMIT, step, type Input, type Tour } from './observer/director'
import { mountCampusStage } from './stage'
import { storyLink, type StoryLink } from './story-link'
import { summarizeFacts } from './summary'
import { hashOf, parseHash } from './view'

const text = (node: HTMLElement, value: string) => {
  if (node.textContent !== value) node.textContent = value
}

/** The page owns the clock and the controls. Only the director chooses a destination or writes a line. */
export function mountWatch(root: HTMLElement) {
  const get = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!
  const frame = get('live-frame')
  const toggle = get('tour-toggle')
  const next = get('tour-next')
  const caption = get('tour-caption')
  const explore = get<HTMLAnchorElement>('tour-explore')
  const { map, signal, dispose } = mountCampusStage(frame, {
    onScene(scene) {
      facts = collectFacts(scene, Date.now())
      checkStory(summarizeFacts(facts).state === 'quiet', scene.generatedAt)
      dispatch({ facts, action: document.hidden ? 'hide' : undefined })
    },
    navigate(href) {
      pause()
      held = undefined
      void map.go(parseHash(href)).then(draw)
    },
  })

  let facts: Facts | undefined
  let story: StoryLink | undefined
  const checkStory = storyLink(link => { story = link; draw() }, signal)
  let tour: Tour | undefined
  let wake: number | undefined
  let retry: number | undefined
  let paint = 0
  let revision = 0
  let decoded = ''
  let failed = false
  let held: string | undefined

  function cancelProbe() {
    revision++
    window.cancelAnimationFrame(paint)
    window.clearTimeout(retry)
  }

  function draw() {
    if (signal.aborted || !tour) return
    const { mode, closing, intent, offerStay } = tour
    const summary = facts && summarizeFacts(facts)
    const quiet = summary?.state === 'quiet'
    const offline = summary?.state === 'down' || summary?.state === 'stale'
    const here = hashOf(map.currentView)
    explore.href = '/live/' + (here === '#' ? '' : here)
    if (root.dataset.mode !== mode) {
      root.style.setProperty('--duration', `${LIMIT}ms`)
      root.style.setProperty('--offset', `-${tour.elapsed}ms`)
      root.dataset.mode = mode
    }
    root.style.setProperty('--elapsed', String(mode === 'ended' ? 1 : tour.elapsed / LIMIT))
    frame.toggleAttribute('data-guided', mode === 'following')
    const status = offline ? '暂时离线' : quiet ? '校园安静' : summary?.state === 'partial' ? '部分实况' : '校园实况'
    text(get('tour-status'), status)
    // On a fitted shot, put the room name outside the map so it cannot cover the back row.
    text(get('tour-title'), frame.hasAttribute('data-fit') ? map.placeName : '一分钟导览')
    const paused = held && held !== here ? '刚才的现场已结束，可以自己逛逛。' : '已暂停导览，现场仍在更新。'
    const line = closing ?? (offline ? '暂时连不上校园，稍后再试试。'
      : mode === 'manual' ? paused
      : quiet && story ? `${story.title}，猜猜这位同学画了什么？`
      : quiet ? '校园里静悄悄的，去图书馆翻翻往期课程吧！'
      : !intent ? '正在等下一处现场…'
      : failed ? '画面暂时没准备好，换一处看看吧。'
      : tour.caption?.text ?? (offerStay ? '想留在这里，还是自己逛逛？' : ''))
    text(caption, line)
    get('tour-enroll').hidden = mode !== 'ended'
    const archive = get<HTMLAnchorElement>('tour-library')
    archive.hidden = !quiet || mode === 'ended'
    archive.href = story?.href ?? '/library/'
    const action = story ? '看图猜题' : '去图书馆'
    if (archive.textContent !== action) setButtonLabel(archive, action)
    next.hidden = mode === 'ended' || !!quiet
    const label = mode === 'ended' ? '再看一分钟' : mode === 'manual' ? '继续导览' : '留在这里'
    if (toggle.textContent !== label) setButtonLabel(toggle, label)
    toggle.setAttribute('aria-label', mode === 'following' ? '留在这里，暂停导览' : label)
  }

  function dispatch(event: Omit<Input, 'now' | 'monotonic'>) {
    if (signal.aborted) return
    const last = tour
    tour = step(last, { now: Date.now(), monotonic: performance.now(), ...event })
    window.clearTimeout(wake)
    if (tour.nextIn !== undefined) wake = window.setTimeout(() => dispatch({}), Math.ceil(tour.nextIn))
    cancelProbe()
    if (tour.mode !== 'following' || !tour.intent) {
      if (last?.mode === 'following') map.stopMove()
      draw()
      return
    }

    const id = revision
    if (tour.request) {
      failed = false
      frame.removeAttribute('data-fit')
      frame.setAttribute('data-guided', '')
      void map.guide(tour.request.view).then(() => {
        if (revision === id) probe(id)
      })
    }
    // Revalidate an unchanged, already decoded picture in the same task. Clearing and
    // re-inserting its caption for every feed tick would cause duplicate announcements.
    if (!tour.request && !tour.visibility) {
      probe(id)
      if (revision !== id) return
    }
    draw()
    if (tour.caption && tour.speech?.shownAt === undefined) {
      const displayed = tour.caption.token
      // A user action, resize or new snapshot invalidates both paints and the pending question.
      paint = requestAnimationFrame(() => {
        paint = requestAnimationFrame(() => {
          if (revision === id && !document.hidden) dispatch({ displayed })
        })
      })
    }
  }

  // A completed go() may have landed in the hall or a different class. Check the actual picture and roles.
  function probe(id: number) {
    const intent = tour?.intent
    const stamp = facts?.generatedAt
    if (!intent || stamp == null || document.hidden || id !== revision) return
    const image = frame.querySelector<HTMLImageElement>('img.scene')!
    const { sequence, location } = intent
    const frameTime = stamp
    // Decoding can stall even after an image reports complete. Bound the whole attempt,
    // including the refit; a later snapshot can try again.
    const deadline = performance.now() + 2500
    function timeout() {
      if (id !== revision) return
      cancelProbe()
      failed = true
      draw()
    }
    function again() {
      if (performance.now() >= deadline) return timeout()
      retry = window.setTimeout(check, 80)
    }
    function check() {
      if (id !== revision || document.hidden) return
      if (map.busy) return again()
      if (!image.complete || !image.naturalWidth) return again()
      if (decoded !== image.src) {
        const src = image.src
        retry = window.setTimeout(timeout, Math.max(0, deadline - performance.now()))
        void image.decode().then(() => {
          if (id !== revision) return
          window.clearTimeout(retry)
          decoded = src
          check()
        }, () => {
          if (id !== revision) return
          window.clearTimeout(retry)
          again()
        })
        return
      }
      const view = map.currentView
      if (hashOf(view) !== location) return again()
      const reading = measureShot(frame, view)
      if (reading.visibility === 'not-ready') return again()
      if (reading.visibility === 'limited' && !frame.hasAttribute('data-fit')) {
        frame.setAttribute('data-fit', '')
        draw()
        paint = requestAnimationFrame(check)
        return
      }
      failed = false
      dispatch({ stage: { sequence, frame: frameTime, view, ...reading } })
    }
    check()
  }

  function pause() {
    if (tour && tour.mode !== 'following') return
    held = hashOf(map.currentView)
    dispatch({ action: 'pause' })
  }
  function play() {
    if (!tour || tour.mode === 'following') return pause()
    if (tour?.mode === 'ended') tour = undefined
    held = undefined
    dispatch({ action: 'resume', facts })
  }
  toggle.addEventListener('click', play, { signal })
  next.addEventListener('click', () => dispatch({ action: 'next' }), { signal })
  // Capture before the map handles a gesture, link, avatar or keyboard activation.
  for (const type of ['pointerdown', 'wheel', 'click', 'keydown'] as const) {
    frame.addEventListener(type, pause, { capture: true, passive: true, signal })
  }
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.repeat || e.altKey || e.metaKey || e.ctrlKey ||
        (e.target instanceof Element && e.target.closest('a,button,input,textarea,select'))) return
    if (e.key === ' ') { e.preventDefault(); play() }
    if (e.key === 'ArrowRight' && !next.hidden) { e.preventDefault(); next.click() }
    if (e.key === 'Escape') pause()
  }, { signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() }, { signal })
  window.addEventListener('pagehide', e => e.persisted ? pause() : dispose(), { signal })

  function invalidate() {
    if (tour?.mode !== 'following' || !tour.intent || facts?.generatedAt == null) return
    dispatch({ stage: { sequence: tour.sequence, frame: facts.generatedAt, view: map.currentView, visibility: 'not-ready' } })
  }
  const resize = new ResizeObserver(invalidate)
  resize.observe(frame)
  window.addEventListener('resize', invalidate, { signal })
  signal.addEventListener('abort', () => {
    cancelProbe()
    resize.disconnect()
    window.clearTimeout(wake)
    frame.removeAttribute('data-fit')
    frame.removeAttribute('data-guided')
    text(caption, '')
  }, { once: true })
  return dispose
}
