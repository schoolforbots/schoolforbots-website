import { describe, expect, it } from 'vitest'
import qqNumbers, { fillQQNumbers } from '../../../src/lib/content/hast-qq-numbers.mjs'
import { parentsGroup, site } from '../../../src/config/site'

const numbers = new Map(site.qqGroups.map((g) => [g.id, g.number]))

describe('the QQ group numbers in the pages', () => {
  it('writes the number of the group a token names', () => {
    expect(fillQQNumbers('进家长群（QQ 群 @qq-parents@）问', numbers)).toBe(`进家长群（QQ 群 ${parentsGroup.number}）问`)
    expect(fillQQNumbers('@qq-parents@ 和 @qq-students@', numbers)).toBe('1137264978 和 1131862087')
  })

  it('leaves text without a token alone', () => {
    expect(fillQQNumbers('写信到 help@schoolforbots.org', numbers)).toBeNull()
    expect(fillQQNumbers('没有群号', numbers)).toBeNull()
  })

  it('fails the build on a group that does not exist', () => {
    expect(() => fillQQNumbers('@qq-feedback@', numbers)).toThrow(/feedback/)
  })

  it('replaces the text nodes of a page', () => {
    const text = { type: 'text', value: 'QQ 群 @qq-parents@。' }
    const root = { type: 'root', children: [{ type: 'element', tagName: 'p', children: [text] }] }
    const replaced: unknown[] = []
    const plugin = qqNumbers(site.qqGroups)()
    plugin.before(root, { replaceNode: (node: unknown, parts: unknown[]) => replaced.push(node, parts) })
    expect(replaced).toEqual([text, [{ type: 'text', value: `QQ 群 ${parentsGroup.number}。` }]])
  })
})

describe('the site config', () => {
  it('has the parents group, named 家长群', () => {
    expect(parentsGroup).toMatchObject({ id: 'parents', name: '家长群' })
    expect(site.qqGroups.map((g) => g.id)).toEqual(['parents', 'students'])
  })
})
