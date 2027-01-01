// The two pieces of music of the live campus and the campus observer, and which of them is for now. The hours are the
// campus picture's (the assets manifest gives both), so the music changes with the picture.
import data from '../../data/school-music.json'
import { inHours } from '../live/scene'
import { schoolParts } from '../school/time'

export interface Piece {
  audio: string
  hours: string
  seconds: number
  bytes: number
  sha256: string
  credit: {
    title: string
    artist: string
    composer: string | null
    source: string
    license: string
    licenseUrl: string
    changes: string
  }
}
export type PieceKey = keyof typeof data.scenes

export const PIECES: Record<PieceKey, Piece> = data.scenes
export const isPiece = (key: unknown): key is PieceKey => typeof key === 'string' && Object.hasOwn(PIECES, key)
export const pieceUrl = (key: PieceKey) => `/school-assets/${PIECES[key].audio}`

/** The piece for this moment, by Beijing time whatever the device's zone. */
export function pieceFor(now: Date): PieceKey {
  const [h, m] = schoolParts(now).clock.split(':').map(Number)
  const keys = Object.keys(PIECES) as PieceKey[]
  return keys.find((key) => inHours(PIECES[key].hours, h * 60 + m)) ?? 'night'
}
