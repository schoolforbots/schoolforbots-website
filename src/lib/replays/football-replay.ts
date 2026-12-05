// A parent's replays of their student's matches in the football club's penalty shoot-out: a match in the list, and
// a match's replay. The replay is the football club's own (`matchView()` in lib/playground/playground-mount.ts, the
// picture by lib/playground/pitch.ts), with the student's side marked 自家孩子 and, beside it, the strategy they played
// the match with: its rules (第 1 条, 第 2 条…) and its two lists. As the replay comes to one of the student's kicks,
// what in the strategy chose it (`shotBy` when they shoot, `diveBy` when they keep) is lit, and a rule is named in the
// kick's words as well (按第 2 条规则).
import { badge } from '../ui/badge'
import { rowLink } from '../ui/row-link'
import { studentName } from '../ui/student-name'
import type { ReplayController } from '../ui/replay'
import { matchDayName, pairingName, playerName, playerText, type AB, type KickSource, type PlaygroundMatch, type PlaygroundPlayer, type Side } from '../playground/playground'
import { captionText, shootoutFrames, SIDE_WORDS, type CaptionPart, type ShootoutFrame } from '../playground/shootout'
import { matchView } from '../playground/playground-mount'
import { avatar, el, withLine, type Wearer } from './people'
import { replaysHref, type FootballReplay, type FootballSummary, type MatchResult, type Strategy, type StrategyRule } from './replays'

/* --- The list. --- */

/** How a match ended for the student, as the list says it. */
export const RESULT_WORDS: Record<MatchResult, string> = { won: '赢了', drawn: '平局', lost: '输了' }

/** The score from the student's side: theirs first. */
export const scoreText = (f: Pick<FootballSummary, 'goalsFor' | 'goalsAgainst'>): string => `${f.goalsFor}:${f.goalsAgainst}`

/** When a match was played: 12 月 3 日 周四 · 第 2 场. */
export const matchWhen = (f: Pick<FootballSummary, 'date' | 'round'>): string => `${matchDayName(f.date)} · ${pairingName(f.round)}`

const wearer = (p: PlaygroundPlayer): Wearer => (p.sparring ? { kind: 'sparring' } : { studentId: p.anonymous ? null : p.studentId, aiType: p.aiType, avatar: p.avatar })

/** The sparring partner's mark, beside its name unless that is its name. */
const SPARRING = '陪练'
const sparringMarked = (p: PlaygroundPlayer) => p.sparring && p.displayName !== SPARRING

/** The opponent in the list: their avatar, name and number; the sparring partner marked 陪练. */
export function opponentTag(p: PlaygroundPlayer): HTMLElement {
  const mate = el('span', 'rp-mate')
  mate.append(avatar(wearer(p), 'sm'), studentName(playerName(p, { className: 'rp-mate-name' })))
  if (sparringMarked(p)) mate.append(badge(SPARRING, { tone: 'soft', size: 'sm' }))
  return mate
}

/**
 * A match in the list: the result and the score from the student's side, when, and the opponent; one row that opens
 * its replay (the shared row link, a play mark at its end), named for screen readers 看回放：<result>，<score>，<when>，
 * 对手 <opponent>.
 */
export function footballItem(f: FootballSummary, student: number): HTMLLIElement {
  const li = el('li', 'rp-row')
  li.dataset.result = f.result
  if (f.result !== 'drawn') li.dataset.won = String(f.result === 'won')
  const main = el('span', 'rp-main')
  const when = matchWhen(f)
  main.append(el('span', 'rp-title', RESULT_WORDS[f.result]), el('span', 'rp-meta', when), withLine('对手', [opponentTag(f.opponent)]))
  const score = el('span', 'rp-score', scoreText(f))
  const who = `${playerText(f.opponent)}${sparringMarked(f.opponent) ? `（${SPARRING}）` : ''}`
  const label = `看回放：${RESULT_WORDS[f.result]}，${scoreText(f)}，${when}，对手 ${who}`
  const a = rowLink({ href: replaysHref({ student, match: f.matchId }), label, className: 'rp-link' }, [main, score])
  a.dataset.open = `match:${f.matchId}`
  li.append(a)
  return li
}

/* --- The strategy. --- */

/** A side in short, in the strategy's lists. */
export const SIDE_SHORT: Record<Side, string> = { L: '左', M: '中', R: '右' }

const STATE_WORDS = { behind: '落后', ahead: '领先', level: '打平', extraRounds: '加赛' } as const

/** A rule in words: 对方上一脚射左边时，扑左边; 落后时，射中间. */
export function ruleText(r: StrategyRule): string {
  if (r.kind === 'unknown') return '这条规则这里还显示不了'
  let when: string
  if (r.when === 'opponentLastShot') when = `对方上一脚射${SIDE_WORDS[r.is]}`
  else if (r.when === 'opponentLastSave') when = `对方上一次扑${SIDE_WORDS[r.is]}`
  else when = STATE_WORDS[r.when]
  return `${when}时，${r.role === 'shoot' ? '射' : '扑'}${SIDE_WORDS[r.side]}`
}

/** What in the student's strategy chose their part of a kick: their shot when they shoot, their dive when they keep. */
export interface PlanUse {
  role: 'shoot' | 'save'
  source: KickSource | null
}

/** The student's part of a step's kick; null for a step with no kick (before the first, the end). */
export function planUse(frame: Pick<ShootoutFrame, 'kick'>, side: AB): PlanUse | null {
  const k = frame.kick
  if (!k) return null
  return k.shooter === side ? { role: 'shoot', source: k.shotBy } : { role: 'save', source: k.diveBy }
}

/** The student's part of a kick in words: 这一脚孩子罚球：按第 2 条规则. */
export function useText(u: PlanUse): string {
  const who = u.role === 'shoot' ? '这一脚孩子罚球' : '这一脚孩子守门'
  if (!u.source) return `${who}。`
  if ('rule' in u.source) return `${who}：按第 ${u.source.rule} 条规则。`
  return `${who}：按${u.role === 'shoot' ? '射门' : '扑救'}顺序的第 ${u.source.list} 个。`
}

/** Said in a kick's words after the side a rule chose. */
export const ruleNote = (n: number): string => `（按第 ${n} 条规则）`

/**
 * The steps with the student's rules named: after the side of a shot (or a dive) that one of their rules chose,
 * 按第 n 条规则, for the eye and in the sentence for screen readers alike.
 */
export function withRuleNotes(m: PlaygroundMatch, side: AB, frames: ShootoutFrame[]): ShootoutFrame[] {
  return frames.map((f) => {
    const u = planUse(f, side)
    if (!u?.source || !('rule' in u.source)) return f
    // The shot's side comes first in the words, then the dive's.
    const sides = f.caption.flatMap((p, i) => ('side' in p ? [i] : []))
    const at = sides[u.role === 'shoot' ? 0 : 1]
    if (at === undefined) return f
    const note: CaptionPart = { text: ruleNote(u.source.rule), after: f.caption[at].after }
    const caption = [...f.caption.slice(0, at + 1), note, ...f.caption.slice(at + 1)]
    const said = captionText(m, f.caption)
    const label = f.label.startsWith(said) ? captionText(m, caption) + f.label.slice(said.length) : f.label
    return { ...f, caption, label }
  })
}

/** What the strategy beside the replay says before the first kick and at the end. */
export const PLAN_START = '播放到孩子的每一脚时，这里会标出是哪一条定的。'
export const PLAN_END = '比赛结束。'
export const PLAN_HOW = '每一脚先看规则，从上往下第一条成立的说了算；没有就按顺序，加赛时顺序从头再用。'

let plans = 0

/**
 * The strategy beside the replay: its rules, numbered; its list of shots and of dives; and a line for the kick shown.
 * `update` lights what chose the student's part of a step's kick (`aria-current`), and says it on that line.
 */
export function strategyPanel(s: Strategy, side: AB): { node: HTMLElement; update: (frame: Pick<ShootoutFrame, 'kind' | 'kick'>) => void } {
  const box = el('aside', 'pg-plan')
  const id = `pg-plan-${++plans}`
  box.setAttribute('aria-labelledby', id)
  const title = el('h3', 'pg-plan-title', '孩子这场的策略')
  title.id = id
  const now = el('p', 'pg-plan-now', PLAN_START)
  box.append(title, now)
  if (s.rules.length) {
    const ol = el('ol', 'pg-plan-rules')
    ol.setAttribute('aria-label', '规则')
    s.rules.forEach((r, i) => {
      const li = el('li', 'pg-plan-rule')
      li.dataset.rule = String(i + 1)
      li.append(el('span', 'pg-plan-num', `第 ${i + 1} 条`))
      if (r.kind === 'rule') li.append(badge(r.role === 'shoot' ? '射门' : '扑救', { tone: 'quiet', size: 'sm' }))
      li.append(el('span', 'pg-plan-text', ruleText(r)))
      ol.append(li)
    })
    box.append(ol)
  } else box.append(el('p', 'pg-plan-empty', '没有规则，每一脚都按下面的顺序。'))
  const lists = el('div', 'pg-plan-lists')
  for (const [name, list, role] of [
    ['射门顺序', s.shots, 'shoot'],
    ['扑救顺序', s.saves, 'save'],
  ] as const) {
    const row = el('div', 'pg-plan-list-row')
    row.dataset.role = role
    const ol = el('ol', 'pg-plan-list')
    ol.setAttribute('aria-label', name)
    list.forEach((d, i) => {
      const li = el('li', 'pg-plan-item', SIDE_SHORT[d])
      li.dataset.item = String(i + 1)
      ol.append(li)
    })
    row.append(el('span', 'pg-plan-list-name', name), ol)
    lists.append(row)
  }
  box.append(lists, el('p', 'pg-plan-how', PLAN_HOW))

  const update = (frame: Pick<ShootoutFrame, 'kind' | 'kick'>) => {
    box.querySelectorAll('[data-on]').forEach((n) => {
      n.removeAttribute('data-on')
      n.removeAttribute('aria-current')
    })
    const u = planUse(frame, side)
    if (!u) {
      now.textContent = frame.kind === 'end' ? PLAN_END : PLAN_START
      return
    }
    now.textContent = useText(u)
    const on =
      u.source && 'rule' in u.source
        ? box.querySelector(`.pg-plan-rule[data-rule="${u.source.rule}"]`)
        : u.source
          ? box.querySelector(`.pg-plan-list-row[data-role="${u.role}"] [data-item="${u.source.list}"]`)
          : null
    if (on) {
      on.setAttribute('data-on', '')
      on.setAttribute('aria-current', 'step')
    }
  }
  return { node: box, update }
}

/* --- A match's replay. --- */

/**
 * A match's replay for a parent: the football club's (`matchView()`), the student's side marked 自家孩子; with their
 * strategy beside it when the school sent one this page can read, its rules named in the kicks they chose.
 */
export function footballView(r: FootballReplay, o: { autoplay?: boolean } = {}): { node: HTMLElement; player: ReplayController } {
  const frames = shootoutFrames(r)
  const plan = r.strategy ? strategyPanel(r.strategy, r.side) : null
  plan?.update(frames[0])
  const made = matchView(r, {
    autoplay: o.autoplay,
    own: r.side,
    frames: plan ? withRuleNotes(r, r.side, frames) : frames,
    aside: plan?.node ?? null,
    onStep: plan ? (_i, f) => plan.update(f) : undefined,
  })
  made.node.classList.add('football-view')
  return made
}
