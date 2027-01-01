// The ground behind the homepage's words that lie straight on the campus (components/home/Ground.astro). It is as good as
// solid under the words and 1px around them, and gets fainter towards its round edge.
export const GROUND = { light: [255, 253, 242], dark: [14, 20, 18] }

/** The rings the ground is made of, from the outside in, each laid over the ones before. */
const RINGS = [0.35, 0.5, 0.7]
export const GROUND_OPACITY = 1 - RINGS.reduce((through, a) => through * (1 - a), 1)

/** A `border-image`: drawn 5px beyond the words, in styles alone, so there is nothing to download. */
export function groundImage(colour: number[]): string {
  const rings = RINGS.map((a, i) => `<rect x='${i}' y='${i}' width='${48 - 2 * i}' height='${48 - 2 * i}' rx='${9 - i}' fill-opacity='${a}'/>`)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='48' height='48'><g fill='rgb(${colour.join()})'>${rings.join('')}</g></svg>`
  return `url("data:image/svg+xml,${svg.replaceAll('<', '%3C').replaceAll('>', '%3E')}") 16 fill/12px/5px`
}
