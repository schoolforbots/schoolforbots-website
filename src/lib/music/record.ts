// What this tab remembers of the music between the two pages that have it: on or off, which piece and how far into it.
// In sessionStorage, so a new tab starts with it off.
import { isPiece, type PieceKey } from './pieces'

const KEY = 'sfb-campus-music'
const VERSION = 1

export interface MusicRecord {
  on: boolean
  /** The piece last heard, if any was. */
  piece: PieceKey | null
  /** Seconds into it. */
  at: number
}

/** Anything not understood, or storage the browser blocks, is the music off. */
export function readRecord(): MusicRecord {
  try {
    const { v, on, piece, at } = JSON.parse(sessionStorage.getItem(KEY)!)
    const place = piece === null || isPiece(piece)
    if (v === VERSION && typeof on === 'boolean' && place && Number.isFinite(at) && at >= 0) return { on, piece, at }
  } catch {
    // Off, as below.
  }
  return { on: false, piece: null, at: 0 }
}

export function writeRecord({ on, piece, at }: MusicRecord): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ v: VERSION, on, piece, at }))
  } catch {
    // Blocked storage: the next page starts with the music off.
  }
}
