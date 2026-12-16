import { button, setButtonLabel } from '../ui/button'
import { classKey, type Scene } from './live'
import { hashOf, parseHash } from './rooms'
import type { Summary } from './summary'

const labels = { live: '实时', quiet: '实时', partial: '部分可用', down: '连不上', stale: '更新延迟' }

function description(scene: Scene, summary: Summary, hash: string): string {
  const view = parseHash(hash)
  const href = hashOf(view)
  if (href === '#' && hash && hash !== '#' && hash !== '#panel-map') return '找不到这个地点，已显示校园全景。'
  if (summary.state === 'down' || summary.state === 'stale') return '暂时无法确认现场，正在自动重试。'
  const shot = summary.shots.find(s => hashOf(s.view) === href)
  if (shot) return shot.title + ' · ' + shot.caption
  if (summary.state === 'partial') return '还有部分实况暂时读不到，正在自动重试。'
  if (view.kind === 'table' && !scene.tables.some(t => t.tableId === view.tableId)) return '这桌已经散了，正在显示社团大厅。'
  if (view.kind === 'building' && view.room && !scene.classrooms.some(c => classKey(c) === view.room)) return '这间教室的实况已结束，正在显示该学部。'
  if (summary.state === 'quiet') return summary.closed ? '现在没有学生在活动，斗地主社和广场已关门。' : '现在没有学生在活动。'
  if (view.kind !== 'campus' && view.kind !== 'hall' && view.kind !== 'building' && view.kind !== 'table') return '这里暂时没有活动，可以看看其他地点。'
  return ''
}

export function renderChannels(root: HTMLElement, scene: Scene, summary: Summary, hash: string): void {
  const { state, total, shots } = summary
  const status = root.querySelector<HTMLElement>('[data-live-status]')!
  status.dataset.state = state === 'quiet' ? 'live' : state
  const text = (node: Element, value: string) => {
    if (node.textContent !== value) node.textContent = value
  }
  text(status.querySelector('span')!, labels[state])
  const dorm = scene.dorm === null ? '' : ' · ' + scene.dorm + ' 名在宿舍'
  text(root.querySelector('[data-live-count]')!, total === null ? '活动总人数待确认' : total + ' 名在活动' + dorm)
  text(root.querySelector('[data-channel-note]')!, description(scene, summary, hash))
  root.querySelector<HTMLElement>('[data-archive]')!.hidden = state !== 'quiet'
  const list = root.querySelector<HTMLElement>('[data-choices]')!
  const links = new Map(Array.from(list.querySelectorAll('a'), a => [a.getAttribute('href')!, a]))
  const choices = new Map([['#', '校园全景']])
  for (const s of shots) choices.set(hashOf(s.view), s.title + ' · ' + s.count + ' 人')
  // Keep existing links in place across polls so a focused control stays under the user's finger.
  for (const [href, label] of choices) {
    let link = links.get(href)
    if (!link) {
      link = button({ label, href, variant: 'secondary', size: 'sm' }) as HTMLAnchorElement
      link.dataset.mapGo = ''
      list.append(link)
    } else if (link.textContent !== label) setButtonLabel(link, label)
    if (href === hashOf(parseHash(hash))) {
      if (!link.hasAttribute('aria-current')) {
        link.setAttribute('aria-current', 'location')
        if (link.offsetLeft + link.offsetWidth > list.scrollLeft + list.clientWidth || link.offsetLeft < list.scrollLeft) {
          list.scrollLeft = Math.max(0, link.offsetLeft - 8)
        }
      }
    } else link.removeAttribute('aria-current')
  }
  for (const [href, link] of links) {
    if (choices.has(href)) continue
    if (link === document.activeElement) list.querySelector('a')?.focus({ preventScroll: true })
    link.remove()
  }
}
