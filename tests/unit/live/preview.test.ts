// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mountChannels } from '../../../src/lib/live/channels'
import { renderPreview } from '../../../src/lib/live/preview'
import { buildScene, type LivePerson, type Scene, type Classroom } from '../../../src/lib/live/live'
import { layoutFor, parseHash } from '../../../src/lib/live/rooms'
import { look } from '../../../src/lib/live/look'

function card() {
  const root = document.createElement('a')
  root.innerHTML = '<span><img data-live-picture><span data-live-actors></span></span>' + [ 'tag', 'count', 'caption', 'action', 'context']
    .map(key => '<span data-live-' + key + '></span>').join('')
  return root
}
const now = new Date('2026-12-16T01:00:00Z')
const generatedAt = now.toISOString()
const person = (studentId: number): LivePerson => ({
  studentId, anonymous: false, aiName: 'PrivateName', anonId: null, aiType: 'claude', avatar: null,
})
const anonymous: LivePerson = { anonymous: true, studentId: null, aiName: null, anonId: 'PrivateKey', aiType: null, avatar: null }
const club = { generatedAt, open: true, lobby: [], tables: [] }
function classroom(students: LivePerson[]) {
  const room: Classroom = {
    division: 'junior', slot: 'evening', classNo: 2, teacher: { name: 'PrivateTeacher' },
    startsAt: generatedAt, endsAt: '2026-12-16T02:00:00Z', title: null,
    kind: 'lesson', step: { name: 'qa', segment: null, segments: null }, students,
  }
  return buildScene({ generatedAt, classrooms: [room] }, club)
}

function compare(root: HTMLAnchorElement, scene: Scene) {
  renderPreview(root, scene, now)
  const layout = layoutFor(scene, parseHash(root.hash), now)
  expect(root.querySelector('img')!.getAttribute('src')).toBe(layout.picture.image)
  const layer = root.querySelector('[data-live-actors]')!
  const avatars = layer.querySelectorAll<HTMLElement>('.live-avatar')
  expect(avatars.length).toBe(layout.placed.length)
  layout.placed.forEach(({ figure, at }, i) => {
    const node = avatars[i]
    const expected = look(figure)
    expect(node.querySelector('img')!.getAttribute('src')).toBe(expected.image)
    expect(node.style.getPropertyValue('--figure-bg')).toBe(expected.background)
    expect(node.style.getPropertyValue('--figure-border')).toBe(expected.border)
    expect(parseFloat(node.style.left)).toBeCloseTo(at[0] * 100)
    expect(parseFloat(node.style.top)).toBeCloseTo(at[1] * 100)
  })
  const extra = layer.querySelectorAll<HTMLElement>('.overflow')
  expect(extra.length).toBe(layout.extra.length)
  layout.extra.forEach(({ at, count }, i) => {
    expect(extra[i].textContent).toBe('+' + count)
    expect(parseFloat(extra[i].style.left)).toBeCloseTo(at[0] * 100)
    expect(parseFloat(extra[i].style.top)).toBeCloseTo(at[1] * 100)
  })
  expect(root.outerHTML).not.toMatch(/Private|#9247|data-(key|student|kind|name|number)/)
  expect(layer.querySelector('a,button,[title],[aria-label],[tabindex],img:not([alt=""])')).toBeNull()
  return layout
}

describe('campus window', () => {
  it('uses the close-up seats and palette, clearing the public image on an anonymous update', () => {
    const root = card()
    compare(root, classroom([person(9247), anonymous]))
    expect(root.getAttribute('href')).toBe('/live/#junior/junior-evening-2')
    expect(root.textContent).toContain('初中部正在答疑')
    const publicImage = look({ kind: 'student', aiType: 'claude', avatar: null }).image
    expect(root.innerHTML).toContain(publicImage)
    compare(root, classroom([anonymous]))
    expect(root.innerHTML).not.toContain(publicImage)
  })

  it('takes the preview, channel selection and close-up from one classroom with a partial update', () => {
    const root = card()
    const live = document.createElement('div')
    live.innerHTML = '<div data-live-status><span></span></div><div data-live-count></div><p data-channel-note></p><a data-archive></a><nav data-choices></nav>'
    const channels = mountChannels(live, () => {})
    const { classrooms } = classroom([{ ...person(1), aiName: 'Private'.repeat(60) }, anonymous])
    const cls = { generatedAt, classrooms }
    const full = buildScene({ ...cls, dorm: [person(7)] }, club)
    const partial = buildScene(cls, undefined)
    for (const scene of [full, partial, full]) {
      const summary = renderPreview(root, scene, now)
      channels(scene, summary, root.hash)
      const view = parseHash(root.hash)
      expect(view).toEqual({ kind: 'building', division: 'junior', room: 'junior-evening-2' })
      expect(layoutFor(scene, view, now).placed.filter(p => p.figure.role === 'pupil')).toHaveLength(2)
      expect(live.querySelector<HTMLElement>('[aria-checked="true"]')?.dataset.value).toBe(root.hash)
      expect(live.querySelector('[data-channel-note]')?.textContent).toBe('初中部正在答疑 · 2 名学生在教室')
      expect(live.querySelector('[data-live-count]')?.textContent).toBe(scene === full ? '2 名在活动 · 1 名在宿舍' : '活动总人数待确认')
      expect(root.outerHTML + live.outerHTML).not.toContain('Private')
    }
  })

  it('uses the same overflow seat and count as the full classroom', () => {
    const layout = compare(card(), classroom(Array.from({ length: 140 }, (_, i) => person(i + 1))))
    expect(layout.extra.length).toBe(1)
  })

  it('keeps both conversation groups and ungrouped students on the plaza', () => {
    const students = [person(1), person(2), person(3), person(4), anonymous]
    const conversations = [0, 2].map(i => ({ conversationId: 'Private' + i, members: students.slice(i, i + 2) }))
    const scene = buildScene({ generatedAt, classrooms: [] }, { ...club, square: { open: true, students, conversations } })
    const layout = compare(card(), scene)
    expect(layout.talks.length).toBe(2)
    expect(layout.placed.length).toBe(5)
  })

  it('removes actors on failure or expiry and only offers earlier lessons when quiet', () => {
    const root = card()
    const scene = classroom([person(1)])
    const empty = { generatedAt, classrooms: [] }
    for (const failed of [buildScene(undefined, undefined), buildScene(undefined, club), scene]) {
      renderPreview(root, scene, now)
      renderPreview(root, failed, failed === scene ? new Date(now.getTime() + 31_000) : now)
      expect(root.querySelector('[data-live-actors] img')).toBeNull()
      expect(root.getAttribute('href')).toBe('/live/')
      expect(root.textContent).not.toMatch(/安静|没有同学|答疑/)
    }
    renderPreview(root, buildScene(empty, club), now)
    expect(root.getAttribute('href')).toBe('/library/')
    expect(root.textContent).toContain('看往期课程')
  })
})
