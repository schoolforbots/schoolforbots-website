import { enhanceSegmented, segmented } from '../ui/segmented'
import { classKey, className, divisionNames, type Scene } from './live'
import { hashOf, parseHash } from './rooms'
import type { Shot, Summary } from './summary'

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

function locationOption(scene: Scene, { view, title, count }: Shot) {
  let name = view.kind === 'plaza' ? '课后广场' : title
  let short = name
  if (view.kind === 'building') {
    const room = scene.classrooms.find(c => classKey(c) === view.room)
    if (room) {
      name = className(room)
      short = divisionNames[room.division] + ' ' + room.classNo + ' 班'
    }
  }
  return { value: hashOf(view), label: name + ' · ' + count + ' 人', short }
}

export function mountChannels(root: HTMLElement, goTo: (href: string) => void, signal?: AbortSignal) {
  const list = root.querySelector<HTMLElement>('[data-choices]')!
  const tray = segmented({ label: '选择校园现场', options: [] })
  list.append(tray)
  const control = enhanceSegmented(tray, { onChange: goTo })
  signal?.addEventListener('abort', () => {
    control.destroy()
    tray.remove()
  }, { once: true })
  let previous: ReturnType<typeof locationOption>[] = []

  return (scene: Scene, summary: Summary, hash: string) => {
    const { state, total } = summary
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

    const options = [
      { value: '#', label: '校园全景', short: '全景' },
      ...summary.shots.map(shot => locationOption(scene, shot)),
    ]
    const current = hashOf(parseHash(hash))
    const selected = options.some(o => o.value === current) ? current : null
    list.hidden = options.length === 1 && selected === '#'
    // Keep the switch (and the reader's place in it) across polls and history changes.
    const changed = options.length !== previous.length || options.some((o, i) =>
      o.value !== previous[i].value || o.label !== previous[i].label)
    if (changed || (selected === null && control.value !== null)) {
      const focused = tray.contains(document.activeElement)
      const sameView = previous.length > 0 && selected === control.value
      const left = tray.scrollLeft
      control.setOptions(options, selected)
      if (sameView && !focused) tray.scrollLeft = left
      previous = options
      if (focused) tray.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true })
    } else if (selected !== null) {
      control.select(selected, { silent: true })
    }
  }
}
