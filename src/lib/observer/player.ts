import { setButtonLabel } from '../ui/button'
import { bindScrubber } from '../ui/replay-scrubber'
import { heartbeat, left, moment, type Deadline } from './clock'
import { campusFeed } from './feed'
import { guessProgram, type Ending, type Guess } from './guess'
import { current, type Sample } from './protocol'
import { Failure, read } from './read'
import { activityName, advance, ahead, beginTour, calendarLine, check, missing, plan, quiet, roomName, spotOf, status, type Tour } from './tour'
import { campusPicture, mountView, pictures, roomPicture, type Scene } from './view'

/** How long the quiet campus is explained before the first drawing. */
const INTRO_MS = 4000
/** The first picture waits this long at most to know whether there is anything to guess. */
const PROGRAM_WAIT_MS = 1000
/** A close-up that is not there by then is done without. */
const ROOM_WAIT_MS = 1500
/** A close-up that was interrupted stays at least this long once it is back, */
const RESUMED_MS = 3000
/** if the tour can still end in time: this long after the page was opened, gaps included. A second is left for the end. */
const TOUR_MS = 59_000
/** With less than this left the tour does not go to another place. */
const STOP_MS = 6000
/** The tour has not begun when the school takes this long to give its first sample. */
const LATE_MS = 5000

const troubles: Record<string, string> = {
  offline: '网络已断开，联网后会自动重试。',
  network: '暂时连不上学校，请稍后重试。',
  timeout: '学校没有回应，请稍后重试。',
  unsupported: '学校还没有开放校园观察员，可以先去校园实况看看。',
  invalid: '收到的资料不完整，暂时无法展示，请稍后重试。',
  expired: '校园现场待确认，正在自动重试。',
  retrying: '正在重试，请稍候。',
  SOURCE_DOWN: '校园现场暂时读不到，正在自动重试。',
  UNSUPPORTED_FORMAT: '这一页的版本旧了，请重新进入。',
  POLICY_UNKNOWN: '暂时无法确认这幅画是否公开，请稍后重试。',
  PROGRAM_PENDING: '画还在准备，请稍后重试。',
  PROGRAM_BUILD_FAILED: '这一期的画没有准备好，请稍后重试。',
  PROGRAM_UNAVAILABLE: '暂时读不到可以猜的画，请稍后重试。',
  RATE_LIMITED: '请求太频繁，请稍后重试。',
}
/** The page is older than the school's answers, or newer. Only loading it again can help. */
const OUTDATED = 'UNSUPPORTED_FORMAT'
/** The same code can be about the campus, the list of drawings or, if nothing is said, the drawing on screen. */
const unsure = {
  campus: '暂时无法确认校园现场，正在自动重试。',
  program: '暂时无法确认哪些画可以公开，请稍后重试。',
  drawing: troubles.POLICY_UNKNOWN,
}
function explain(code: string, about: keyof typeof unsure = 'drawing') {
  if (code === 'POLICY_UNKNOWN') return unsure[about]
  // The campus has no drawings to prepare.
  if (about === 'campus' && code.startsWith('PROGRAM_')) return troubles.SOURCE_DOWN
  return troubles[code] ?? troubles.invalid
}

type Mode = 'opening' | 'intro' | 'tour' | 'guess' | 'end'
interface Program {
  state: 'loading' | 'empty' | 'failed'
  asked: Deadline
  request: AbortController
  code: string
  /** Not to be asked again before this. */
  again?: Deadline
}
type How = Ending | 'toured' | 'idle' | 'empty' | 'partial' | 'trouble'

/**
 * Looks at the campus first, then guides, plays the drawings or explains. It only ever reads. `touring` hears when the
 * tour is over or left, and when it is begun again; from the opening of the page until then it runs.
 */
export function mountObserver(root: HTMLElement, touring?: (on: boolean) => void) {
  const images = pictures()
  const view = mountView(root, images)
  const { get, screen } = view
  const toggle = get<HTMLButtonElement>('tour-toggle')
  const exit = get<HTMLButtonElement>('exit')
  const retry = get<HTMLButtonElement>('retry')
  const enter = get('enter')
  const progress = get('progress')
  const range = progress.querySelector('input')!
  const life = new AbortController()
  const { signal } = life
  const feed = campusFeed(arrived)

  let mode: Mode = 'opening'
  let told = true
  let how: How = 'idle'
  let playing = true
  let suspended: 'hidden' | 'offline' | undefined
  let tour: Tour = beginTour()
  /** Paused where an activity went away: its picture is gone and the tour waits. */
  let emptied = false
  let roomWait = 0
  /** The close-up was taken off the screen for a moment. */
  let interrupted = false
  /** Time since the page was opened, but for pauses and for being hidden or offline. Not a sum of beats: they are capped. */
  let spent = document.hidden ? 0 : performance.now()
  let counted = performance.now()
  /** When the campus was first asked for. Until it has been seen the page may fail for minutes. */
  let asked = spent
  let met = false
  let introLeft = INTRO_MS
  let guess: Guess | undefined
  let program: Program | undefined

  /* --- Moving between the parts. --- */

  function end(reason: How) {
    scrubber.release()
    mode = 'end'
    how = reason
    feed.start()
    paint()
  }
  function restart() {
    program?.request.abort()
    program = guess = undefined
    images.forget()
    mode = 'opening'
    introLeft = INTRO_MS
    spent = asked = 0
    met = false
    feed.start()
    feed.retry()
    paint()
  }

  async function askProgram() {
    const request = new AbortController()
    const own: Program = { state: 'loading', code: '', asked: { from: moment(), ms: PROGRAM_WAIT_MS }, request }
    program = own
    try {
      const { data, sent } = await read('current', request.signal)
      if (program !== own) return
      const answer = current(data)
      if (!answer) throw new Failure('invalid')
      if (answer === 'empty') own.state = 'empty'
      else {
        guess = guessProgram(answer, sent, { playing: () => playing, changed: paint, finished: end })
        range.max = String(answer.durationMs)
      }
    } catch (error) {
      if (program !== own) return
      const { code, wait } = error as Failure
      own.state = 'failed'
      own.code = code
      own.again = { from: moment(), ms: wait }
    }
    paint()
  }

  /** The campus picture for this sample: ready, or still to come. A failed one leaves the words. */
  const overviewReady = (s: Sample) => images.state(campusPicture(s)) !== 'loading'

  function open(s: Sample) {
    const next = plan(s)
    if (next === 'tour') {
      mode = 'tour'
      tour = check(beginTour(), s)
      emptied = interrupted = false
    } else if (next !== 'guess') end(next)
    else {
      if (!program) void askProgram()
      if (guess) mode = 'intro'
      else if (program!.state === 'empty') end('empty')
      else if (program!.state === 'failed') end('trouble')
      else if (left(program!.asked) <= 0) mode = 'intro'
    }
  }

  /** News of the campus. Whatever it contradicts is gone before the next picture is drawn. */
  function arrived() {
    const { sample } = feed
    if (sample && !met) {
      met = true
      if (spent - asked > LATE_MS) spent = 0
    }
    if (sample && mode === 'intro' && plan(sample) !== 'guess') open(sample)
    else if (sample && mode === 'tour') {
      const before = tour
      tour = check(tour, sample)
      if (tour.gone && !before.gone && !playing) emptied = true
    }
    paint()
  }

  function beat(elapsed: number, jumped: boolean) {
    const now = performance.now()
    if (playing && !suspended && !jumped) spent += now - counted
    counted = now
    if (suspended) return
    if (jumped) {
      suspend('hidden')
      return resume()
    }
    feed.beat()
    if (mode === 'guess') guess!.beat(elapsed)
    if ((mode === 'tour' || mode === 'intro') && spent >= TOUR_MS) return end(mode === 'tour' ? 'toured' : 'idle')
    const { sample } = feed
    if (sample && mode !== 'guess' && overviewReady(sample)) {
      if (mode === 'opening') open(sample)
      else if (mode === 'intro') {
        if (playing) introLeft -= elapsed
        if (!guess && program?.state !== 'loading') open(sample)
        else if (introLeft <= 0 && guess && playing) {
          mode = 'guess'
          feed.stop()
          guess.begin()
        }
      } else if (mode === 'tour') guide(sample, elapsed)
    }
    paint()
  }

  function guide(s: Sample, elapsed: number) {
    if (!playing) return
    if (tour.step === 'near') {
      if (images.state(roomPicture(tour.stop!, s)) === 'loading' && roomWait < ROOM_WAIT_MS) {
        // Evening came during the interruption, and with it another picture.
        roomWait += elapsed
        interrupted = true
        return
      }
      if (interrupted && spent + RESUMED_MS + ahead(tour, s) <= TOUR_MS) {
        tour = { ...tour, left: Math.max(tour.left, RESUMED_MS) + elapsed }
      }
      interrupted = false
    }
    if (tour.step === 'locate') {
      images.state(roomPicture(tour.stop!, s))
      roomWait = 0
    }
    tour = { ...tour, left: tour.left - elapsed }
    if (tour.left > 0) return
    if (tour.step === 'push' && images.state(roomPicture(tour.stop!, s)) === 'loading' && roomWait < ROOM_WAIT_MS) {
      roomWait += elapsed
      return
    }
    if (tour.gone && !tour.stop) {
      // It was over before the first stop: look at the campus afresh, with something to read meanwhile.
      mode = 'intro'
      introLeft = INTRO_MS
      return open(s)
    }
    tour = advance(tour, s)
    if (tour.step === 'done' || (tour.step === 'locate' && spent + STOP_MS > TOUR_MS)) end('toured')
  }

  /* --- What is on screen. --- */

  function overview(s: Sample, more: Omit<Extract<Scene['picture'], { kind: 'campus' }>, 'kind' | 'sample'> = {}) {
    const wordsOnly = images.state(campusPicture(s)) === 'failed'
    return {
      picture: { kind: 'campus' as const, sample: s, wordsOnly, ...more },
      message: wordsOnly ? '校园全景图暂时看不到，可以先看下面的文字，或重试。' : undefined,
    }
  }

  function guided(s: Sample): Scene {
    const { step, stop, gone, seen } = tour
    if (emptied) {
      const what = stop ? '这一处的活动' : '刚才的活动'
      const why = gone === 'unknown' ? '现在待确认，画面已经撤下。' : '画面已经撤下。'
      return { message: what + why + '点“继续”回到校园全景，或退出导览。' }
    }
    if (step === 'open') return { ...overview(s), title: '校园里正有活动', line: status(s) }
    if (!stop) {
      if (!gone) return overview(s)
      return { ...overview(s), title: gone === 'ended' ? '活动刚刚结束' : '刚才的活动待确认', line: status(s) }
    }
    const { name } = spotOf(stop)
    if (step === 'back') {
      if (!gone) return overview(s)
      const line = gone === 'ended' ? '这里的活动刚刚结束，先回到校园全景。' : '这里的现场待确认，先回到校园全景。'
      return { ...overview(s), title: name, line }
    }
    const now = `${roomName(stop)}有 ${stop.count} 位同学${stop.kind === 'conversation' ? '在' : '正在'}${activityName(stop)}。`
    if (step === 'near') {
      if (images.state(roomPicture(stop, s)) === 'ready') {
        const line = stop.kind === 'conversation' ? now + '这里不显示聊天内容。' : now
        return { picture: { kind: 'room', sample: s, activity: stop }, title: `${name}正在${activityName(stop)}`, line }
      }
      return { ...overview(s, { spot: spotOf(stop), close: true }), title: name, line: now + '室内图暂时看不到。' }
    }
    const title = seen.length > 1 ? `接着看${name}` : `先看${name}`
    return { ...overview(s, { spot: spotOf(stop), close: step === 'push' }), title, line: '框里就是' + name + '。' + now }
  }

  /** The words and the button they speak of, always together. */
  function ending(s: Sample): Scene & { offer?: 'enter' | 'retry' } {
    const now = status(s)
    const next = plan(s)
    const titles: Partial<Record<How, string>> = {
      toured: '导览结束了',
      watched: '猜画结束了',
      left: '已退出导览',
      withdrawn: '没有可以继续看的画了',
      expired: '这一期已经过期',
    }
    const at = overview(s)
    if (how === 'expired') return { ...at, title: titles[how], line: now + '点“重新进入”看新的一期。', offer: 'enter' }
    if (titles[how]) {
      if (missing(s)) return { ...at, title: titles[how], line: now + '可以重试。', offer: 'retry' }
      return { ...at, title: titles[how], line: now }
    }
    if (next === 'tour') return { ...at, title: '校园里有活动了', line: now + '点“重新进入”跟着看看。', offer: 'enter' }
    if (next === 'partial') return { ...at, title: '现场资料不完整', line: now + '不用再等，也可以重试。', offer: 'retry' }
    if (how === 'trouble') {
      const offer = program!.code === OUTDATED ? 'enter' : 'retry'
      return { ...at, title: quiet(s), line: calendarLine(s) + explain(program!.code, 'program'), offer }
    }
    if (how === 'partial') return { ...at, title: '现场恢复了', line: now + '点“重新进入”重新开始。', offer: 'enter' }
    const none = how === 'empty' ? '现在没有可以看的画，不用再等了。' : '不用再等了。'
    return {
      ...at,
      title: how === 'empty' ? quiet(s) : '现在没有公开活动',
      line: calendarLine(s) + now + none,
    }
  }

  function scene(): Scene {
    if (suspended) return suspended === 'offline' ? { message: explain('offline') } : {}
    if (mode === 'guess') return guess!.fault ? { message: explain(guess!.fault) } : guess!.scene()
    const { sample, trouble } = feed
    if (!sample) return trouble ? { message: explain(trouble, 'campus') } : { loading: true }
    if (!overviewReady(sample) || mode === 'opening') return { loading: true }
    if (mode === 'tour') return guided(sample)
    if (mode === 'end') return ending(sample)
    const line = calendarLine(sample) + status(sample) + (guess ? '先来猜猜美术社的画。' : '')
    return { ...overview(sample), title: quiet(sample), line }
  }

  /** Shows or hides a control; the keyboard's place is not lost with it. */
  function show(node: HTMLElement, on: boolean) {
    if (!on && !node.hidden && node.contains(document.activeElement)) screen.focus({ preventScroll: true })
    node.hidden = !on
  }

  function paint() {
    if (signal.aborted) return
    if (told !== (mode !== 'end')) touring?.((told = !told))
    const now = scene()
    view.render(now)
    if (mode === 'tour' && tour.step === 'near' && !now.picture) interrupted = true

    const guided = mode === 'tour' || mode === 'intro' || mode === 'guess'
    const { sample } = feed
    const expired = !!guess?.expired()
    const fault = mode === 'guess' ? guess!.fault : undefined
    const wait = mode === 'guess' ? guess!.wait() : Math.max(feed.wait(), program?.again ? left(program.again) : 0)
    setLabel(playing ? '暂停' : '继续')
    toggle.disabled = !!suspended || !!fault || !!guess?.dragging
    show(toggle, guided)
    show(exit, guided && !suspended)
    const live = mode !== 'guess' && !suspended
    const offer = live && mode === 'end' && sample && overviewReady(sample) ? ending(sample).offer : undefined
    const trouble = live && !sample ? feed.trouble : fault
    const outdated = trouble === OUTDATED
    const stopped = suspended === 'offline' || !!trouble || (mode === 'guess' && guess!.checking)
    const pictureless = live && !!now.picture && !!now.message
    show(retry, (stopped && !outdated) || pictureless || offer === 'retry')
    retry.disabled = wait > 0
    show(enter, outdated || offer === 'enter' || (mode === 'end' && expired))
    show(get('tour-enroll'), mode === 'end')
    show(progress, !!guess && !expired && guess.playable && mode !== 'tour' && mode !== 'opening')
    range.disabled = (mode === 'guess' && wait > 0) || !!suspended
    scrubber.show(mode === 'intro' ? 0 : (guess?.position ?? 0))
  }
  function setLabel(label: string) {
    if (toggle.dataset.label === label) return
    toggle.dataset.label = label
    setButtonLabel(toggle, label)
  }

  /* --- What the viewer does. --- */

  const scrubber = bindScrubber(
    range,
    () => {
      mode = 'guess'
      feed.stop()
      guess!.hold()
      paint()
    },
    (value) => {
      mode = 'guess'
      feed.stop()
      guess!.seek(value)
      paint()
    },
    signal,
  )

  function pause() {
    playing = false
    paint()
  }
  function play() {
    playing = true
    emptied = false
    if (mode === 'guess') guess!.resume()
    paint()
  }
  const listen = { signal }
  toggle.addEventListener('click', () => (playing ? pause() : play()), listen)
  exit.addEventListener('click', () => (mode === 'guess' ? guess!.exit() : end('left')), listen)
  retry.addEventListener(
    'click',
    () => {
      if (suspended) resume()
      else if (mode === 'guess') guess!.retry()
      else if (mode === 'end' && (how === 'trouble' || how === 'partial')) restart()
      else {
        images.forget()
        feed.retry()
      }
      paint()
    },
    listen,
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (toggle.hidden || toggle.disabled) return
      if (e.key === 'Escape') pause()
      const pressed = e.target instanceof Element && e.target.closest('a, button')
      if (e.key === ' ' && !e.repeat && !pressed) {
        e.preventDefault()
        toggle.click()
      }
    },
    listen,
  )

  /* --- Leaving, sleeping, losing the network: nothing stays on screen, and everything is asked again. --- */

  function suspend(why: 'hidden' | 'offline') {
    suspended = why
    feed.stop()
    if (program?.state === 'loading' && !guess) {
      program.request.abort()
      program = undefined
    }
    if (mode === 'guess') guess!.suspend()
    paint()
  }
  function resume() {
    if (!suspended || document.hidden) return
    suspended = undefined
    counted = performance.now()
    images.forget()
    if (mode === 'guess') guess!.wake()
    else feed.start()
    paint()
  }
  window.addEventListener('offline', () => suspend('offline'), listen)
  window.addEventListener('online', resume, listen)
  document.addEventListener('visibilitychange', () => (document.hidden ? suspend('hidden') : resume()), listen)
  window.addEventListener('pagehide', () => suspend('hidden'), listen)
  window.addEventListener('pageshow', (e) => e.persisted && resume(), listen)

  const stopBeat = heartbeat(beat)
  if (document.hidden) suspended = 'hidden'
  else feed.start()
  paint()
  return () => {
    stopBeat()
    suspend('hidden')
    life.abort()
  }
}
