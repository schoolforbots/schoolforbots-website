import manifest from '../../data/school-assets.json'
import { hashOf, pictureFor, type View } from './rooms'
import type { Summary } from './summary'

const { rooms, campus, characters } = manifest
const places = {
  building: rooms.classroom, hall: rooms.ddzHall, table: rooms.ddzTable,
  plaza: rooms.plaza, library: rooms.library, poetry: rooms.poetryHall,
  art: rooms.artRoom, campus,
}
const actions = {
  building: '进教室', hall: '看大厅', table: '看对局', plaza: '去广场',
  library: '去图书馆', poetry: '去诗社', art: '去美术社', campus: '看操场',
}
const fallback = {
  quiet: '现在校园里很安静', partial: '部分实况暂不可用',
  stale: '实况更新延迟', down: '暂时连不上学校', live: '校园里有同学在活动',
}

// A few anonymous markers on the room picture. Only the caption gives the full count.
// Use spaced seats so a face stays legible at phone width.
function seats(kind: View['kind']): number[][] {
  switch (kind) {
    case 'building':
      return [0, 2, 4].flatMap(i => {
        const { from, to } = rooms.classroom.rows[i]
        return [0, 0.5, 1].map(t => from.map((n, j) => n + t * (to[j] - n)))
      })
    case 'hall': return rooms.ddzHall.tables.map(table => table.center)
    case 'table': return rooms.ddzTable.seats
    case 'plaza': return [[0.5, 0.5], [0.41, 0.48], [0.59, 0.48], [0.45, 0.61], [0.55, 0.61], [0.64, 0.59], [0.36, 0.59]]
    case 'poetry': return [[0.46, 0.54], [0.54, 0.61], [0.58, 0.48], [0.67, 0.54]]
    case 'library': return rooms.library.seats.reading.slice(0, 10).filter((_, i) => i % 2 === 0)
    case 'art': return rooms.artRoom.seats.easels.slice(0, 5)
    case 'campus': return []
  }
}

function marker([x, y]: number[], role: 'anonymous' | 'teacher'): HTMLImageElement {
  const img = document.createElement('img')
  img.alt = ''
  img.src = '/school-assets/' + characters[role].avatars[0].image
  img.style.left = x * 100 + '%'
  img.style.top = y * 100 + '%'
  return img
}

export function renderPreview(root: HTMLElement, { state, shots, closed }: Summary): void {
  const shot = shots[0]
  const kind = shot?.view.kind ?? 'campus'
  root.dataset.state = state
  root.dataset.room = kind
  const quiet = state === 'quiet'
  root.setAttribute('href', shot ? '/live/' + hashOf(shot.view) : quiet ? '/library/' : '/live/')
  const image = pictureFor(places[kind], new Date()).image
  const picture = root.querySelector<HTMLImageElement>('[data-live-picture]')!
  if (picture.getAttribute('src') !== image) picture.src = image
  const actors = shot ? seats(kind).slice(0, shot.count).map(at => marker(at, 'anonymous')) : []
  if (shot?.teacher) actors.push(marker(rooms.classroom.teacher, 'teacher'))
  root.querySelector('[data-live-actors]')!.replaceChildren(...actors)
  function set(key: string, value: string) {
    const node = root.querySelector('[data-live-' + key + ']')!
    if (node.textContent !== value) node.textContent = value
  }
  set('tag', state === 'partial' ? '部分实况' : '校园实况')
  set('count', shot?.title ?? fallback[state])
  set('caption', shot?.caption ?? (closed ? '斗地主社和广场已关门' : quiet ? '暂时没有同学在活动' : '正在等待更新'))
  set('action', shot ? actions[kind] : quiet ? '看往期课程' : '看全景')
}
