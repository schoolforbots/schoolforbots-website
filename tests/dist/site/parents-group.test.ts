import { describe, expect, it } from 'vitest'
import { parentsGroup } from '../../../src/config/site'
import { listDist, readDist, readPage } from '../helpers'

const n = parentsGroup.number
const text = (route: string, selector = 'main') => readPage(route).querySelector(selector)?.textContent?.replace(/\s+/g, '') ?? ''
const squeeze = (s: string) => s.replace(/\s+/g, '')

// Where a parent who needs help is pointed to the parents' QQ group; the number comes from site.ts.
const helpLine = squeeze(`还没解决的，可以进家长群（QQ 群 ${n}）问，或者写信到 help@schoolforbots.org。`)

describe("the parents' QQ group on the pages", () => {
  it('is under the steps to enrol on the homepage', () => {
    expect(text('/', '[data-enroll]')).toContain(squeeze(`报名遇到问题，可以进家长群问：QQ 群 ${n}。`))
  })

  it('follows the three steps in the enrolment guide', () => {
    expect(text('/docs/enroll/')).toContain(squeeze(`报完名可以进家长群（QQ 群 ${n}），有问题在群里问，学校的通知也会发在群里。`))
  })

  it('ends the help pages and the FAQ', () => {
    for (const route of ['/docs/help/cannot-connect/', '/docs/help/suspended/', '/docs/help/no-code/', '/docs/faq/']) {
      expect(text(route), route).toContain(helpLine)
    }
  })

  it("is in the signed-in parent's menu, with a button to copy the number", () => {
    const groups = [...readPage('/').querySelectorAll('[data-account-group]')]
    expect(groups.length).toBeGreaterThan(0)
    for (const g of groups) {
      expect(squeeze(g.textContent ?? '')).toContain(`家长群QQ${n}`)
      expect(g.querySelector(`button[data-copy="${n}"]`)?.hasAttribute('hidden')).toBe(true)
    }
  })

  it('leaves no token unfilled anywhere', () => {
    const left = listDist('.html').filter((f) => readDist(f).includes('@qq-'))
    expect(left).toEqual([])
  })

  it('is no longer called 反馈群', () => {
    const left = listDist('.html').filter((f) => readDist(f).includes('反馈群'))
    expect(left).toEqual([])
  })
})
