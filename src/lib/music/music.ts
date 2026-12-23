// The music of the live campus and the campus observer: off until its button is pressed, and carried on from one of
// the two pages to the other. It lives in the visitor's browser only: it asks the school nothing and tells it nothing.
import { downloads } from './download'
import { pieceFor, PIECES, type PieceKey } from './pieces'
import { readRecord, writeRecord, type MusicRecord } from './record'
import { pageSound, type Sound } from './sound'

/** `refused`: the browser wants another press before it lets the page be heard. */
export type MusicState = 'off' | 'opening' | 'on' | 'refused'
export interface MusicNow {
  state: MusicState
  /** The piece heard now, or last. */
  piece: PieceKey | null
  /** It went off because the music could not be had. */
  failed: boolean
}

/** Data keeps coming, but by now there should be something to hear. Time in the background does not count. */
export const LONGEST_MS = 30_000
/** A page back from the browser's cache runs before the page left has written down how far it got. */
export const SETTLE_MS = 100
/** A browser that leaves the page breaks off its downloads first, and says that it leaves only then. */
export const LEAVING_MS = 300
const SAVE_MS = 1000
const LOOK_MS = 5000
const FADE_OUT_S = 0.3
const CHANGE_OUT_S = 1

interface Options {
  changed(now: MusicNow): void
  /** A tour runs: what has been heard on this page goes on to its end, whatever the hour. */
  touring?: boolean
  sound?: (cutOff: (broken: boolean) => void) => Sound
}

export function campusMusic({ changed, touring = false, sound: make = pageSound }: Options) {
  const life = new AbortController()
  const listen = { signal: life.signal }
  const files = downloads()
  const sound = make(close)

  let record: MusicRecord = readRecord()
  let state: MusicState = 'off'
  let failed = false
  /** Something has been heard since the page was opened or came back. */
  let heard = false
  /** Left, or in the browser's cache: the record is another page's now. */
  let gone = false
  /** Every press, failure and departure is a new turn; what an older one was waiting for is no longer wanted. */
  let turn = 0
  /** The piece a change has begun to. It is carried through, even if a tour begins again meanwhile. */
  let due: PieceKey | undefined
  /** The piece last asked for since the hour turned to it. Out of sight it is not asked for again: it may have failed. */
  let asked: PieceKey | undefined
  let limit: ReturnType<typeof visibleTimeout> | undefined
  let shown: (() => void)[] = []

  const wanted = () => (touring && heard ? (due ?? record.piece!) : pieceFor(new Date()))

  function save() {
    if (state === 'on') record.at = sound.position()
    if (!gone) writeRecord(record)
  }
  function become(next: MusicState, on = next !== 'off') {
    state = next
    record.on = on
    save()
    changed({ state, piece: record.piece, failed })
  }
  /** A new turn, in which nothing older goes on. */
  function next(): number {
    limit?.stop()
    limit = undefined
    return ++turn
  }

  function fetchPiece(piece: PieceKey) {
    asked = piece
    return files.get(piece)
  }

  /** The music could not be had, unless this turn ends meanwhile, as it does when the page is left. */
  async function fail(own: number) {
    await new Promise((go) => setTimeout(go, LEAVING_MS))
    if (own === turn) close(true)
  }

  function close(trouble: boolean) {
    save()
    next()
    due = undefined
    failed = trouble
    void sound.stop(FADE_OUT_S)
    become('off')
  }

  async function open() {
    const own = next()
    failed = false
    limit = visibleTimeout(() => close(true), LONGEST_MS)
    become('opening')
    try {
      for (;;) {
        const piece = wanted()
        const file = await fetchPiece(piece)
        if (own !== turn) return
        if (document.hidden) {
          await new Promise<void>((go) => shown.push(go))
          if (own !== turn) return
          continue
        }
        // The hour turned meanwhile.
        if (wanted() !== piece) continue
        const started = await sound.start(file, piece === record.piece ? placeIn(piece, record.at) : 0)
        if (own !== turn) return
        if (started === 'stopped') continue
        next()
        if (started === 'refused') return become('refused')
        heard = true
        due = undefined
        record.piece = piece
        return become('on')
      }
    } catch {
      await fail(own)
    }
  }

  /** The old piece plays until the new one is there; then one after the other. */
  async function change(piece: PieceKey) {
    const own = next()
    due = piece
    limit = visibleTimeout(() => close(true), LONGEST_MS)
    try {
      await fetchPiece(piece)
      if (own !== turn) return
      save()
      limit.stop()
      await sound.stop(CHANGE_OUT_S)
      if (own === turn) void open()
    } catch {
      await fail(own)
    }
  }
  function look() {
    if (asked !== pieceFor(new Date())) asked = undefined
    if (gone || !record.on || due) return
    const piece = wanted()
    if (piece === record.piece) return
    if (state === 'on') void change(piece)
    // Out of sight only the file is fetched, once, so it is there on coming back. A failure is told then.
    else if (document.hidden && piece !== asked) void fetchPiece(piece).catch(() => {})
  }

  /* --- Out of sight nothing is heard; back in sight it goes on by itself. --- */

  function hide() {
    limit?.pause()
    if (state === 'on') {
      save()
      void sound.stop(FADE_OUT_S)
      void open()
    } else if (state === 'opening') void sound.stop(FADE_OUT_S)
  }
  function show() {
    limit?.resume()
    const waiting = shown
    shown = []
    for (const go of waiting) go()
  }
  document.addEventListener('visibilitychange', () => gone || (document.hidden ? hide() : show()), listen)
  window.addEventListener(
    'pagehide',
    () => {
      if (gone) return
      hide()
      gone = true
      next()
      files.stop()
    },
    listen,
  )
  window.addEventListener(
    'pageshow',
    (e) => {
      if (!e.persisted) return
      setTimeout(() => {
        gone = heard = false
        due = undefined
        shown = []
        record = readRecord()
        if (record.on) void open()
        else if (state !== 'off') become('off')
      }, SETTLE_MS)
    },
    listen,
  )

  const saving = setInterval(() => state === 'on' && !gone && save(), SAVE_MS)
  const looking = setInterval(look, LOOK_MS)
  if (record.on) void open()
  else changed({ state, piece: record.piece, failed })

  return {
    press() {
      if (gone) return
      if (state === 'on' || state === 'opening') return close(false)
      files.stop(true)
      void open()
    },
    /** A tour began, or it is over. */
    tour(on: boolean) {
      touring = on
      look()
    },
    dispose() {
      hide()
      next()
      gone = true
      files.stop()
      clearInterval(saving)
      clearInterval(looking)
      life.abort()
    },
  }
}

const placeIn = (piece: PieceKey, at: number) => (at < PIECES[piece].seconds ? at : 0)

/** A timeout that stands still while the page is out of sight. */
function visibleTimeout(done: () => void, ms: number) {
  let left = ms
  let from = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let over = false
  const pause = () => {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    left -= performance.now() - from
  }
  const resume = () => {
    if (over || timer !== undefined) return
    from = performance.now()
    timer = setTimeout(done, left)
  }
  if (!document.hidden) resume()
  return {
    pause,
    resume,
    stop() {
      pause()
      over = true
    },
  }
}
