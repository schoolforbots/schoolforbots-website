import { avatarFromLook, el } from '../replays/people'
import type { Look } from '../live/look'
import { studentName } from './student-name'

interface Entry {
  label: string
  look: Look
  anonymous: boolean
  featured: boolean
}

/** A list separate from the scene. No positions, links or identity lookups. */
export function participantLegend(place: string, activity: string, entries: Entry[]) {
  const panel = el('section', 'ui-participant-legend')
  panel.setAttribute('aria-label', '活动图例')
  const details = el('strong', undefined, place + ' · ' + activity)
  const heading = el('div')
  heading.append(el('b', undefined, '本次活动参与者'), el('span', undefined, '人物为示意排列'))
  const list = el('ul')
  list.setAttribute('role', 'list')
  for (const entry of entries) {
    const item = el('li')
    if (entry.featured) {
      item.dataset.featured = ''
      item.append(el('span', 'sr-only', '重点参与者，'))
    }
    item.append(avatarFromLook(entry.look), studentName({ name: entry.label, anonymous: entry.anonymous }))
    list.append(item)
  }
  panel.append(details, heading, list)
  return panel
}
