import { expect, test } from 'vitest'
import { showRename } from '../../src/lib/rename'

test('a pending announcement appears only in preview', () => {
  expect(showRename(null, 0, true)).toBe(true)
  expect(showRename(null, 0, false)).toBe(false)
})

test('one calendar month from midnight in school time, including shorter months', () => {
  const visible = (now: string) => showRename('2027-01-31', Date.parse(now), false)
  expect(visible('2027-01-30T15:59:59Z')).toBe(false)
  expect(visible('2027-01-30T16:00:00Z')).toBe(true)
  expect(visible('2027-02-27T15:59:59Z')).toBe(true)
  expect(visible('2027-02-27T16:00:00Z')).toBe(false)
  expect(showRename('2026-12-18', Date.parse('2027-01-17T16:00:00Z'), false)).toBe(false)
})
