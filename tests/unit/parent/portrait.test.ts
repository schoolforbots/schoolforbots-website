import { describe, expect, it } from 'vitest'
import { expiredText, fate, faultText, hasAny, onShow, outcome, parsePortraits, standings, type Begun, type PortraitStudent } from '../../../src/lib/parent/portrait'

const at = '2026-12-25T04:00:00.000Z'
const now = new Date('2026-12-25T06:00:00.000Z')
const raw = (more: object = {}) => ({ studentId: 37, aiName: '小鱼', anonymous: false, assigned: true, left: 5, waiting: null, shown: null, ended: [], ...more })
const student = (more: object = {}): PortraitStudent => parsePortraits({ open: true, students: [raw(more)] })!.students[0]
const pic = (id: number) => ({ id, receivedAt: at })
const ended = (id: number, result: string, reason: string | null = null, note: string | null = null) => ({ id, result, reason, note, at })
const badges = (s: PortraitStudent, open = true) => standings(s, open, now).map((x) => x.badge)

describe('what the school says of the pictures', () => {
  it('reads it, leaving nothing out unsaid: what cannot be read is no answer', () => {
    expect(student({ waiting: pic(2), shown: { ...pic(1), reviewedAt: at } })).toMatchObject({ waiting: { id: 2, receivedAt: new Date(at) }, shown: { id: 1 } })
    for (const body of [null, {}, { open: true }, { open: 'yes', students: [] }, { open: true, students: [raw({ studentId: 0 })] }, { open: true, students: [raw({ aiName: ' ' })] }, { open: true, students: [raw({ waiting: { id: 1 } })] }, { open: true, students: [raw({ ended: [ended(1, 'lost')] })] }]) {
      expect(parsePortraits(body), JSON.stringify(body)).toBeNull()
    }
  })

  it('says every state there is, several at once', () => {
    expect(badges(student())).toEqual(['暂无图片'])
    expect(badges(student({ waiting: pic(1) }))).toEqual(['等审核'])
    expect(badges(student({ shown: pic(1), waiting: pic(2) }))).toEqual(['展示中', '等审核'])
    expect(badges(student({ shown: pic(1), ended: [ended(2, 'rejected')] }))).toEqual(['展示中', '没通过'])
    expect(badges(student({ ended: [ended(1, 'withdrawn')] }))).toEqual(['已撤销'])
    expect(badges(student({ anonymous: true, shown: pic(1) }))).toEqual(['已通过', '匿名，所以不展示'])
    expect(badges(student({ assigned: false, shown: pic(1) }))).toEqual(['已通过', '正在等分班，暂时不展示'])
    expect(badges(student({ shown: pic(1) }), false)).toEqual(['已通过'])
  })

  it('a new one refused and the old one taken down: both, each with why', () => {
    const s = standings(student({ ended: [ended(2, 'rejected', 'not_cut_out', ' 左边有白边 '), ended(1, 'removed', 'infringement')] }), true, now)
    expect(s.map((x) => [x.badge, x.note])).toEqual([['没通过', '左边有白边'], ['已被学校取下', undefined]])
    expect(s[0].text).toContain('原因：没有剪好。')
    expect(s[1].text).toContain('原因：可能侵权。')
    expect(standings(student({ ended: [ended(1, 'rejected', 'new_reason'), ended(2, 'removed')] }), true, now).map((x) => x.text)).toEqual([expect.stringContaining('new_reason'), expect.stringContaining('没有写原因')])
  })

  it('is on show only while pictures are taken, and of a student that is neither anonymous nor waiting for a class', () => {
    expect(onShow(student({ shown: pic(1) }), true)).toBe(true)
    expect(onShow(student({ shown: pic(1) }), false)).toBe(false)
    expect(onShow(student({ shown: pic(1), anonymous: true }), true)).toBe(false)
    expect(onShow(student({ shown: pic(1), assigned: false }), true)).toBe(false)
    expect([hasAny(student()), hasAny(student({ ended: [ended(1, 'removed')] }))]).toEqual([false, true])
  })
})

it('on show, it says that with few there is no group photo; not on show, it does not', () => {
  const few = '不足 6 位同学时，首页暂时没有合照。'
  const said = (more: object, open = true) => [standings(student(more), open, now).map((x) => x.text).join(), outcome(3, student(more), open).text]
  const [card, again] = said({ shown: pic(3) })
  expect(card).toMatch(new RegExp(`交的，正在学校首页的大合照里展示。${few}$`))
  expect(again).toBe(`学校已经收到这张图，而且已经通过审核，不用再交。现在正在展示。${few}`)
  for (const words of [said({ shown: pic(3), anonymous: true }), said({ shown: pic(3) }, false), said({ shown: pic(3), assigned: false }), said({ waiting: pic(3) })]) {
    for (const w of words) {
      expect(w).not.toContain('不足 6 位')
      expect(w).toMatch(/[^。]。$/)
    }
  }
})

describe('what became of the picture handed in', () => {
  it.each<[string, object, boolean, string]>([
    ['waiting', { waiting: pic(3) }, true, '等审核'],
    ['on show', { shown: pic(3) }, true, '现在正在展示'],
    ['passed, anonymous', { shown: pic(3), anonymous: true }, true, '学生设了匿名，所以现在没有展示'],
    ['passed, closed', { shown: pic(3) }, false, '大合照现在没有开放'],
    ['passed, between classes', { shown: pic(3), assigned: false }, true, '正在等分班'],
    ['refused', { ended: [ended(3, 'rejected', 'real_person')] }, true, '审核没有通过。原因：真人照片'],
    ['taken down by the school', { ended: [ended(3, 'removed', 'other')] }, true, '后来取下了'],
  ])('%s', (_, more, open, words) => {
    const o = outcome(3, student(more), open)
    expect(o.text).toContain('学校已经收到这张图')
    expect(o.text).toContain(words)
    expect(o.again).toBeUndefined()
  })

  it('gone: says so, and that it may be handed in again', () => {
    for (const more of [{}, { waiting: pic(4) }, { ended: [ended(3, 'withdrawn')] }]) {
      const o = outcome(3, student(more), true)
      expect(o.again).toBe(true)
      expect(o.text).toContain('现在没有在等审核')
    }
  })

  it.each<[string, object | null, string, string]>([
    ['still waiting', { waiting: pic(3) }, 'there', '还在'],
    ['passed meanwhile', { shown: pic(3) }, 'there', '还在'],
    ['taken back', { ended: [ended(3, 'withdrawn')] }, 'withdrawn', '撤掉'],
    ['refused', { waiting: pic(4), ended: [ended(3, 'rejected', 'real_person')] }, 'rejected', '没有通过。原因：真人照片'],
    ['taken down by the school', { ended: [ended(3, 'removed', 'other')] }, 'removed', '已经被学校取下。原因：其他'],
    ['another in its place', { waiting: pic(4) }, 'nowhere', '不在了'],
    ['the student not listed', null, 'nowhere', '不在了'],
  ])('taking it back had no answer: %s', (_, more, is, words) => {
    const f = fate(3, more && student(more))
    expect(f.is).toBe(is)
    expect(f.text).toContain(words)
    if (is !== 'withdrawn') expect(f.text).not.toContain('已经撤')
  })

  it('the sign-in run out: each thing begun by itself, and only one chosen is to be chosen again', () => {
    const none: Begun = { received: false, maybeReceived: false, takenBack: false, maybeTakenBack: false, chosen: false }
    const words = { received: '有图学校已经收到', maybeReceived: '可能已经交上', takenBack: '有图已经撤掉', maybeTakenBack: '可能还没有撤掉', chosen: '还没交上' }
    const kinds = Object.keys(words) as (keyof Begun)[]
    for (let n = 0; n < 2 ** kinds.length; n++) {
      const on = kinds.filter((_, i) => n & (2 ** i))
      // On one card or on several, it is the same.
      const cards = on.map((k) => ({ ...none, [k]: true }))
      const text = expiredText(cards)
      expect(expiredText([Object.assign({}, none, ...on.map((k) => ({ [k]: true })))])).toBe(text)
      for (const k of kinds) expect(text.includes(words[k]), `${k}: ${text}`).toBe(on.includes(k))
      expect(text.includes('再选一次'), text).toBe(on.includes('chosen'))
      expect(text).toContain('请重新登录')
    }
    expect(expiredText([])).toBe('登录已经过期，学生和图都已经从这一页清掉，请重新登录。')
  })

  it('has words for a reason it does not know', () => {
    expect(faultText('too_wide')).toContain('1.2 倍')
    for (const v of ['new', 'toString', undefined, 3]) expect(faultText(v)).toContain('不符合要求')
  })
})
