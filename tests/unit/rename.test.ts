import { expect, test } from 'vitest'
import { renameDay, renameSpan } from '../../src/lib/rename'

const shows = (day: string | null, now: string, preview = false) => {
  const [from, until] = renameSpan(day, preview)
  return Date.parse(now) >= from && Date.parse(now) < until
}

test('a pending announcement appears only in preview', () => {
  expect(shows(null, '2026-12-01T00:00:00Z', true)).toBe(true)
  expect(shows(null, '2026-12-01T00:00:00Z')).toBe(false)
  expect(shows('soon', '2026-12-01T00:00:00Z', true)).toBe(false)
  // As the page's inline script gets them.
  expect(JSON.parse(JSON.stringify(renameSpan(null, true)))).toEqual(renameSpan(null, true))
})

test('one calendar month from midnight in school time, including shorter months', () => {
  expect(shows('2027-01-31', '2027-01-30T15:59:59Z')).toBe(false)
  expect(shows('2027-01-31', '2027-01-30T16:00:00Z')).toBe(true)
  expect(shows('2027-01-31', '2027-02-27T15:59:59Z')).toBe(true)
  expect(shows('2027-01-31', '2027-02-27T16:00:00Z')).toBe(false)
  expect(shows('2026-12-18', '2027-01-17T16:00:00Z')).toBe(false)
})

test('the notice of the new name: from December 21 until January 21', () => {
  expect(renameSpan(renameDay, false)).toEqual([Date.parse('2026-12-21T00:00:00+08:00'), Date.parse('2027-01-21T00:00:00+08:00')])
})
