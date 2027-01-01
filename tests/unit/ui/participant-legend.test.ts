// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { MOST_FIGURES, participantLegend, PERSON_ICON } from '../../../src/lib/ui/participant-legend'

it('writes the number out, and draws at most ten figures that tell nobody apart', () => {
  const few = participantLegend('广场', '交流', 3)
  expect(few.textContent).toBe('广场 · 交流3 位同学参加人物为示意排列')
  expect(few.querySelectorAll('svg')).toHaveLength(3)
  const many = participantLegend('小学部教室', '上课', 128)
  const figures = many.querySelector('.ui-participant-legend__figures')!
  expect(figures.querySelectorAll('svg')).toHaveLength(MOST_FIGURES)
  expect(figures.textContent).toBe('+118')
  expect(figures.getAttribute('aria-hidden')).toBe('true')
  expect(new Set(Array.from(figures.querySelectorAll('svg'), (svg) => svg.outerHTML)).size).toBe(1)
  expect(many.querySelector('img, a, [title]')).toBeNull()
})

it("is Lucide's user-round", () => {
  const file = readFileSync('node_modules/@lucide/astro/src/icons/user-round.ts', 'utf8')
  expect(file).toContain(JSON.stringify(PERSON_ICON))
})
