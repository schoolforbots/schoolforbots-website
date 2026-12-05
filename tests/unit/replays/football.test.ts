// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseFootballReplay, parseFootballSummary, parsePage, parseRule, parseStrategy, resultOf } from '../../../src/lib/replays/replays'
import { footballItem, footballView, PLAN_END, PLAN_START, planUse, ruleNote, ruleText, strategyPanel, useText, withRuleNotes } from '../../../src/lib/replays/football-replay'
import { shootoutFrames } from '../../../src/lib/playground/shootout'
import * as mount from '../../../src/lib/playground/playground-mount'
import { footballMatches, footballReplay, LONG_OPPONENT } from './fixtures'

/*
 * A parent's replays of their student's football matches: the list from the student's side, and a match's replay (the
 * football club's own, the student's side marked) with their strategy beside it, what chose each of their kicks lit.
 */
const text = (n: Element) => n.textContent?.replace(/\s+/g, ' ').trim()
// What the eye reads: a student name's sentence for screen readers left out.
function seen(n: Element): string | undefined {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll('.ui-student-name .sr-only').forEach((x) => x.remove())
  return text(c)
}

afterEach(() => vi.restoreAllMocks())

describe('the list', () => {
  const page = parsePage({ matches: footballMatches, nextBefore: 9098 }, 'matches', parseFootballSummary)!
  const [won, drawn, lost] = page.items

  it('reads each match from the student’s side: won, drawn or lost by their side, the score theirs first', () => {
    expect(page.items.length).toBe(3)
    expect(page.nextBefore).toBe(9098)
    expect([won.result, drawn.result, lost.result]).toEqual(['won', 'drawn', 'lost'])
    expect([won.goalsFor, won.goalsAgainst]).toEqual([3, 2])
    // Side b and the winner b: won; side a and the winner b: lost.
    expect(resultOf('b', 'b')).toBe('won')
    expect(resultOf('a', 'b')).toBe('lost')
    expect(resultOf('a', null)).toBe('drawn')
    expect(drawn.opponent.sparring).toBe(true)
  })

  it('leaves out a match it cannot read; an empty list is an empty page', () => {
    const bad = [{ ...footballMatches[0], side: 'c' }, { ...footballMatches[0], opponent: null }, { ...footballMatches[0], goalsFor: -1 }, { ...footballMatches[0], winner: 'x' }, null]
    expect(parsePage({ matches: [...bad, footballMatches[1]], nextBefore: null }, 'matches', parseFootballSummary)!.items.map((m) => m.matchId)).toEqual([9099])
    expect(parsePage({ matches: [], nextBefore: null }, 'matches', parseFootballSummary)).toEqual({ items: [], nextBefore: null })
    expect(parsePage({ games: [] }, 'matches', parseFootballSummary)).toBeNull()
  })

  it('a row: the result, when, the opponent in the shared name with their avatar, the score; one link said whole', () => {
    const li = footballItem(won, 12)
    const a = li.querySelector('a')!
    expect(a.classList.contains('ui-row-link')).toBe(true)
    expect(a.querySelector('.ui-row-link__mark')).not.toBeNull()
    expect(a.getAttribute('href')).toBe('/replays/?student=12&match=9100')
    expect(a.dataset.open).toBe('match:9100')
    expect(text(li.querySelector('.rp-title')!)).toBe('赢了')
    expect(text(li.querySelector('.rp-meta')!)).toBe('12 月 3 日 周四 · 第 3 场')
    expect(text(li.querySelector('.rp-score')!)).toBe('3:2')
    expect(li.dataset.won).toBe('true')
    expect(li.dataset.result).toBe('won')
    const line = li.querySelector('.rp-with')!
    expect(text(line.querySelector('.rp-with-tag')!)).toBe('对手')
    expect(seen(line.querySelector('.rp-mate')!)).toBe('阿杰家的小鱼#0037')
    expect(line.querySelector('.rp-avatar img')!.getAttribute('src')).toContain('gemini')
    expect(a.getAttribute('aria-label')).toBe('看回放：赢了，3:2，12 月 3 日 周四 · 第 3 场，对手 阿杰家的小鱼 #0037')
  })

  it('a draw says so, uncoloured; the sparring partner by its own look and no number', () => {
    const li = footballItem(drawn, 12)
    expect(text(li.querySelector('.rp-title')!)).toBe('平局')
    expect(text(li.querySelector('.rp-score')!)).toBe('4:4')
    expect(li.dataset.won).toBeUndefined()
    expect(li.dataset.result).toBe('drawn')
    expect(li.querySelector('.rp-mate .ui-student-name__number')).toBeNull()
    expect(seen(li.querySelector('.rp-mate')!)).toBe('陪练')
    expect(li.querySelector('a')!.getAttribute('aria-label')).toBe('看回放：平局，4:4，12 月 3 日 周四 · 第 2 场，对手 陪练')
    // A sparring partner with a name of its own is marked 陪练 beside it.
    const named = footballItem({ ...drawn, opponent: { ...drawn.opponent, displayName: '陪练小白' } }, 12)
    expect(text(named.querySelector('.rp-mate .ui-badge')!)).toBe('陪练')
    expect(named.querySelector('a')!.getAttribute('aria-label')).toContain('对手 陪练小白（陪练）')
  })

  it('a loss to a long name: the shared name cuts it, the number whole', () => {
    const li = footballItem(lost, 12)
    expect(text(li.querySelector('.rp-title')!)).toBe('输了')
    expect(li.dataset.won).toBe('false')
    expect(li.querySelector('.ui-student-name')!.getAttribute('title')).toBe(`${LONG_OPPONENT} #0088`)
    expect(text(li.querySelector('.ui-student-name__number')!)).toBe('#0088')
  })
})

describe('the strategy', () => {
  it('reads the rules in order, keeping one it does not know so the others keep their numbers', () => {
    expect(parseRule({ when: 'opponentLastShot', is: 'R', save: 'R' })).toEqual({ kind: 'rule', when: 'opponentLastShot', is: 'R', role: 'save', side: 'R' })
    expect(parseRule({ when: 'behind', shoot: 'M' })).toEqual({ kind: 'rule', when: 'behind', is: null, role: 'shoot', side: 'M' })
    expect(parseRule({ when: 'moonIsFull', shoot: 'M' })).toEqual({ kind: 'unknown' })
    expect(parseRule({ when: 'behind', shoot: 'M', save: 'L' })).toEqual({ kind: 'unknown' })
    expect(parseRule({ when: 'opponentLastSave', shoot: 'L' })).toEqual({ kind: 'unknown' })
    const s = parseStrategy({ shots: ['L', 'R', 'L', 'R', 'M'], saves: ['L', 'R', 'L', 'L', 'R'], rules: [{ when: 'x' }, { when: 'ahead', save: 'L' }] })!
    expect(s.rules.map((r) => r.kind)).toEqual(['unknown', 'rule'])
    // No rules is a strategy too.
    expect(parseStrategy({ shots: ['L'], saves: ['R'] })!.rules).toEqual([])
  })

  it('a strategy it cannot read is none', () => {
    for (const v of [null, {}, { shots: [], saves: ['L'] }, { shots: ['X'], saves: ['L'] }, { shots: 'LRL', saves: ['L'] }]) expect(parseStrategy(v)).toBeNull()
    const r = parseFootballReplay({ ...footballReplay, strategy: { shots: 'nope' } })!
    expect(r.strategy).toBeNull()
    const { strategy: _, ...without } = footballReplay
    expect(parseFootballReplay(without)!.strategy).toBeNull()
  })

  it('says each rule in words', () => {
    expect(ruleText({ kind: 'rule', when: 'opponentLastShot', is: 'R', role: 'save', side: 'R' })).toBe('对方上一脚射右边时，扑右边')
    expect(ruleText({ kind: 'rule', when: 'opponentLastSave', is: 'L', role: 'shoot', side: 'M' })).toBe('对方上一次扑左边时，射中间')
    expect(ruleText({ kind: 'rule', when: 'behind', is: null, role: 'shoot', side: 'M' })).toBe('落后时，射中间')
    expect(ruleText({ kind: 'rule', when: 'extraRounds', is: null, role: 'save', side: 'L' })).toBe('加赛时，扑左边')
    expect(ruleText({ kind: 'unknown' })).toBe('这条规则这里还显示不了')
  })

  it('the student’s part of a kick: their shot when they shoot, their dive when they keep', () => {
    const r = parseFootballReplay(footballReplay)!
    const frames = shootoutFrames(r)
    expect(planUse(frames[0], 'b')).toBeNull()
    expect(planUse(frames[1], 'b')).toEqual({ role: 'save', source: { list: 1 } })
    expect(planUse(frames[2], 'b')).toEqual({ role: 'shoot', source: { rule: 2 } })
    expect(useText({ role: 'shoot', source: { rule: 2 } })).toBe('这一脚孩子罚球：按第 2 条规则。')
    expect(useText({ role: 'save', source: { list: 3 } })).toBe('这一脚孩子守门：按扑救顺序的第 3 个。')
    expect(useText({ role: 'save', source: null })).toBe('这一脚孩子守门。')
  })

  it('names a rule in the kick’s words, after the side it chose, for the eye and for screen readers', () => {
    const r = parseFootballReplay(footballReplay)!
    const frames = shootoutFrames(r)
    const told = withRuleNotes(r, 'b', frames)
    // Kick 2: their shot by rule 2; kick 4: their dive by rule 1; the others as they were.
    expect(told[2].label).toContain(`射向中间${ruleNote(2)}；`)
    expect(told[4].label).toContain(`扑向右边${ruleNote(1)}，`)
    expect(told[2].caption.find((p) => 'text' in p && p.text === ruleNote(2))).toEqual({ text: '（按第 2 条规则）', after: 'shot' })
    expect(told[4].caption.find((p) => 'text' in p && p.text === ruleNote(1))).toEqual({ text: '（按第 1 条规则）', after: 'dive' })
    for (const i of [0, 1, 3, 5, told.length - 1]) expect(told[i]).toBe(frames[i])
    // The other side's rules are not the student's: from side a, kick 2 and 4 are not theirs.
    expect(withRuleNotes(r, 'a', frames).every((f, i) => f === frames[i])).toBe(true)
  })

  it('the panel: the rules numbered with their role, the two lists, and what chose the kick shown lit', () => {
    const r = parseFootballReplay(footballReplay)!
    const frames = shootoutFrames(r)
    const plan = strategyPanel(r.strategy!, 'b')
    const box = plan.node
    expect(box.tagName).toBe('ASIDE')
    expect(text(box.querySelector(`#${box.getAttribute('aria-labelledby')}`)!)).toBe('孩子这场的策略')
    expect([...box.querySelectorAll('.pg-plan-rule')].map(text)).toEqual(['第 1 条扑救对方上一脚射右边时，扑右边', '第 2 条射门落后时，射中间'])
    expect([...box.querySelectorAll('.pg-plan-list-row')].map(text)).toEqual(['射门顺序左右左右中', '扑救顺序左右左左右'])
    const lit = () => [...box.querySelectorAll('[aria-current="step"]')]
    plan.update(frames[0])
    expect(lit()).toEqual([])
    expect(text(box.querySelector('.pg-plan-now')!)).toBe(PLAN_START)
    plan.update(frames[2])
    expect(lit().map((n) => (n as HTMLElement).dataset.rule)).toEqual(['2'])
    expect(text(box.querySelector('.pg-plan-now')!)).toBe('这一脚孩子罚球：按第 2 条规则。')
    plan.update(frames[4])
    expect(lit().map((n) => (n as HTMLElement).dataset.rule)).toEqual(['1'])
    // Kick 1: their dive by item 1 of their saves.
    plan.update(frames[1])
    expect(lit().length).toBe(1)
    expect(lit()[0].closest<HTMLElement>('.pg-plan-list-row')!.dataset.role).toBe('save')
    expect((lit()[0] as HTMLElement).dataset.item).toBe('1')
    plan.update(frames.at(-1)!)
    expect(lit()).toEqual([])
    expect(text(box.querySelector('.pg-plan-now')!)).toBe(PLAN_END)
  })

  it('a strategy with no rules says so, the lists still there', () => {
    const plan = strategyPanel({ shots: ['L', 'L', 'L', 'L', 'L'], saves: ['R', 'R', 'R', 'R', 'R'], rules: [] }, 'a')
    expect(plan.node.querySelector('.pg-plan-rules')).toBeNull()
    expect(text(plan.node.querySelector('.pg-plan-empty')!)).toBe('没有规则，每一脚都按下面的顺序。')
    expect(plan.node.querySelectorAll('.pg-plan-item').length).toBe(10)
  })
})

describe('a match’s replay', () => {
  it('is the football club’s own replay (matchView), with the student’s side marked and the strategy beside it', () => {
    const spy = vi.spyOn(mount, 'matchView')
    const r = parseFootballReplay(footballReplay)!
    const { node, player } = footballView(r)
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][1]).toMatchObject({ own: 'b' })
    expect(node.matches('article.match-view.football-view')).toBe(true)
    expect(node.querySelector('.ui-replay.shootout .pg-scene')).not.toBeNull()
    expect(text(node.querySelector('.match-meta')!)).toBe('12 月 3 日 周四 · 第 3 场')
    // 自家孩子 after the student's name in the heading, and on the scoreboard by their side only.
    const title = node.querySelector('.match-title')!
    expect([...title.children].map((c) => c.className)).toEqual(['pg-who', 'versus', 'pg-who', 'ui-badge pg-own'])
    expect(text(title.querySelector('.pg-own')!)).toBe('自家孩子')
    expect(node.querySelector('.pg-side-b[data-own] .pg-own')).not.toBeNull()
    expect(node.querySelector('.pg-side-a .pg-own')).toBeNull()
    // The strategy beside the player.
    expect(node.querySelector('.pg-layout > .pg-layout-main > .ui-replay')).not.toBeNull()
    expect(node.querySelector('.pg-layout > aside.pg-plan')).not.toBeNull()
    player.goTo(2)
    expect(node.querySelector('.pg-plan-rule[data-rule="2"]')!.getAttribute('aria-current')).toBe('step')
    expect(text(node.querySelector('.ui-replay__caption')!)).toContain('（按第 2 条规则）')
    player.goTo(3)
    expect(node.querySelector('.pg-plan [aria-current]')!.closest<HTMLElement>('.pg-plan-list-row')!.dataset.role).toBe('shoot')
    player.destroy()
  })

  it('with no strategy it can read: the replay alone, no notes, still marked', () => {
    const r = parseFootballReplay({ ...footballReplay, strategy: null })!
    const { node, player } = footballView(r)
    expect(node.querySelector('.pg-plan')).toBeNull()
    expect(node.querySelector('.pg-layout')).toBeNull()
    expect(node.querySelector('.match-title .pg-own')).not.toBeNull()
    player.goTo(2)
    expect(text(node.querySelector('.ui-replay__caption')!)).not.toContain('按第')
    player.destroy()
  })

  it('a match from before each kick was said to come from somewhere: no lights, no notes, no error', () => {
    const old = { ...footballReplay, kicks: footballReplay.kicks.map((k) => ({ ...k, shotBy: null, diveBy: null })) }
    const r = parseFootballReplay(old)!
    const { node, player } = footballView(r)
    player.goTo(2)
    expect(node.querySelector('.pg-plan [aria-current]')).toBeNull()
    expect(text(node.querySelector('.pg-plan-now')!)).toBe('这一脚孩子罚球。')
    player.destroy()
  })

  it('the football club’s page still shows its replay as before: no mark, nothing beside it', () => {
    const r = parseFootballReplay(footballReplay)!
    const { node, player } = mount.matchView(r)
    expect(node.querySelector('.pg-own, .pg-layout, .pg-plan, [data-own]')).toBeNull()
    expect([...node.children].map((c) => c.className)).toEqual(['match-meta', 'match-title', 'ui-replay shootout', 'match-note'])
    player.destroy()
  })
})
