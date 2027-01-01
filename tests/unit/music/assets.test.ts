import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import pictures from '../../../src/data/school-assets.json'
import { PIECES, pieceFor } from '../../../src/lib/music/pieces'

const folder = new URL('../../../public/school-assets/', import.meta.url)
const pieces = Object.entries(PIECES)

describe('the music files', () => {
  it.each(pieces)('%s is the file the list says, and small enough', (_, piece) => {
    const file = readFileSync(new URL(piece.audio, folder))
    expect(file.length).toBe(piece.bytes)
    expect(createHash('sha256').update(file).digest('hex')).toBe(piece.sha256)
    expect(file.length).toBeLessThanOrEqual(2_500_000)
  })

  it('are 4 MB together at most, under a licence of their own', () => {
    expect(pieces.reduce((sum, [, p]) => sum + p.bytes, 0)).toBeLessThanOrEqual(4_000_000)
    const licence = readFileSync(new URL('music/LICENSE.md', folder), 'utf8')
    for (const [, { credit }] of pieces) {
      expect(credit).toMatchObject({ artist: 'Kevin MacLeod', license: 'CC BY 4.0' })
      expect(licence).toContain(credit.title)
      expect(licence).toContain(credit.source)
    }
  })

  it('change at the hours the campus picture does', () => {
    for (const [key, { hours }] of pieces) expect(hours).toBe(pictures.campus.scenes[key as 'day' | 'night'].hours)
    const at = (time: string) => pieceFor(new Date(`2027-01-14T${time}+08:00`))
    expect(['05:59:59', '06:00:00', '17:59:59', '18:00:00', '00:00:00'].map(at)).toEqual(['night', 'day', 'day', 'night', 'night'])
  })
})
