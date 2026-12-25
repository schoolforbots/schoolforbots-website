// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { dropDraft, hasDraft, saveDraft, takeDraft, type Draft } from '../../../src/lib/parent/questionnaire-draft'

const draft: Draft = { account: 'parent_1', version: 1, answers: { one: 'b', many: ['x'], words: '话' }, sent: { key: 'k', answers: { one: 'a', many: [], words: null } } }
const left = () => Object.keys(sessionStorage)

describe('answers put aside when the sign-in ran out', () => {
  beforeEach(() => sessionStorage.clear())

  it('come back once, with the submission they may already be', () => {
    expect(saveDraft(draft)).toBe(true)
    expect(hasDraft()).toBe(true)
    expect(takeDraft('parent_1', 1)).toEqual(draft)
    expect(left()).toEqual([])
    expect(takeDraft('parent_1', 1)).toBeNull()
  })

  it.each([
    ['another parent', 'parent_2', 1],
    ['other questions', 'parent_1', 2],
  ])('are dropped, not given, for %s', (_, account, version) => {
    saveDraft(draft)
    expect(takeDraft(account, version)).toBeNull()
    expect(left()).toEqual([])
  })

  it('are dropped when they cannot be read', () => {
    for (const bad of ['{', 'null', JSON.stringify({ ...draft, answers: { one: 1 } })]) {
      sessionStorage.setItem('sfb-questionnaire', bad)
      expect(takeDraft('parent_1', 1)).toBeNull()
      expect(left()).toEqual([])
    }
  })

  it('come back without the submission when only that cannot be read', () => {
    sessionStorage.setItem('sfb-questionnaire', JSON.stringify({ ...draft, sent: { key: 1 } }))
    expect(takeDraft('parent_1', 1)).toEqual({ ...draft, sent: null })
  })

  it('says so when the browser keeps nothing, and never throws', () => {
    expect(saveDraft(draft, null)).toBe(false)
    const full = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') }, removeItem: () => { throw new Error('blocked') } } as unknown as Storage
    expect(saveDraft(draft, full)).toBe(false)
    expect(hasDraft(full)).toBe(false)
    expect(takeDraft('parent_1', 1, full)).toBeNull()
    expect(() => dropDraft(full)).not.toThrow()
  })
})
