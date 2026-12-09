// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { formatStudentNumber, splitStudentName, studentName, studentNameAttrs, studentNameLabel, studentNameParts, studentNameText } from '../../../src/lib/ui/student-name'

const parts = (el: HTMLElement) => ({
  name: el.querySelector('.ui-student-name__name')?.textContent ?? null,
  number: el.querySelector('.ui-student-name__number')?.textContent ?? null,
  heard: el.querySelector('.sr-only')?.textContent ?? null,
  title: el.title,
})

describe('formatStudentNumber', () => {
  it('# and at least 4 digits', () => {
    expect([1, 37, 1234, 12345].map(formatStudentNumber)).toEqual(['#0001', '#0037', '#1234', '#12345'])
  })
})

describe('splitStudentName', () => {
  it('takes the school number off the end of a name', () => {
    expect(splitStudentName('阿杰家的小鱼 #0037')).toEqual({ name: '阿杰家的小鱼', studentId: 37 })
    expect(splitStudentName('阿杰家的小鱼#37')).toEqual({ name: '阿杰家的小鱼', studentId: 37 })
    expect(splitStudentName('阿杰家的小鱼 ＃0037')).toEqual({ name: '阿杰家的小鱼', studentId: 37 })
    expect(splitStudentName('阿杰家的小鱼')).toEqual({ name: '阿杰家的小鱼', studentId: null })
    // Only a number at the end, after a name.
    expect(splitStudentName('团子66')).toEqual({ name: '团子66', studentId: null })
    expect(splitStudentName('#0037')).toEqual({ name: '#0037', studentId: null })
  })
})

describe('studentName', () => {
  it('the name, then the number on the same line, in a quiet small badge', () => {
    const el = studentName({ name: '阿杰家的小鱼', studentId: 37 })
    expect(el.tagName).toBe('SPAN')
    expect(el.className).toBe('ui-student-name')
    expect(parts(el)).toEqual({ name: '阿杰家的小鱼', number: '#0037', heard: '阿杰家的小鱼，学号 0037', title: '阿杰家的小鱼 #0037' })
    const n = el.querySelector<HTMLElement>('.ui-student-name__number')!
    expect([n.classList.contains('ui-badge'), n.dataset.tone, n.dataset.size]).toEqual([true, 'quiet', 'sm'])
    // What the eye sees is hidden from screen readers, which hear the sentence instead.
    expect([el.querySelector('.ui-student-name__name')!.getAttribute('aria-hidden'), n.getAttribute('aria-hidden')]).toEqual(['true', 'true'])
  })

  it('a name the school sent with its number on: the number once', () => {
    expect(parts(studentName({ name: '阿杰家的小鱼 #0037', studentId: 37 }))).toEqual({ name: '阿杰家的小鱼', number: '#0037', heard: '阿杰家的小鱼，学号 0037', title: '阿杰家的小鱼 #0037' })
    // No studentId: the number on the name, shown the same way.
    expect(parts(studentName({ name: '小林家的七七 #12' }))).toEqual({ name: '小林家的七七', number: '#0012', heard: '小林家的七七，学号 0012', title: '小林家的七七 #0012' })
  })

  it('anonymous, gone and the sparring partner: the name only, no badge, no #', () => {
    for (const p of [
      { name: '匿名同学', anonymous: true },
      { name: '已离校的同学', anonymous: true, studentId: null },
      { name: '陪练', anonymous: true },
      { name: '匿名同学', studentId: null },
      // Even with a number on the name, or a studentId given.
      { name: '匿名同学 #0037', anonymous: true, studentId: 37 },
    ]) {
      const el = studentName(p)
      const shown = p.name.replace(/ #\d+$/, '')
      expect(parts(el)).toEqual({ name: shown, number: null, heard: shown, title: shown })
      expect(el.querySelector('.ui-badge')).toBeNull()
      expect(el.textContent).not.toContain('#')
      expect(el.children).toHaveLength(2)
    }
  })

  it('a long name: cut by the styles, the full text in the title and for screen readers', () => {
    const long = '一位名字特别特别长的家长家的一个名字也特别特别长的机器人'
    const el = studentName({ name: long, studentId: 88 })
    expect(parts(el)).toEqual({ name: long, number: '#0088', heard: `${long}，学号 0088`, title: `${long} #0088` })
  })

  it('its words as text', () => {
    expect(studentNameText({ name: '阿杰家的小鱼', studentId: 37 })).toBe('阿杰家的小鱼 #0037')
    expect(studentNameText({ name: '阿杰家的小鱼 #0037' })).toBe('阿杰家的小鱼 #0037')
    expect(studentNameText({ name: '匿名同学', anonymous: true })).toBe('匿名同学')
    expect(studentNameLabel({ name: '阿杰家的小鱼', studentId: 37 })).toBe('阿杰家的小鱼，学号 0037')
    expect(studentNameParts({ name: '陪练', studentId: null }).number).toBeNull()
  })

  it('runs a long name on by default; cut only when asked, with the full name in a tooltip for the eye (tip) or none (plain)', () => {
    const free = studentName({ name: '阿杰家的小鱼', studentId: 37 })
    expect(free.hasAttribute('data-cut')).toBe(false)
    expect(free.hasAttribute('tabindex')).toBe(false)
    expect(free.querySelector('.ui-tooltip')).toBeNull()
    const tip = studentName({ name: '阿杰家的小鱼', studentId: 37, cut: 'tip' })
    expect(tip.dataset.cut).toBe('tip')
    expect(tip.classList.contains('ui-tooltip-host')).toBe(true)
    expect(tip.getAttribute('tabindex')).toBe('0')
    const card = tip.querySelector('.ui-tooltip')!
    expect(card.textContent).toBe('阿杰家的小鱼 #0037')
    expect(card.getAttribute('aria-hidden')).toBe('true')
    expect(parts(tip).number).toBe('#0037')
    // Two cut names never share a tooltip id.
    expect(studentName({ name: '小林家的七七', studentId: 12, cut: 'tip' }).querySelector('.ui-tooltip')!.id).not.toBe(card.id)
    const plain = studentName({ name: '阿杰家的小鱼', studentId: 37, cut: 'plain' })
    expect(plain.dataset.cut).toBe('plain')
    expect(plain.hasAttribute('tabindex')).toBe(false)
    expect(plain.querySelector('.ui-tooltip')).toBeNull()
  })

  it('the same class and title as StudentName.astro spreads', () => {
    expect(studentNameAttrs({ name: '阿杰家的小鱼', studentId: 37, className: 'who' })).toEqual({ class: 'ui-student-name who', title: '阿杰家的小鱼 #0037' })
    expect(studentName({ name: '阿杰家的小鱼', studentId: 37, className: 'who' }).className).toBe('ui-student-name who')
  })
})
