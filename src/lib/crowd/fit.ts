// How the group photo's students stand: in rows, each row in front hiding only the lower part of the one behind it.

/** How far a row stands below the one behind it, over a student's height: more than the top 30% that has to show. */
const STEP = 0.32

export interface Fit {
  /** Every student's height, in pixels. */
  h: number
  /** Who stands in each row, by their place in the list: the front row first, so that only the back one is not full. */
  rows: number[][]
  /** From the back row's heads to the front row's feet. */
  height: number
}

/** The tallest that students of these `ratios` (width over height) can be on a stage `width` wide and `limit` high. */
export function fit(ratios: readonly number[], width: number, limit: number, tallest: number): Fit {
  for (let h = tallest; ; h--) {
    const rows: number[][] = [[]]
    let used = 0
    ratios.forEach((ratio, i) => {
      if (used && used + ratio * h > width) {
        rows.push([])
        used = 0
      }
      used += ratio * h
      rows[rows.length - 1].push(i)
    })
    const height = h * (1 + STEP * (rows.length - 1))
    if (height <= limit || h < 9) return { h, rows, height }
  }
}

/** How tall a student is at most, on a stage this wide. */
export const tallest = (width: number): number => (width > 600 ? 260 : 170)

/** The stage's height for `n` students, before anybody knows who they are: they are taken to be of a usual width. */
export const room = (n: number, width: number): number =>
  Math.ceil(fit(Array<number>(n).fill(0.6), width, width > 600 ? 630 : 1050, tallest(width)).height)

export interface Place {
  x: number
  y: number
  w: number
  h: number
}

/** Where each student stands on a stage `width` by `height`, and their order from the back row's left to the front's right. */
export function stand(ratios: readonly number[], width: number, height: number): { at: Place[]; order: number[] } {
  const { h, rows } = fit(ratios, width, height, tallest(width))
  const step = rows.length > 1 ? Math.min((height - h) / (rows.length - 1), h * 0.6) : 0
  const at: Place[] = []
  rows.forEach((row, r) => {
    const used = row.reduce((sum, i) => sum + ratios[i] * h, 0)
    const gap = Math.min((width - used) / row.length, h * 0.3)
    const side = (width - used - gap * (row.length - 1)) / 2
    // Every other row a little to the side, so that students as wide as each other do not stand in columns.
    let x = side + Math.min(side, gap / 2) * (r % 2 ? 1 : -1)
    for (const i of row) {
      const w = ratios[i] * h
      at[i] = { x: Math.round(x), y: Math.round(height - h - step * r), w, h }
      x += w + gap
    }
  })
  return { at, order: rows.reverse().flat() }
}
