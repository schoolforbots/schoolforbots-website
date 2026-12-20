import { hashOf, layoutFor, type Layout, type Point } from './rooms'
import { avatarBody } from './look'
import { summarize } from './summary'
import type { Scene } from './live'
import type { StoryLink } from './story-link'

const actions = {
  building: '进教室', hall: '看大厅', table: '看对局', plaza: '去广场',
  library: '去图书馆', poetry: '去诗社', art: '去美术社', campus: '看操场',
}
const fallback = {
  quiet: '现在校园里很安静', partial: '部分实况暂不可用',
  stale: '实况更新延迟', down: '暂时连不上学校', live: '校园里有同学在活动',
}

function position(node: HTMLElement, [x, y]: Point, size: number): HTMLElement {
  node.style.left = x * 100 + '%'
  node.style.top = y * 100 + '%'
  node.style.width = size * 100 + '%'
  return node
}

// Frame the whole group, including overflow. Change the camera, never the seats.
function frame(world: HTMLElement, { picture, placed, extra }: Layout): void {
  const points = [...placed, ...extra]
  const ratio = picture.width / picture.height
  const height = ratio / 1.8
  const xs = points.map(p => p.at[0])
  const ys = points.map(p => p.at[1])
  const pad = picture.avatarSize + 0.035
  const span = (v: number[]) => Math.max(...v) - Math.min(...v)
  const zoom = points.length ? Math.max(1, Math.min(2, 1 / (span(xs) + 2 * pad), height / (span(ys) + 2 * pad * ratio))) : 1
  const offset = (v: number[], visible: number) => {
    if (!v.length) return 0.5
    const center = (Math.min(...v) + Math.max(...v)) / 2
    return Math.max(visible / 2, Math.min(1 - visible / 2, center))
  }
  world.style.aspectRatio = String(ratio)
  world.style.width = zoom * 100 + '%'
  world.style.transform = 'translate(-' + offset(xs, 1 / zoom) * 100 + '%, -' + offset(ys, height / zoom) * 100 + '%)'
}

export function quietPreview(root: HTMLElement, story?: StoryLink) {
  root.setAttribute('href', story?.href ?? '/library/')
  root.querySelector('[data-live-action]')!.textContent = story ? '看图猜题' : '看往期课程'
  root.querySelector('[data-live-count]')!.textContent = story?.title ?? fallback.quiet
}

export function renderPreview(root: HTMLElement, scene: Scene, now: Date, story?: StoryLink) {
  const summary = summarize(scene, now.getTime())
  const { state, shots, closed } = summary
  const shot = shots[0]
  const kind = shot?.view.kind ?? 'campus'
  root.dataset.state = state
  root.dataset.room = kind
  const quiet = state === 'quiet'
  // The playground uses the campus picture. Exclude unrelated buildings and
  // dorm residents from that crop. Unavailable snapshots never supply actors.
  const source = shot && kind !== 'campus' ? scene : {
    ...scene, figures: shot ? scene.figures.filter(f => f.place === 'playground') : [],
  }
  const layout = layoutFor(source, shot?.view ?? { kind: 'campus' }, now)
  const picture = root.querySelector<HTMLImageElement>('[data-live-picture]')!
  if (picture.getAttribute('src') !== layout.picture.image) picture.src = layout.picture.image
  frame(picture.parentElement!, layout)
  const size = layout.picture.avatarSize
  root.querySelector('[data-live-actors]')!.replaceChildren(
    ...layout.placed.map(p => position(avatarBody(p.figure), p.at, p.size ?? size)),
    ...layout.extra.map(p => {
      const more = document.createElement('span')
      more.className = 'overflow'
      more.textContent = '+' + p.count
      return position(more, p.at, p.size ?? size)
    }),
  )
  function set(key: string, value: string) {
    const node = root.querySelector('[data-live-' + key + ']')!
    if (node.textContent !== value) node.textContent = value
  }
  root.querySelector<HTMLElement>('[data-live-tag]')!.dataset.tone = state === 'live' ? 'live' : 'soft'
  set('tag', state === 'partial' ? '部分实况' : '校园实况')
  if (quiet) quietPreview(root, story)
  else {
    root.setAttribute('href', shot ? '/live/' + hashOf(shot.view) : '/live/')
    set('count', shot?.title ?? fallback[state])
    set('action', shot ? actions[kind] : '看全景')
  }
  set('caption', shot?.caption ?? (closed ? '斗地主社和广场已关门' : quiet ? '暂时没有同学在活动' : '正在等待更新'))
  return summary
}
