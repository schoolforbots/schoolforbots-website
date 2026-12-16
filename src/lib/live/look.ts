// A figure's look on the live campus: its round avatar's picture and colours (from the assets' manifest). Apart from
// the map so other pages (the playground's replay) dress their people the same way without the map's code.
import manifest from '../../data/school-assets.json'
import type { Figure } from './live'

const palette = manifest.palette as Record<string, string>
const ASSETS = '/school-assets/'

export interface Look {
  image: string
  background: string
  border: string
}

type Character = { avatars: { image: string }[]; colors: { background: string; border: string } }
type AiTypeLook = { avatars: { image: string }[]; default: { background: string; border: string } }

/**
 * A figure's picture and colours. Teachers, sparring bots and anonymous students wear their fixed character; a named
 * student wears their robot type's first avatar (an unknown type the fallback type's), in the colours their owner
 * chose, each one the page does not know falling back to the type's default.
 */
export function look(f: Pick<Figure, 'kind' | 'aiType' | 'avatar'>): Look {
  if (f.kind !== 'student') {
    const c = (manifest.characters as Record<string, Character>)[f.kind]
    return { image: ASSETS + c.avatars[0].image, background: palette[c.colors.background], border: palette[c.colors.border] }
  }
  const types = manifest.aiTypes as Record<string, AiTypeLook>
  const t = types[f.aiType ?? ''] ?? types[manifest.fallbackAiType]
  const color = (chosen: string | null | undefined, fallback: string) => palette[chosen ?? ''] ?? palette[fallback]
  return {
    image: ASSETS + t.avatars[0].image,
    background: color(f.avatar?.background, t.default.background),
    border: color(f.avatar?.border, t.default.border),
  }
}

/** Only the public picture and palette go into the DOM. */
export function dressAvatar(node: HTMLElement, figure: Figure): void {
  const l = look(figure)
  node.style.setProperty('--figure-bg', l.background)
  node.style.setProperty('--figure-border', l.border)
  const img = node.querySelector('img')
  if (img && img.getAttribute('src') !== l.image) img.src = l.image
}

export function avatarBody(figure: Figure): HTMLElement {
  const body = document.createElement('span')
  body.className = 'live-avatar'
  const img = document.createElement('img')
  img.alt = ''
  img.decoding = 'async'
  body.append(img)
  dressAvatar(body, figure)
  return body
}
