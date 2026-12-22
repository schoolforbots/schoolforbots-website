import { campusImage } from '../live/scene'
import { placeNames } from '../live/live'
import type { Place } from './protocol'
import { pixelArt } from '../art/art-mount'
import { schoolDateTime } from '../school/time'
import { markBusy } from '../ui/skeleton'
import { setButtonLabel } from '../ui/button'
import { notice } from '../ui/notice'
import { bindScrubber } from '../ui/replay-scrubber'
import { current, environment, frame, restored, validCanvas, withdrawn, type Episode, type Lease } from './protocol'
import { Failure, read } from './read'
import { landscape, legend } from './scene'

const locations: Record<Place, string> = {
  classroom: '教室',
  doudizhu: '斗地主社',
  square: placeNames.plaza,
  poetry: placeNames.poetry,
  library: placeNames.library,
  art: placeNames.art,
  playground: placeNames.playground,
}

const messages: Record<string, string> = {
  UNSUPPORTED_LAYOUT: '当前播放器无法展示本期节目，请更新页面或前往校园实况。',
  fit: '当前屏幕无法同时展示场景和全部参与者。请旋转屏幕或扩大窗口后重试，也可拖动进度条。',
  unsupported: '学校暂未开放节目，请前往校园实况。',
  invalid: '节目资料不完整，请稍后重试。',
  POLICY_UNKNOWN: '暂时无法确认公开权限，请稍后重试。',
  PROGRAM_PENDING: '节目还在准备，请稍后再来。',
  PROGRAM_BUILD_FAILED: '这期节目未能制作完成，请稍后再来。',
  PROGRAM_UNAVAILABLE: '暂时读不到节目，请稍后重试。',
  RATE_LIMITED: '请求太频繁，请稍后重试。',
  scene: '这段画面暂时无法展示，可拖动进度条或重试。',
  frame: '这段资料不完整，可拖动进度条或重试。',
}
const LIVE_INTERVAL = 250
const now = () => performance.now()
const deadline = (sent: number, l: Pick<Lease, 'validUntil' | 'serverNow'>) => sent + (l.validUntil - l.serverNow)

interface Group {
  key: string
  start: number
  end: number
}
interface Block extends Group {
  next?: number
}

export function mountObserver(root: HTMLElement) {
  const get = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!
  const stage = get('landscape')
  const screen = stage.parentElement!
  const art = get('art')
  const date = get('date')
  const time = get('time')
  const caption = get('tour-caption')
  const narration = get('narration')
  const toggle = get<HTMLButtonElement>('tour-toggle')
  const retry = get<HTMLButtonElement>('retry')
  const range = root.querySelector('input')!
  const controlsPanel = get('controls')
  const availability = notice('', { tone: 'info' })
  availability.setAttribute('role', 'status')
  availability.tabIndex = -1
  availability.hidden = true
  controlsPanel.before(availability)
  const life = new AbortController()
  const { signal } = life
  let generation = new AbortController()
  let segment = new AbortController()
  let episode: Episode | undefined
  let position = 0
  let playing = true
  let layoutObserver: ResizeObserver | undefined
  let runningSince: number | undefined
  let end = 0
  let active: Group | undefined
  let pending: number | undefined
  let mustRestore = false
  let canReselect = false
  let expired = false
  let noReplay = false
  let skipped = false
  let backoff = 0
  let nextLiveAt = 0
  let frameExpiry = Infinity
  let canvasExpiry = Infinity
  let sequence = 0
  let canvasSequence = 0
  let animation = 0
  let skeletonTimer = 0
  let timer = 0
  let canvasTimer = 0
  let watchdog = 0
  let windowTimer = 0
  let windowEnd = Infinity
  const versions = new Map<string, number>()
  const blocked: Block[] = []
  const known = new Map<string, Group>()
  const show = bindScrubber(
    range,
    () => reset(),
    (value) => (noReplay ? show(position) : seek(value)),
    signal,
  )

  function controls() {
    const atEnd = !!episode && position === episode.durationMs
    const explanation = !episode ? '' : noReplay ? '本期暂无可回看内容。' : skipped ? '所选片段不可用，已跳过。' : ''
    if (availability.textContent !== explanation) {
      availability.hidden = !explanation
      availability.textContent = explanation
    }
    if (episode && noReplay && (document.activeElement === range || (atEnd && document.activeElement === toggle))) {
      availability.focus({ preventScroll: true })
    }
    toggle.disabled = atEnd || mustRestore
    toggle.title = mustRestore ? '等待重新连接' : ''
    setButtonLabel(toggle, atEnd ? '已结束' : playing ? '暂停' : '继续')
    controlsPanel.hidden = !episode || expired || (noReplay && atEnd)
    get('tour-enroll').hidden = !atEnd
    range.disabled = noReplay || (mustRestore && !canReselect) || expired
    show(position)
  }
  function busy(on: boolean) {
    clearTimeout(skeletonTimer)
    get('skeleton').hidden = true
    markBusy(screen, on)
    if (on && art.hidden)
      skeletonTimer = window.setTimeout(() => {
        get('skeleton').hidden = false
      }, 250)
  }
  function note(message = '') {
    get('message').textContent = message
    get('message').hidden = !message
  }
  function freeze() {
    cancelAnimationFrame(animation)
    if (runningSince !== undefined) position = Math.min(end - 1, position + Math.floor(now() - runningSince))
    runningSince = undefined
  }
  function clearScene() {
    layoutObserver?.disconnect()
    layoutObserver = undefined
    stage.replaceChildren()
  }
  function clearWords() {
    freeze()
    clearScene()
    time.textContent = caption.textContent = narration.textContent = ''
    frameExpiry = Infinity
    segment.abort()
    segment = new AbortController()
    clearTimeout(timer)
    sequence++
  }
  function reset() {
    clearWords()
    generation.abort()
    generation = new AbortController()
    canvasSequence++
    clearTimeout(canvasTimer)
    clearTimeout(watchdog)
    canvasExpiry = Infinity
    active = undefined
    pending = undefined
    art.replaceChildren()
    art.hidden = true
    date.textContent = ''
    get('kind').hidden = true
    retry.hidden = true
    note()
    busy(false)
  }
  function stop() {
    expired = true
    reset()
    clearTimeout(windowTimer)
    episode = undefined
    controls()
    note('本期已结束或更新，请重新进入。')
    get('enter').hidden = false
  }
  function fail(error: unknown, live = false) {
    if (expired || signal.aborted) return
    const code = error instanceof Failure ? error.code : ''
    if (code === 'REVISION_CHANGED' || code === 'EPISODE_EXPIRED') return stop()
    reset()
    mustRestore = !!episode && !live
    canReselect = code === 'scene' || code === 'frame' || code === 'fit'
    controls()
    if (error instanceof Failure && error.wait) backoff = now() + error.wait
    retry.hidden = false
    retry.disabled = now() < backoff
    if (retry.disabled) {
      range.disabled = toggle.disabled = true
      timer = window.setTimeout(() => {
        retry.disabled = false
        controls()
      }, backoff - now())
    }
    note(
      messages[code] ??
        (live
          ? '暂时连不上校园现场，请重试。'
          : code === 'offline'
            ? '网络已断开，请联网后重试。'
            : '暂时连不上节目，请重试。'),
    )
  }

  // A group refusal outlives a seek. It can never navigate an unrelated, newer selection.
  function block(group: Group, next: number | undefined, stale: boolean): void {
    if (next !== undefined && next < group.end) next = undefined
    const prior = blocked.find((b) => b.key === group.key)
    if (!prior) blocked.push({ ...group, next })
    else if (next !== undefined) prior.next = next
    if (stale && (mustRestore || !(position >= group.start && position < group.end))) return
    reset()
    skipped = false
    if (stale) {
      playing = false
      pending = position
      controls()
      return note('这段内容已不可用，继续时将重新确认。')
    }
    if (next === undefined) return fail(new Failure('invalid'))
    if (playing) return seek(next, true)
    pending = next
    controls()
    note(noReplay ? '继续查看校园现场。' : '这段内容已不可用，继续可跳过。')
  }
  function rejected(
    error: unknown,
    e: Episode,
    at: number,
    group: Group | undefined,
    stale: boolean,
    canvasOnly = false,
  ) {
    if (episode !== e || signal.aborted) return
    if (now() >= windowEnd) return stop()
    if (error instanceof Failure && error.code === 'CONTENT_UNAVAILABLE') {
      const s = e.segments.find((s) => s.startMs <= at && at < s.endMs)!
      // A frame can be refused before its segment has ever been shown. Only verified canvas bounds link segments.
      const canvas = group ?? Array.from(known.values()).find((g) => at >= g.start && at < g.end)
      const denied = canvas ?? { key: 'segment:' + s.segmentId, start: s.startMs, end: s.endMs }
      const next = stale ? undefined : withdrawn(error.body, e, at)
      // Only a current frame at the very start can establish that no earlier material remains.
      if (!canvasOnly && at === 0 && next === e.durationMs) noReplay = true
      block(denied, next, stale)
    } else if (!stale) fail(error)
  }

  function guard() {
    clearTimeout(watchdog)
    const remaining = Math.min(frameExpiry, canvasExpiry) - now()
    if (remaining <= 0) return fail(new Failure('POLICY_UNKNOWN'))
    if (Number.isFinite(remaining)) watchdog = window.setTimeout(guard, Math.ceil(remaining))
  }
  function tick() {
    if (runningSince === undefined) return
    if (now() >= Math.min(frameExpiry, canvasExpiry)) return guard()
    const t = position + Math.floor(now() - runningSince)
    if (t >= end) {
      const sameCanvas = active && end < active.end
      clearWords()
      position = end
      if (!sameCanvas) return seek(end)
      controls()
      guard()
      busy(true)
      void loadFrame()
      return
    }
    show(t)
    animation = requestAnimationFrame(tick)
  }
  function play() {
    if (!playing || runningSince !== undefined || frameExpiry === Infinity) return
    runningSince = now()
    tick()
  }

  async function renewCanvas(e: Episode, group: Group) {
    const token = ++canvasSequence
    const at = position
    try {
      const { data, sent } = await read('canvas-validity', generation.signal, e, { canvasGroup: group.key })
      if (token !== canvasSequence) return
      if (!validCanvas(data, e, group.key)) throw new Failure('invalid')
      const previous = versions.get(group.key)!
      if (data.policyVersion < previous) {
        canvasTimer = window.setTimeout(() => void renewCanvas(e, group), 100)
        return
      }
      if (now() >= Math.min(frameExpiry, canvasExpiry)) return guard()
      canvasExpiry = deadline(sent, data)
      if (canvasExpiry <= now()) return guard()
      versions.set(group.key, data.policyVersion)
      canvasTimer = window.setTimeout(() => void renewCanvas(e, group), Math.max(1, sent + data.renewAfterMs - now()))
      if (data.policyVersion > previous) {
        clearWords()
        busy(true)
        void loadFrame()
      }
      guard()
    } catch (error) {
      rejected(error, e, at, group, token !== canvasSequence, true)
    }
  }

  async function loadFrame() {
    const token = ++sequence
    const e = episode!
    const group = active
    const at = runningSince === undefined ? position : Math.min(end - 1, position + Math.floor(now() - runningSince))
    const request = segment.signal
    try {
      const { data, sent } = await read('frame', request, e, { atMs: String(at) })
      if (token !== sequence) return
      if (!frame(data, e, at)) throw new Failure('frame')
      const key = data.canvasGroup ?? 'segment:' + data.segmentId
      if (group && (key !== group.key || group.start !== data.canvasStartMs || group.end !== data.canvasEndMs))
        throw new Failure('invalid')
      const bounds = { key, start: data.canvasStartMs ?? data.startMs, end: data.canvasEndMs ?? data.endMs }
      if (data.policyVersion < (versions.get(key) ?? 0)) {
        if (frameExpiry === Infinity) throw new Failure('POLICY_UNKNOWN')
        timer = window.setTimeout(() => void loadFrame(), 100)
        return
      }
      const until = deadline(sent, data)
      if (now() >= Math.min(frameExpiry, canvasExpiry, until)) throw new Failure('POLICY_UNKNOWN')
      if (data.art) {
        const previous = known.get(key)
        if (previous && (previous.start !== bounds.start || previous.end !== bounds.end)) throw new Failure('invalid')
        known.set(key, bounds)
      }
      const denied = blocked.find((b) => b.key === key || (b.start < bounds.end && b.end > bounds.start))
      if (denied) return block(bounds, denied.next, denied.next === undefined)
      const changed = data.policyVersion > (versions.get(key) ?? 0)
      if (changed && frameExpiry !== Infinity) {
        freeze()
        caption.textContent = narration.textContent = time.textContent = ''
        clearScene()
      }
      versions.set(key, data.policyVersion)
      const initial = frameExpiry === Infinity || changed
      if (initial) {
        const [view, panel] = await Promise.all([
          landscape(data.scene, data.focus, request),
          data.scene.layout === 'legend' ? legend(data.scene, data.focus) : undefined,
        ]).catch(() => {
          throw new Failure('scene')
        })
        if (token !== sequence) return
        if (now() >= Math.min(frameExpiry, canvasExpiry, until)) throw new Failure('POLICY_UNKNOWN')
        if (data.art) {
          const pixels = pixelArt(data.art.rows, '美术社像素画')
          if (!art.firstChild?.isEqualNode(pixels)) art.replaceChildren(pixels)
          date.textContent = '创作于 ' + data.art.createdOn
          art.hidden = false
          view.setAttribute('preserveAspectRatio', 'xMidYMid slice')
        }
        if (data.art && !group) {
          active = bounds
          canvasExpiry = until
          const canvas = active
          canvasTimer = window.setTimeout(
            () => void renewCanvas(e, canvas),
            Math.max(1, sent + data.renewAfterMs - now()),
          )
        }
        stage.replaceChildren(view)
        if (panel) {
          stage.append(panel)
          const fits = () => stage.scrollHeight <= stage.clientHeight + 1 && stage.scrollWidth <= stage.clientWidth + 1
          if (!fits()) throw new Failure('fit')
          layoutObserver = new ResizeObserver(() => {
            if (panel.parentElement === stage && !fits()) fail(new Failure('fit'))
          })
          layoutObserver.observe(stage)
          layoutObserver.observe(panel)
        }
        get('kind').hidden = false
        get('kind').textContent = e.kind === 'day' ? '白天观察' : '午夜猜画'
        time.textContent = '记录于 ' + schoolDateTime(new Date(data.eventAt), new Date(data.serverNow))
        // A word in the commentary is not a reveal. Lead with the explicit answer even for long captions.
        let title = data.caption
        let words = data.narration === title ? '' : data.narration
        if (data.art?.phase === 'reveal' && data.art.answer) {
          const answer = data.art.answer
          const reveal = '答案是' + answer
          const explicit = (text: string) => text === reveal || text === reveal + '。'
          if (title === answer) title = reveal
          else if (!explicit(title)) title = reveal + '。' + title
          if (words === answer || explicit(words)) words = ''
        }
        caption.textContent = title
        narration.textContent = words
        caption.parentElement!.scrollTop = 0
        busy(false)
      }
      end = data.endMs
      frameExpiry = until
      timer = window.setTimeout(() => void loadFrame(), Math.max(1, sent + data.renewAfterMs - now()))
      guard()
      play()
    } catch (error) {
      rejected(error, e, at, group, token !== sequence)
    }
  }

  function seek(target: number, afterRefusal = false): void {
    if (!episode || expired || (mustRestore && !canReselect) || now() < backoff) return
    reset()
    skipped = afterRefusal
    position = Math.min(episode.durationMs, Math.max(0, Math.round(target)))
    // A broken frame does not invalidate the index. Revalidate the window before reading another position.
    if (mustRestore) return void resume()
    while (position < episode.durationMs) {
      const denied = blocked.find((b) => position >= b.start && position < b.end)
      if (!denied || denied.next === undefined || denied.next < denied.end) break
      if (!playing) return block(denied, denied.next, false)
      skipped = true
      position = denied.next
    }
    controls()
    if (position === episode.durationMs) return void live()
    busy(true)
    void loadFrame()
  }

  function live() {
    const request = generation.signal
    let boundary = 0
    let until = Infinity
    let visibleUntil = 0
    let expiredArrival = false

    // Expiry revokes the visible snapshot, not the pending read or the next refresh.
    function clearSnapshot() {
      if (request.aborted || !get('message').hidden) return
      clearScene()
      get('kind').hidden = true
      get('kind').textContent = time.textContent = caption.textContent = narration.textContent = ''
      // A normal renewal may still be in flight. Only announce a confirmed miss, once.
      busy(!expiredArrival)
      if (expiredArrival) note('校园现场暂时不可用，正在自动重试。')
    }

    function schedule(at: number) {
      if (request.aborted || signal.aborted || document.hidden) return
      const delay = Math.max(at, nextLiveAt, backoff) - now()
      if (delay > 0) timer = window.setTimeout(() => schedule(at), Math.ceil(delay))
      else void refresh()
    }

    async function refresh() {
      try {
        const pending = read('environment', request)
        nextLiveAt = now() + LIVE_INTERVAL
        const { data, sent } = await pending
        if (request.aborted) return
        if (!environment(data)) throw new Failure('SOURCE_DOWN')
        const repeated = data.validUntil === boundary
        boundary = data.validUntil
        until = Math.min(repeated ? until : Infinity, deadline(sent, data))
        expiredArrival = until <= now()
        if (expiredArrival) {
          // A late reply cannot replace the previous snapshot or change its own expiry timer.
          if (visibleUntil <= now()) clearSnapshot()
          schedule(until)
          return
        }
        clearTimeout(watchdog)
        visibleUntil = until
        const view = new Image()
        view.alt = '校园全景'
        view.src = campusImage(new Date(data.sampledAt))
        view.onerror = () => {
          if (!request.aborted && stage.firstChild === view) fail(new Failure('SOURCE_DOWN'), true)
        }
        if (stage.querySelector('img')?.src !== view.src) stage.replaceChildren(view)
        busy(false)
        if (!get('message').hidden) note()
        get('kind').textContent = '现场'
        get('kind').hidden = false
        time.textContent = '现场 · ' + schoolDateTime(new Date(data.sampledAt), new Date(data.serverNow))
        caption.textContent =
          data.state === 'partial' ? '部分现场暂时不可用' : data.state === 'quiet' ? '校园里静悄悄的' : '校园现场'
        const counts = data.places.map((p) => locations[p.place] + ' ' + p.count + ' 人').join('、')
        const message = episode ? '' : '暂无合适的节目。'
        const line = counts ? counts + '。' + message : message
        if (narration.textContent !== line) narration.textContent = line
        const remaining = until - now()
        watchdog = window.setTimeout(clearSnapshot, Math.ceil(remaining))
        // A deadline that hasn't moved is a boundary to wait for, not another interval to halve.
        schedule(repeated || remaining <= 2 * LIVE_INTERVAL ? until : until - remaining / 2)
      } catch (error) {
        if (!request.aborted) fail(error, true)
      }
    }

    busy(true)
    schedule(0)
  }

  function checkWindow() {
    clearTimeout(windowTimer)
    if (now() >= windowEnd) return stop()
    windowTimer = window.setTimeout(checkWindow, Math.min(2_147_483_647, Math.ceil(windowEnd - now())))
  }
  async function resume() {
    if (expired || signal.aborted || document.hidden || now() < backoff) return
    if (noReplay && document.activeElement === retry) availability.focus({ preventScroll: true })
    reset()
    const request = generation.signal
    mustRestore = true
    canReselect = false
    controls()
    busy(true)
    try {
      const { data, sent } = await read('current', request, episode)
      if (request.aborted) return
      if (episode) {
        if (!restored(data, episode)) return stop()
        windowEnd = Math.min(windowEnd, sent + (episode.windowEndsAt - data.serverNow))
      } else {
        const result = current(data)
        if (!result) throw new Failure('invalid')
        if (result === 'empty') return void live()
        episode = result
        range.max = String(episode.durationMs)
        windowEnd = sent + (episode.windowEndsAt - episode.serverNow)
      }
      checkWindow()
      mustRestore = false
      seek(position, skipped)
    } catch (error) {
      if (!request.aborted) fail(error)
    }
  }
  function pause() {
    playing = false
    freeze()
    controls()
  }
  toggle.addEventListener(
    'click',
    () => {
      if (playing) return pause()
      playing = true
      if (pending !== undefined) return seek(pending, pending !== position)
      controls()
      play()
    },
    { signal },
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && !toggle.disabled && episode) pause()
      if (e.key === ' ' && !e.repeat && !toggle.disabled && episode && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        toggle.click()
      }
    },
    { signal },
  )
  retry.addEventListener('click', resume, { signal })
  const suspend = () => fail(new Failure('offline'))
  window.addEventListener('offline', suspend, { signal })
  window.addEventListener('online', resume, { signal })
  document.addEventListener('visibilitychange', () => (document.hidden ? suspend() : void resume()), { signal })
  window.addEventListener('pagehide', suspend, { signal })
  window.addEventListener(
    'pageshow',
    (e) => {
      if (e.persisted) void resume()
    },
    { signal },
  )
  void resume()
  return () => {
    life.abort()
    reset()
    availability.remove()
    clearTimeout(windowTimer)
  }
}
