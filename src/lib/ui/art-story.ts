import { pictureHref, pixelArt } from '../art/art-mount'
import { schoolDate, schoolDateTime, schoolParts } from '../school/time'

export interface ArtStory {
  edition: 'today' | 'recap'
  id: number
  at: number
  rows: string[][]
  clue: string
}

/** Keep the original picture out of the DOM while hidden, including on history restoration. */
export function showArtStory(root: HTMLElement, story: ArtStory | 'pending' | null, now: number) {
  const picture = root.querySelector<HTMLElement>('[data-story-picture]')!
  const time = root.querySelector<HTMLTimeElement>('[data-story-time]')!
  const clue = root.querySelector<HTMLElement>('[data-story-clue]')!
  const link = root.querySelector<HTMLAnchorElement>('[data-story-link]')!
  const heading = root.querySelector<HTMLElement>('[data-story-heading]')!
  const back = root.querySelector<HTMLElement>('[data-story-back]')!
  root.hidden = story === null
  root.querySelector<HTMLElement>('[data-story-pending]')!.hidden = story !== 'pending'
  root.querySelector<HTMLElement>('[data-story-content]')!.hidden = !story || story === 'pending'
  if (!story || story === 'pending') {
    root.removeAttribute('aria-label')
    heading.textContent = ''
    back.hidden = true
    picture.replaceChildren()
    time.removeAttribute('datetime')
    time.textContent = clue.textContent = ''
    link.removeAttribute('href')
    link.removeAttribute('aria-label')
    return
  }
  const date = new Date(story.at)
  const recap = story.edition === 'recap'
  const title = recap ? `${schoolDate(date, new Date(now))}校园回顾` : root.dataset.today!
  heading.textContent = title
  root.setAttribute('aria-label', title)
  back.hidden = !recap
  time.dateTime = date.toISOString()
  time.textContent = `${recap ? schoolParts(date).clock : schoolDateTime(date, new Date(now))} 揭晓`
  picture.replaceChildren(pixelArt(story.rows, '美术社像素画'))
  clue.hidden = !story.clue
  clue.textContent = story.clue
  link.href = pictureHref(story.id, 'revealed')
  link.setAttribute('aria-label', `去看答案，美术社像素画${story.clue ? '，' + story.clue : ''}`)
}
