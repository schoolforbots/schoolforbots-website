// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { renderPreview } from '../../../src/lib/live/preview'
import type { Shot } from '../../../src/lib/live/summary'

function card() {
  const root = document.createElement('a')
  root.innerHTML = '<img data-live-picture>' + ['actors', 'tag', 'count', 'caption', 'action', 'context']
    .map(key => '<span data-live-' + key + '></span>').join('')
  return root
}
const lesson: Shot = {
  view: { kind: 'building', division: 'junior', room: 'junior-evening-2' },
  title: '初中部正在答疑', caption: '9 名学生在教室', count: 9, teacher: true,
}

describe('campus window', () => {
  it('opens the room in one step, drawing only generic markers and the teacher', () => {
    const root = card()
    renderPreview(root, { state: 'live', total: 9, shots: [lesson] })
    expect(root.getAttribute('href')).toBe('/live/#junior/junior-evening-2')
    expect(root.querySelectorAll('img[src$="other.webp"]')).toHaveLength(9)
    expect(root.querySelectorAll('img[src$="teacher.webp"]')).toHaveLength(1)
    expect(root.textContent).toContain(lesson.title)
    renderPreview(root, { state: 'partial', total: null, shots: [{...lesson, teacher: false, count: 1, title: '自习', caption: '1 名学生在教室'}] })
    expect(root.querySelectorAll('[data-live-actors] img')).toHaveLength(1)
    expect(root.querySelector('img[src$="teacher.webp"]')).toBeNull()
    expect(root.textContent).toContain('部分实况')
  })

  it.each(['down', 'stale', 'partial'] as const)('clears previous scenes on %s without declaring a quiet campus', state => {
    const root = card()
    renderPreview(root, { state: 'live', total: 9, shots: [lesson] })
    renderPreview(root, { state, total: null, shots: [] })
    expect(root.querySelector('[data-live-actors] img')).toBeNull()
    expect(root.getAttribute('href')).toBe('/live/')
    expect(root.textContent).not.toMatch(/安静|没有同学|答疑/)
  })

  it('offers earlier lessons only on confirmed quiet snapshots', () => {
    const root = card()
    renderPreview(root, { state: 'quiet', total: 0, shots: [] })
    expect(root.getAttribute('href')).toBe('/library/')
    expect(root.textContent).toContain('看往期课程')
  })
})
