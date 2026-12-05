// A Dou Dizhu game's replay: the deal, every bid and play in turn, the landlord taking the bottom cards, and the end,
// one step each, played by the shared player (components/ui/Replay) at the game's own pace (each step's `at`; a game
// from before the school kept it has none, and is played a step every so often). The picture is the table: the three
// seats (avatar, name, the landlord's mark, how many cards are left, what each said last), the cards on the table in
// the middle, and at the end who won and the scores. The cards drawn are the ones the school's record has: dealt to
// each seat, less what they played; at the end, the hands the school says were left.
import { schoolDateTime } from '../school/time'
import { badge } from '../ui/badge'
import type { ReplayStep, StepContext } from '../ui/replay'
import { avatar, el, nameTag, OWN_MARK } from './people'
import { CARD_ORDER, personName, type Card, type GameAction, type GameRecord, type GameSummary, type Outcome, type Seat } from './replays'

/* --- Words. --- */

const autoNotes: Record<string, string> = { timeout: '（超时，自动）', trustee: '（托管）', closing: '（自动收尾）' }
const doublingNames: Record<string, string> = { bomb: '炸弹', rocket: '王炸', spring: '春天', anti_spring: '反春' }

/** A seat's name in the game: the student's (匿名同学 2 for an anonymous one), or the sparring bot's. */
export const seatName = (s: Seat): string => (s.bot ? s.displayName : personName(s))

/** 叫 2 分 / 不叫. */
export const bidWords = (bid: number): string => (bid > 0 ? `叫 ${bid} 分` : '不叫')

/** What a step did, in words: 小鱼 出 顺子：3 4 5 6 7. */
export function actionLabel(a: GameAction, seats: Seat[]): string {
  const who = seatName(seats[a.seat])
  const note = a.auto ? (autoNotes[a.auto] ?? '') : ''
  if (a.action === 'bid') return `${who} ${bidWords(a.bid)}${note}`
  if (a.action === 'pass') return `${who} 不出${note}`
  return `${who} 出 ${a.move.name || '牌'}：${a.move.cards.join(' ')}${note}`
}

/** How the game ended, plainly. */
export const outcomeWords: Record<Outcome, string> = { landlord_won: '地主赢了', farmers_won: '农民赢了', no_landlord: '没人叫地主，这局没打' }

/** Whether seat `seat` won; null when nobody did (no landlord). */
export function seatWon(outcome: Outcome, landlord: number | null, seat: number): boolean | null {
  if (outcome === 'no_landlord' || landlord === null) return null
  return outcome === 'landlord_won' ? seat === landlord : seat !== landlord
}

/** A score as a gain or a loss: +12, -6, 0. */
export const signed = (n: number): string => (n > 0 ? `+${n}` : String(n))

/** The end, in words: the outcome, then the own student's part. */
export function endLabel(r: GameRecord, own: number | null): string {
  const res = r.result
  const words = [outcomeWords[res.outcome]]
  const seat = r.seats.findIndex((s) => own !== null && s.studentId === own)
  if (seat >= 0) {
    const won = seatWon(res.outcome, res.landlord, seat)
    if (won !== null) words.push(`${seatName(r.seats[seat])}${won ? '赢了' : '输了'}，${signed(res.scores[seat] ?? 0)} 分`)
  }
  return words.join('；')
}

/* --- The list's line. --- */

/** The own student's side and result in a game of the list. */
export function gameLine(g: GameSummary): { role: string; result: string; won: boolean | null } {
  const role = g.role === 'landlord' ? '地主' : g.role === 'farmer' ? '农民' : '没当上地主'
  const won = g.outcome === 'no_landlord' || g.role === null ? null : (g.outcome === 'landlord_won') === (g.role === 'landlord')
  return { role, result: won === null ? '没打成' : won ? '赢了' : '输了', won }
}

/* --- Steps and the table at each. --- */

export type GameStep = ReplayStep & ({ kind: 'deal' } | { kind: 'action'; action: GameAction } | { kind: 'landlord'; seat: number } | { kind: 'end' })

const time = (at: string | null): number | null => (at ? Date.parse(at) : null)

/** The steps of a game: the deal, every action (the landlord taking the bottom cards after the last bid), the end. */
export function gameSteps(r: GameRecord, own: number | null): GameStep[] {
  const timed = r.actions.some((a) => a.at !== null)
  const perSeat = r.dealt[0]?.length ?? 0
  const steps: GameStep[] = [{ kind: 'deal', label: perSeat ? `发牌：每家 ${perSeat} 张，留 ${r.bottom.length} 张底牌` : '发牌', at: timed ? Date.parse(r.startedAt) : null }]
  const lastBid = r.actions.map((a) => a.action).lastIndexOf('bid')
  r.actions.forEach((a, i) => {
    steps.push({ kind: 'action', action: a, label: actionLabel(a, r.seats), at: time(a.at) })
    if (i === lastBid && r.result.landlord !== null) {
      const seat = r.result.landlord
      const bottom = r.bottom.length ? `，拿走底牌 ${r.bottom.join(' ')}` : ''
      steps.push({ kind: 'landlord', seat, label: `${seatName(r.seats[seat])} 当地主${bottom}`, at: time(a.at) })
    }
  })
  steps.push({ kind: 'end', label: endLabel(r, own), at: null })
  return steps
}

export type Said = { kind: 'bid'; bid: number } | { kind: 'pass' } | { kind: 'play'; name: string; cards: Card[] }

export interface TableState {
  phase: 'deal' | 'bid' | 'play' | 'end'
  /** The cards each seat holds; empty for a seat whose cards the record does not have. */
  hands: Card[][]
  /** Whether a seat's cards are known (so how many it has left can be said). */
  known: boolean[]
  landlord: number | null
  /** What each seat said last in this round of bids or plays. */
  said: (Said | null)[]
  /** The step's own seat and what it did, for the middle of the table. */
  now: { seat: number; said: Said } | null
  /** The play to beat, and whose. */
  lead: { seat: number; name: string; cards: Card[] } | null
  bottomShown: boolean
}

const rank = (c: Card) => CARD_ORDER.indexOf(c)
/** Cards as a hand is held: the highest first. */
export const sortCards = (cards: Card[]): Card[] => [...cards].sort((a, b) => rank(b) - rank(a))

function takeOut(hand: Card[], cards: Card[]): Card[] {
  const left = [...hand]
  for (const c of cards) {
    const i = left.indexOf(c)
    if (i >= 0) left.splice(i, 1)
  }
  return left
}

/** The table after step `index`. */
export function tableAt(r: GameRecord, steps: GameStep[], index: number): TableState {
  const s: TableState = {
    phase: 'deal',
    hands: [0, 1, 2].map((i) => sortCards(r.dealt[i] ?? [])),
    known: [0, 1, 2].map((i) => (r.dealt[i]?.length ?? 0) > 0),
    landlord: null,
    said: [null, null, null],
    now: null,
    lead: null,
    bottomShown: false,
  }
  for (const step of steps.slice(0, index + 1)) {
    s.now = null
    if (step.kind === 'action') {
      const a = step.action
      if (a.action === 'bid') {
        s.phase = 'bid'
        s.said[a.seat] = { kind: 'bid', bid: a.bid }
        s.now = { seat: a.seat, said: s.said[a.seat]! }
      } else if (a.action === 'play') {
        s.phase = 'play'
        // A new round: the one who played last plays again (the others passed), or the first play.
        if (s.lead === null || s.lead.seat === a.seat) s.said = [null, null, null]
        const said: Said = { kind: 'play', name: a.move.name, cards: a.move.cards }
        s.said[a.seat] = said
        s.now = { seat: a.seat, said }
        s.lead = { seat: a.seat, name: a.move.name, cards: a.move.cards }
        s.hands[a.seat] = takeOut(s.hands[a.seat], a.move.cards)
      } else {
        s.phase = 'play'
        s.said[a.seat] = { kind: 'pass' }
        s.now = { seat: a.seat, said: s.said[a.seat]! }
      }
    } else if (step.kind === 'landlord') {
      s.landlord = step.seat
      s.bottomShown = true
      s.said = [null, null, null]
      if (s.known[step.seat]) s.hands[step.seat] = sortCards([...s.hands[step.seat], ...r.bottom])
      s.phase = 'play'
    } else if (step.kind === 'end') {
      s.phase = 'end'
      s.landlord = r.result.landlord
      s.bottomShown = s.landlord !== null || (r.result.bottom?.length ?? 0) > 0
      // What was left in each hand, as the school says.
      if (r.result.hands.length === 3) {
        s.hands = r.result.hands.map(sortCards)
        s.known = r.result.hands.map((h, i) => s.known[i] || h.length > 0)
      }
    }
  }
  return s
}

/* --- The picture. --- */

/** A card (`ddz-card`): its rank big and clear; the jokers in words, the big one in red. */
export function cardEl(c: Card, size: 'sm' | 'md' = 'md'): HTMLElement {
  const card = el('span', 'ddz-card')
  card.dataset.size = size
  card.dataset.rank = c
  if (c === '大王' || c === '小王') {
    card.dataset.joker = c === '大王' ? 'big' : 'small'
    card.append(el('span', 'ddz-rank', c))
  } else card.append(el('span', 'ddz-rank', c))
  return card
}

export function cardsEl(cards: Card[], size: 'sm' | 'md' = 'md', className = 'ddz-cards'): HTMLElement {
  const box = el('span', className)
  for (const c of cards) box.append(cardEl(c, size))
  return box
}

function saidEl(said: Said | null): HTMLElement {
  const box = el('div', 'ddz-said')
  if (!said) return box
  box.dataset.kind = said.kind
  if (said.kind === 'play') box.append(el('span', 'ddz-label', '出了'), cardsEl(said.cards, 'sm'))
  else box.append(el('span', 'ddz-word', said.kind === 'bid' ? bidWords(said.bid) : '不出'))
  return box
}

/** Where each seat sits: the own student at the bottom (or the first seat), the next to play on the right. */
export function seatPlaces(r: GameRecord, own: number | null): Record<number, 'bottom' | 'right' | 'left'> {
  const me = Math.max(0, r.seats.findIndex((s) => own !== null && s.studentId === own))
  return { [me]: 'bottom', [(me + 1) % 3]: 'right', [(me + 2) % 3]: 'left' }
}

function seatEl(r: GameRecord, i: number, place: string, t: TableState, own: number | null, turn: boolean): HTMLElement {
  const seat = r.seats[i]
  const box = el('section', 'ddz-seat')
  box.dataset.place = place
  box.setAttribute('aria-label', seatName(seat))
  if (turn) box.dataset.turn = ''
  if (own !== null && seat.studentId === own) box.dataset.own = ''
  const who = el('div', 'ddz-who')
  const face = seat.bot ? avatar({ kind: 'sparring' }, 'lg') : avatar(seat, 'lg')
  const info = el('div', 'ddz-info')
  const name = seat.bot ? el('span', 'rp-name', seat.displayName) : nameTag(seat, own)
  const marks = el('span', 'ddz-marks')
  if (t.landlord === i) marks.append(badge('地主', { tone: 'num', size: 'sm' }))
  else if (t.landlord !== null) marks.append(badge('农民', { tone: 'quiet', size: 'sm' }))
  if (seat.bot) marks.append(badge('陪练', { tone: 'soft', size: 'sm' }))
  if (t.known[i]) marks.append(el('span', 'ddz-count', `剩 ${t.hands[i].length} 张`))
  info.append(name, marks)
  who.append(face, info)
  box.append(who)
  // At the end nothing more is said: only what was left in the hands (nothing for the one who went out).
  if (t.phase !== 'end') box.append(saidEl(t.said[i]))
  if (t.known[i] && (t.phase !== 'end' || t.hands[i].length > 0)) {
    // The cards still held, apart from what was just played.
    const hand = el('div', 'ddz-hand-row')
    hand.append(el('span', 'ddz-label', t.phase === 'end' ? '剩下' : '手牌'), cardsEl(t.hands[i], place === 'bottom' ? 'md' : 'sm', 'ddz-hand'))
    box.append(hand)
  }
  return box
}

function centerEl(r: GameRecord, t: TableState, step: GameStep, own: number | null): HTMLElement {
  const box = el('div', 'ddz-center')
  const bottom = el('div', 'ddz-bottom')
  bottom.append(el('span', 'ddz-label', '底牌'))
  if (t.bottomShown) bottom.append(cardsEl(r.result.bottom ?? r.bottom, 'sm'))
  else {
    const backs = el('span', 'ddz-cards')
    for (let i = 0; i < (r.bottom.length || 3); i++) backs.append(el('span', 'ddz-card ddz-back'))
    bottom.append(backs)
  }
  box.append(bottom)

  if (step.kind === 'end') {
    box.append(endEl(r, own))
    return box
  }
  const play = el('div', 'ddz-play')
  play.setAttribute('aria-hidden', 'true')
  const phase = t.phase === 'deal' ? '发牌' : t.phase === 'bid' ? '叫分' : '出牌'
  play.append(el('p', 'ddz-phase', phase))
  if (step.kind === 'deal') play.append(el('p', 'ddz-now', step.label))
  else if (step.kind === 'landlord') {
    play.append(el('p', 'ddz-now', `${seatName(r.seats[step.seat])} 当地主`))
  } else if (t.now) {
    const who = seatName(r.seats[t.now.seat])
    const said = t.now.said
    if (said.kind === 'play') {
      play.append(el('p', 'ddz-now', `${who} 出 ${said.name}`), cardsEl(said.cards, 'md'))
    } else play.append(el('p', 'ddz-now', `${who} ${said.kind === 'bid' ? bidWords(said.bid) : '不出'}`))
    if (said.kind === 'pass' && t.lead) {
      const lead = el('div', 'ddz-lead')
      lead.append(el('span', 'ddz-label', `要压的是 ${seatName(r.seats[t.lead.seat])} 的 ${t.lead.name}`), cardsEl(t.lead.cards, 'sm'))
      play.append(lead)
    }
  }
  box.append(play)
  return box
}

/** The end: who won, each seat's score, and what the score was multiplied by. */
export function endEl(r: GameRecord, own: number | null): HTMLElement {
  const res = r.result
  const box = el('div', 'ddz-end')
  box.append(el('p', 'ddz-end-title', outcomeWords[res.outcome]))
  if (res.outcome !== 'no_landlord') {
    const ul = el('ul', 'ddz-scores')
    r.seats.forEach((s, i) => {
      const li = el('li', 'ddz-score')
      const won = seatWon(res.outcome, res.landlord, i)
      if (won) li.dataset.won = ''
      const name = el('span', 'ddz-score-name', seatName(s))
      if (own !== null && s.studentId === own) {
        li.dataset.own = ''
        name.append(' ', badge(OWN_MARK, { tone: 'outline', size: 'sm' }))
      }
      li.append(name, el('span', 'ddz-score-role', i === res.landlord ? '地主' : '农民'), el('span', 'ddz-score-num', `${signed(res.scores[i] ?? 0)} 分`))
      ul.append(li)
    })
    box.append(ul)
    const why = [res.base !== null ? `叫了 ${res.base} 分` : null, `倍数 ×${res.multiplier}${res.capped ? '（到了上限）' : ''}`]
    const doubled = res.doublings.map((d) => doublingNames[d.kind]).filter(Boolean)
    if (doubled.length) why.push(`翻倍：${doubled.join('、')}`)
    box.append(el('p', 'ddz-end-how', why.filter(Boolean).join('，')))
  }
  if (!res.ranked) box.append(el('p', 'ddz-end-how', '这局不计入排名。'))
  return box
}

/** Draws step `index` of a game: the three seats and the middle of the table. */
export function drawGameStep(stage: HTMLElement, r: GameRecord, steps: GameStep[], own: number | null, index: number, _ctx: StepContext): void {
  const t = tableAt(r, steps, index)
  const step = steps[index]
  const places = seatPlaces(r, own)
  const turn = step.kind === 'action' ? step.action.seat : step.kind === 'landlord' ? step.seat : null
  const table = el('div', 'ddz-table')
  table.dataset.phase = t.phase
  const order = [0, 1, 2].sort((a, b) => ['left', 'right', 'bottom'].indexOf(places[a]) - ['left', 'right', 'bottom'].indexOf(places[b]))
  const seats = order.map((i) => seatEl(r, i, places[i], t, own, turn === i))
  table.append(seats[0], seats[1], centerEl(r, t, step, own), seats[2])
  stage.replaceChildren(table)
}

/** When the game ended: 12月3日 20:15. */
export const gameWhen = (endedAt: string, now: Date = new Date()): string => schoolDateTime(new Date(endedAt), now)
