import { vi } from 'vitest'
import { campusMusic, type MusicNow } from '../../../src/lib/music/music'
import { PIECES, type PieceKey } from '../../../src/lib/music/pieces'
import type { Started } from '../../../src/lib/music/sound'

/** 12:00 and 23:00 in Beijing. */
export const NOON = Date.parse('2027-01-14T04:00:00Z')
export const NIGHT = Date.parse('2027-01-14T15:00:00Z')

export const record = () => JSON.parse(sessionStorage.getItem('sfb-campus-music') ?? 'null')
export const remember = (on: boolean, piece: PieceKey | null, at: number) =>
  sessionStorage.setItem('sfb-campus-music', JSON.stringify({ v: 1, on, piece, at }))

/** A host of the two files: `reply` can stand in for it. A piece is told from the other by its size. */
export function host() {
  const asked: { key: PieceKey; init: RequestInit; time: number }[] = []
  const state = { reply: undefined as ((key: PieceKey, init: RequestInit) => Promise<Response>) | undefined, delay: 100 }
  const good = (key: PieceKey) => new Response(new Uint8Array(PIECES[key].bytes))
  vi.stubGlobal('crypto', {
    subtle: {
      digest: async (_: string, data: ArrayBuffer) => {
        const piece = Object.values(PIECES).find((p) => p.bytes === data.byteLength)
        const spoilt = new Uint8Array(data)[0]
        return Uint8Array.from((spoilt ? '00' : piece!.sha256).match(/../g)!, (x) => parseInt(x, 16)).buffer
      },
    },
  })
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const key = (Object.keys(PIECES) as PieceKey[]).find((k) => url.endsWith(PIECES[k].audio))!
    asked.push({ key, init, time: performance.now() })
    const aborted = new Promise<never>((_, no) => init.signal!.addEventListener('abort', () => no(new DOMException('', 'AbortError'))))
    const answer = state.reply?.(key, init) ?? new Promise<Response>((go) => setTimeout(() => go(good(key)), state.delay))
    return Promise.race([answer, aborted])
  })
  return { asked, state, good }
}

/** Stands in for the <audio>: what is heard, from where, and never two at a time. */
export function speaker() {
  const s = {
    answer: 'playing' as Started | Error,
    wait: 50,
    playing: undefined as undefined | { size: number; from: number; since: number },
    heard: [] as { size: number; from: number; time: number }[],
    fades: [] as number[],
    cutOff: (_: boolean) => {},
  }
  let turn = 0
  let place = 0
  const position = () => (s.playing ? s.playing.from + (performance.now() - s.playing.since) / 1000 : place)
  const make = (cutOff: (broken: boolean) => void) => {
    s.cutOff = cutOff
    return {
      async start(file: Blob, at: number): Promise<Started> {
        const own = ++turn
        await new Promise((go) => setTimeout(go, s.wait))
        if (own !== turn) return 'stopped'
        if (s.answer instanceof Error) throw s.answer
        if (s.answer !== 'playing') return s.answer
        s.playing = { size: file.size, from: at, since: performance.now() }
        s.heard.push({ size: file.size, from: at, time: performance.now() })
        return 'playing'
      },
      async stop(fade: number) {
        turn++
        if (!s.playing) return
        place = position()
        s.playing = undefined
        s.fades.push(fade)
        await new Promise((go) => setTimeout(go, fade * 1000))
      },
      position,
    }
  }
  return { ...s, make, get now() { return s.playing }, state: s }
}

export function show(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}
export function leave() {
  window.dispatchEvent(new Event('pagehide'))
}
export function comeBack() {
  window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
}

/** A page with the music, at this moment. */
export function page({ at = NOON, touring = false } = {}) {
  vi.setSystemTime(at)
  const says: MusicNow[] = []
  const out = speaker()
  const music = campusMusic({ changed: (now) => says.push({ ...now }), touring, sound: out.make })
  return {
    music,
    says,
    out: out.state,
    now: () => says.at(-1)!,
    piece: () => {
      const { playing } = out.state
      return playing && (Object.keys(PIECES) as PieceKey[]).find((k) => PIECES[k].bytes === playing.size)
    },
    run: (ms: number) => vi.advanceTimersByTimeAsync(ms),
  }
}
