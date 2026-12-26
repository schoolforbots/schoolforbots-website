// The colours of the homepage seasons. The canvas cannot follow CSS variables,
// so they live here.
import type { Season } from './season'

export type Theme = 'light' | 'dark'

/** Each falling shape is shaded from the first colour of a pair to the second. */
export const PARTICLES: Record<Theme, Record<Season, [inner: string, outer: string][]>> = {
  light: {
    spring: [
      ['#FCE4EA', '#F2A9BC'],
      ['#FDEBEF', '#F5BACA'],
      ['#FAD6DF', '#EC98AE'],
    ],
    summer: [
      ['#B5DB86', '#79B152'],
      ['#A6D178', '#669F43'],
      ['#C3E296', '#86BC5C'],
    ],
    autumn: [
      ['#FBC062', '#F09A33'],
      ['#F8CF6A', '#ECA83A'],
      ['#FAB45A', '#E58A2A'],
    ],
    winter: [
      ['#FFFFFF', '#AFC2D4'],
      ['#FFFFFF', '#BCCBDA'],
    ],
  },
  dark: {
    spring: [
      ['#F6CDD8', '#D98CA2'],
      ['#F2BFCB', '#C97A92'],
    ],
    summer: [
      ['#9CC77A', '#5B8A42'],
      ['#8AB86A', '#4F7B39'],
    ],
    autumn: [
      ['#F9B85A', '#D88A2C'],
      ['#F2C35E', '#C98024'],
    ],
    winter: [
      ['#FFFFFF', '#DDE4E8'],
      ['#FFFFFF', '#C9D3DA'],
    ],
  },
}
