// Ties the music (music.ts) to its button and its line on the page, and opens the credits.
import { mountPopovers } from '../ui/popover'
import { campusMusic, type MusicNow } from './music'
import { PIECES } from './pieces'
import { musicLine, musicName, MUSIC_WORDS } from './words'

/** `touring`: the page opens with a tour under way. Called first of a page's scripts, so the music is asked for early. */
export function mountMusic(root: ParentNode = document, touring = false) {
  const button = root.querySelector<HTMLElement>('[data-music-button]')!
  const words = button.querySelector('[data-music-words]')!
  const line = root.querySelector('[data-music-line]')!
  const say = (node: Element, text: string) => node.textContent === text || (node.textContent = text)

  function changed(now: MusicNow) {
    button.dataset.state = now.state
    button.setAttribute('aria-pressed', String(now.state === 'on'))
    button.setAttribute('aria-label', musicName(now.state))
    say(words, MUSIC_WORDS[now.state])
    say(line, musicLine(now, now.piece ? PIECES[now.piece].credit.title : undefined))
  }
  const music = campusMusic({ changed, touring })
  button.addEventListener('click', music.press)
  // Pressed before this script came. If the music goes on from the last page, that is what was asked for.
  button.onclick = null
  if (button.hasAttribute('data-pressed') && button.dataset.state === 'off') music.press()
  mountPopovers(root)
  return music
}
