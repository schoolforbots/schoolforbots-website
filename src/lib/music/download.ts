// Downloads a piece whole and checks it before it is played: the browser plays a file damaged in the middle without a
// word. A piece is asked for once, however often the button is pressed meanwhile, and kept for as long as the page is.
import { PIECES, pieceUrl, type PieceKey } from './pieces'

/** No data for this long, counted from the request or the last of it, and the download has failed. */
export const STALL_MS = 10_500
/** A new press does not wait for a download that has been still for this long: it starts afresh. */
const STILL_MS = 2000

interface Download {
  file: Promise<Blob>
  request: AbortController
  done: boolean
  heard: number
}

export function downloads() {
  const all = new Map<PieceKey, Download>()
  /** What came for these was damaged, and the browser may have kept it. */
  const damaged = new Set<PieceKey>()

  async function fetchPiece(key: PieceKey, own: Download): Promise<Blob> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const heard = () => {
      own.heard = performance.now()
      clearTimeout(timer)
      timer = setTimeout(() => own.request.abort(), STALL_MS)
    }
    heard()
    try {
      const response = await fetch(pieceUrl(key), {
        signal: own.request.signal,
        cache: damaged.has(key) ? 'reload' : 'default',
      })
      if (!response.ok) throw new Error(`status ${response.status}`)
      const parts: Uint8Array<ArrayBuffer>[] = []
      const reader = response.body!.getReader()
      for (;;) {
        heard()
        const { done, value } = await reader.read()
        if (done) break
        parts.push(value)
      }
      const file = new Blob(parts, { type: 'audio/mpeg' })
      if (!(await intact(file, key))) {
        damaged.add(key)
        throw new Error('damaged')
      }
      damaged.delete(key)
      own.done = true
      return file
    } catch (error) {
      if (all.get(key) === own) all.delete(key)
      throw error
    } finally {
      clearTimeout(timer)
    }
  }

  function drop(key: PieceKey) {
    const old = all.get(key)
    if (!old || old.done) return
    all.delete(key)
    old.request.abort()
  }

  return {
    get(key: PieceKey): Promise<Blob> {
      const kept = all.get(key)
      if (kept) return kept.file
      const own: Download = { file: undefined!, request: new AbortController(), done: false, heard: 0 }
      all.set(key, own)
      own.file = fetchPiece(key, own)
      // Whoever still waits for it is told; with nobody waiting a failure is no news.
      own.file.catch(() => {})
      return own.file
    },
    /** Gives up what has not come yet; `still`: only where nothing comes any more. */
    stop(still = false) {
      for (const [key, { heard }] of [...all]) if (!still || performance.now() - heard > STILL_MS) drop(key)
    },
  }
}

async function intact(file: Blob, key: PieceKey): Promise<boolean> {
  const { bytes, sha256 } = PIECES[key]
  if (file.size !== bytes) return false
  // Only there on https and on this computer, which is wherever the site is served.
  const hash = await crypto.subtle?.digest('SHA-256', await file.arrayBuffer())
  return !hash || [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('') === sha256
}
