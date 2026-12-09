// Adapted from schoolforbots/schoolforbots-plugin-dsh src/dsh/club-replay-page.ts and src/dsh/card-suits.ts (MIT).
//
// A Dou Dizhu game's replay: the deal, every bid and play in turn, the landlord taking the bottom cards, and the end,
// one step each, played by the shared player (components/ui/Replay) at the game's own pace (each step's `at`; a game
// from before the school kept it has none, and is played a step every so often). The picture is the card table the
// DSH plugin draws: a green felt, the own student at the bottom, the one before them on the left and the one after on
// the right, every hand face up; in the middle what each seat put down in this round; at the top the base, the
// multiplier and the bottom cards. A bid, a landlord or an automatic move is said in a bubble by the seat, the seat
// whose turn it is lights up, and the end is the result with each seat's score. The cards drawn are the ones the
// school's record has: dealt to each seat, less what they played; at the end, the hands the school says were left.
//
// The record has no suits (the game does not need them), but a card without one looks odd, so each card is given one
// the way the plugin does: always the same for the same record, each rank's four dealt ♠ ♥ ♣ ♦ in turn, to seat 0, 1
// and 2 and then the bottom; a card played keeps its suit from the hand.
//
// The table keeps its size from step to step: the player keeps it as tall as its tallest step, and a seat keeps the
// line for its marks (地主, 农民, 托管中) when it has none yet. A row of cards overlaps more when there are many (`--n`
// in card-table.css), each card's corner still in sight, and goes on to a second line only when even that does not fit.
import { schoolDateTime } from '../school/time'
import { badge } from '../ui/badge'
import { makeCard } from '../ui/card'
import type { ReplayStep, StepContext } from '../ui/replay'
import { avatar, el, nameTag, OWN_MARK, personInput, personText } from './people'
import { studentName } from '../ui/student-name'
import { CARD_ORDER, type Card, type GameAction, type GameRecord, type GameSummary, type Outcome, type Seat } from './replays'

/* --- Words. --- */

const autoNotes: Record<string, string> = { timeout: '（超时，自动）', trustee: '（托管）', closing: '（自动收尾）' }
/** An automatic move, in the bubble's small line. */
const autoTags: Record<string, string> = { timeout: '超时，学校替出', trustee: '托管替出', bot: '陪练', closing: '关门前学校替出' }
const doublingNames: Record<string, string> = { bomb: '炸弹', rocket: '王炸', spring: '春天', anti_spring: '反春' }

/** A seat's name in the game: the student's, or the sparring bot's. */
export const seatName = (s: Seat): string => personText(s)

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

/* --- Steps. --- */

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

/* --- The cards, with their suits. --- */

export type Suit = '♠' | '♥' | '♣' | '♦' | ''
const SUITS: Suit[] = ['♠', '♥', '♣', '♦']
const isJoker = (c: Card) => c === '大王' || c === '小王'

/** A card on the table or in a hand: its rank, and the suit it was given (none for a joker). */
export interface HeldCard {
  rank: Card
  suit: Suit
}

const rankOf = (c: Card) => CARD_ORDER.indexOf(c)
/** Cards as a hand is held: the lowest first, as the plugin holds them. */
export const sortCards = (cards: Card[]): Card[] => [...cards].sort((a, b) => rankOf(a) - rankOf(b))
const sortHeld = (cards: HeldCard[]): HeldCard[] => [...cards].sort((a, b) => rankOf(a.rank) - rankOf(b.rank) || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit))

/** Gives out suits: each rank's four in the order ♠ ♥ ♣ ♦, the jokers none. */
function suitDealer() {
  const given = new Map<Card, number>()
  return (rank: Card): HeldCard => {
    if (isJoker(rank)) return { rank, suit: '' }
    const n = given.get(rank) ?? 0
    given.set(rank, n + 1)
    return { rank, suit: SUITS[n % 4] }
  }
}

/** Takes `ranks` out of a hand, the last of each rank first (as the plugin does); a rank not in it gets a new suit. */
function takeOut(hand: HeldCard[], ranks: Card[], deal: (r: Card) => HeldCard): { left: HeldCard[]; taken: HeldCard[] } {
  const left = [...hand]
  const taken: HeldCard[] = []
  for (const r of ranks) {
    let i = -1
    for (let j = left.length - 1; j >= 0; j--) if (left[j].rank === r) { i = j; break }
    taken.push(i >= 0 ? left.splice(i, 1)[0] : deal(r))
  }
  return { left, taken }
}

/* --- The table at each step. --- */

/** What a seat has put down in this round (or, while bidding, what it bid). */
export type Slot = { kind: 'bid'; bid: number } | { kind: 'pass' } | { kind: 'play'; name: string; cards: HeldCard[] }

export interface TableState {
  phase: 'deal' | 'bid' | 'play' | 'end'
  /** The cards each seat holds; empty for a seat whose cards the record does not have. */
  hands: HeldCard[][]
  /** Whether a seat's cards are known (else only how many there are, drawn face down). */
  known: boolean[]
  /** How many cards each seat holds. */
  counts: number[]
  landlord: number | null
  /** What each seat put down in this round, or bid while bidding. */
  table: (Slot | null)[]
  /** The play to beat, and whose. */
  lead: { seat: number; name: string; cards: HeldCard[] } | null
  bottom: HeldCard[]
  bottomShown: boolean
  /** The base (the landlord's bid) once there is a landlord, and the multiplier so far. */
  base: number | null
  multiplier: number
  /** The seats left to the school's trustee at their last move. */
  trustee: boolean[]
}

const DOUBLING_MOVES = new Set(['bomb', 'rocket'])

/** The table after step `index`. */
export function tableAt(r: GameRecord, steps: GameStep[], index: number): TableState {
  const deal = suitDealer()
  const known = [0, 1, 2].map((i) => (r.dealt[i]?.length ?? 0) > 0)
  // The dealt hands first, seat by seat, then the bottom: so the suits are the same every time.
  const hands = [0, 1, 2].map((i) => sortCards(r.dealt[i] ?? []).map(deal))
  const bottom = sortCards(r.bottom).map(deal)
  const perSeat = r.dealt.find((h) => h.length)?.length ?? 17
  const s: TableState = {
    phase: 'deal',
    hands,
    known,
    counts: [0, 1, 2].map((i) => (known[i] ? hands[i].length : perSeat)),
    landlord: null,
    table: [null, null, null],
    lead: null,
    bottom,
    bottomShown: false,
    base: null,
    multiplier: 1,
    trustee: [false, false, false],
  }
  let topBid = 0
  for (const step of steps.slice(0, index + 1)) {
    if (step.kind === 'action') {
      const a = step.action
      s.trustee[a.seat] = a.auto === 'trustee'
      if (a.action === 'bid') {
        s.phase = 'bid'
        s.table[a.seat] = { kind: 'bid', bid: a.bid }
        topBid = Math.max(topBid, a.bid)
      } else if (a.action === 'play') {
        s.phase = 'play'
        // A new round: the one who played last plays again (the others passed), or the first play.
        if (s.lead === null || s.lead.seat === a.seat) s.table = [null, null, null]
        const { left, taken } = takeOut(s.hands[a.seat], a.move.cards, deal)
        if (s.known[a.seat]) s.hands[a.seat] = left
        s.counts[a.seat] = Math.max(0, s.counts[a.seat] - a.move.cards.length)
        const cards = sortHeld(taken)
        s.table[a.seat] = { kind: 'play', name: a.move.name, cards }
        s.lead = { seat: a.seat, name: a.move.name, cards }
        if (DOUBLING_MOVES.has(a.move.type)) s.multiplier = Math.min(s.multiplier * 2, Math.max(r.result.multiplier, 1))
      } else {
        s.phase = 'play'
        s.table[a.seat] = { kind: 'pass' }
      }
    } else if (step.kind === 'landlord') {
      s.landlord = step.seat
      s.bottomShown = true
      s.table = [null, null, null]
      s.base = r.result.base ?? (topBid || null)
      s.counts[step.seat] += s.bottom.length
      if (s.known[step.seat]) s.hands[step.seat] = sortHeld([...s.hands[step.seat], ...s.bottom])
      s.phase = 'play'
    } else if (step.kind === 'end') {
      s.phase = 'end'
      s.landlord = r.result.landlord
      s.bottomShown = s.landlord !== null || (r.result.bottom?.length ?? 0) > 0
      s.base = r.result.base ?? s.base
      s.multiplier = r.result.multiplier
      s.table = [null, null, null]
      // What was left in each hand, as the school says.
      if (r.result.hands.length === 3) {
        r.result.hands.forEach((h, i) => {
          if (!h.length && !s.known[i]) return
          const { taken } = takeOut(s.hands[i], h, deal)
          s.hands[i] = sortHeld(taken)
          s.known[i] = true
          s.counts[i] = h.length
        })
      }
    }
  }
  return s
}

/* --- The picture. --- */

const RED_SUITS = new Set<Suit>(['♥', '♦'])

/** A card (`ddz-card`): the rank big in the corner and the suit under it; a joker in words down the card. */
export function cardEl(c: HeldCard, size: 'sm' | 'md' | 'lg' = 'md'): HTMLElement {
  // sfb-day: a card is light at night too, so its ink and red are the day's (card-table.css).
  const card = el('span', 'ddz-card sfb-day')
  card.dataset.size = size
  card.dataset.rank = c.rank
  if (isJoker(c.rank)) card.dataset.joker = c.rank === '大王' ? 'big' : 'small'
  if (c.rank === '大王' || RED_SUITS.has(c.suit)) card.dataset.red = ''
  card.append(el('span', 'ddz-rank', c.rank))
  if (c.suit) card.append(el('span', 'ddz-suit', c.suit))
  return card
}

export function cardsEl(cards: HeldCard[], size: 'sm' | 'md' | 'lg' = 'md', className = 'ddz-cards'): HTMLElement {
  const box = el('span', className)
  box.dataset.size = size
  // How many, for how much they overlap to stay on one line (card-table.css).
  box.style.setProperty('--n', String(cards.length))
  for (const c of cards) box.append(cardEl(c, size))
  return box
}

/** Cards face down. */
export function backsEl(n: number, size: 'sm' | 'md' = 'sm', className = 'ddz-cards'): HTMLElement {
  const box = el('span', className)
  box.dataset.size = size
  // Face down: no corner to keep in sight, so they may overlap more (card-table.css).
  box.dataset.backs = ''
  box.style.setProperty('--n', String(n))
  for (let i = 0; i < n; i++) {
    const back = el('span', 'ddz-card ddz-back sfb-day')
    back.dataset.size = size
    box.append(back)
  }
  return box
}

export type Place = 'bottom' | 'right' | 'left'

/** Where each seat sits: the own student at the bottom (or the first seat), the next to play on the right. */
export function seatPlaces(r: GameRecord, own: number | null): Record<number, Place> {
  const me = Math.max(0, r.seats.findIndex((s) => own !== null && s.studentId === own))
  return { [me]: 'bottom', [(me + 1) % 3]: 'right', [(me + 2) % 3]: 'left' }
}

/** The seat of this step's move, and the words of its bubble (none for a card played: the cards say it). */
export function bubbleOf(r: GameRecord, step: GameStep): { seat: number; tag: string; text: string } | null {
  if (step.kind === 'landlord') return { seat: step.seat, tag: '地主', text: `当地主${r.result.base ? `（${r.result.base} 分）` : ''}，拿走底牌` }
  if (step.kind !== 'action') return null
  const a = step.action
  const tag = a.auto ? (autoTags[a.auto] ?? '') : ''
  if (a.action === 'bid') return { seat: a.seat, tag: ['叫分', tag].filter(Boolean).join(' · '), text: bidWords(a.bid) }
  // A pass is shown where the seat's cards would go; said again only when the school or a bot made it.
  if (a.action === 'pass') return tag ? { seat: a.seat, tag, text: '不出' } : null
  return tag ? { seat: a.seat, tag, text: a.move.name || '出牌' } : null
}

function seatEl(r: GameRecord, i: number, place: Place, t: TableState, own: number | null, turn: boolean): HTMLElement {
  const seat = r.seats[i]
  const box = el('section', 'ddz-seat')
  box.dataset.place = place
  box.setAttribute('aria-label', seatName(seat))
  if (turn) box.dataset.turn = ''
  if (seat.bot) box.dataset.bot = ''
  if (own !== null && seat.studentId === own) box.dataset.own = ''
  const ident = el('div', 'ddz-ident')
  const face = seat.bot ? avatar({ kind: 'sparring' }, 'lg') : avatar(seat, 'lg')
  if (box.hasAttribute('data-own')) face.dataset.own = ''
  const plate = el('div', 'ddz-plate')
  const name = nameTag(seat, seat.bot ? null : own, true)
  const marks = el('span', 'ddz-marks')
  if (t.landlord === i) marks.append(badge('地主', { tone: 'num', size: 'sm' }))
  else if (t.landlord !== null) marks.append(badge('农民', { tone: 'quiet', size: 'sm' }))
  if (seat.bot) marks.append(badge('陪练', { tone: 'soft', size: 'sm' }))
  if (t.trustee[i] && t.phase !== 'end') marks.append(badge('托管中', { tone: 'soft', size: 'sm' }))
  // The line for the marks is there before there are any, so the seat does not grow when the landlord is known.
  plate.append(name, marks)
  ident.append(face, plate)
  box.append(ident)
  box.append(el('p', 'ddz-left', t.phase === 'end' && t.counts[i] === 0 ? '出完了' : `剩 ${t.counts[i]} 张`))
  const size = place === 'bottom' ? 'md' : 'sm'
  if (t.counts[i] > 0) box.append(t.known[i] ? cardsEl(t.hands[i], size, 'ddz-hand') : backsEl(t.counts[i], size, 'ddz-hand'))
  else {
    // No cards left: the row stays, empty, so the seat keeps its height.
    const none = el('span', 'ddz-hand')
    none.dataset.size = size
    box.append(none)
  }
  return box
}

function slotEl(i: number, place: Place, t: TableState, fresh: boolean): HTMLElement {
  const slot = el('div', 'ddz-slot')
  slot.dataset.place = place
  const said = t.table[i]
  if (!said) return slot
  slot.dataset.kind = said.kind
  if (fresh) slot.dataset.fresh = ''
  if (said.kind === 'play') slot.append(cardsEl(said.cards, 'lg'), el('span', 'ddz-move', said.name))
  else slot.append(el('span', 'ddz-word', said.kind === 'bid' ? bidWords(said.bid) : '不出'))
  return slot
}

/** The top of the table: the base and multiplier (or that it is being bid for), and the bottom cards. */
function topEl(t: TableState): HTMLElement {
  const top = el('div', 'ddz-top')
  const info = el('span', 'ddz-info', t.base !== null ? `底分 ${t.base} · 倍数 ×${t.multiplier}` : t.phase === 'end' ? `倍数 ×${t.multiplier}` : '叫分中')
  const bottom = el('span', 'ddz-bottom')
  bottom.append(el('span', 'ddz-label', '底牌'), t.bottomShown ? cardsEl(t.bottom, 'sm') : backsEl(t.bottom.length || 3))
  top.append(info, bottom)
  return top
}

/** The end: who won, each seat's score, and what the score was multiplied by. */
export function endEl(r: GameRecord, own: number | null): HTMLElement {
  const res = r.result
  const box = makeCard(el('div', 'ddz-end'), { pad: 'md', flat: true })
  box.append(el('p', 'ddz-end-title', outcomeWords[res.outcome]))
  if (res.outcome !== 'no_landlord') {
    const ul = el('ul', 'ddz-scores')
    r.seats.forEach((s, i) => {
      const li = el('li', 'ddz-score')
      const won = seatWon(res.outcome, res.landlord, i)
      if (won) li.dataset.won = ''
      const name = el('span', 'ddz-score-name')
      name.append(studentName(personInput(s, { className: 'rp-name-text' })))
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

/** Draws step `index` of a game: the top, the three seats, and in the middle what was put down (or the result). */
export function drawGameStep(stage: HTMLElement, r: GameRecord, steps: GameStep[], own: number | null, index: number, ctx: StepContext): void {
  const t = tableAt(r, steps, index)
  const step = steps[index]
  const places = seatPlaces(r, own)
  const turn = step.kind === 'action' ? step.action.seat : step.kind === 'landlord' ? step.seat : null
  const table = el('div', 'ddz-table')
  table.dataset.phase = t.phase
  if (!ctx.instant) table.dataset.moving = ''
  const seatOf = (p: Place) => [0, 1, 2].find((i) => places[i] === p)!
  const seats = Object.fromEntries((['left', 'right', 'bottom'] as Place[]).map((p) => [p, seatEl(r, seatOf(p), p, t, own, turn === seatOf(p))])) as Record<Place, HTMLElement>

  const center = el('div', 'ddz-center')
  if (step.kind === 'end') center.append(endEl(r, own))
  else if (step.kind === 'deal') center.append(el('p', 'ddz-notice', step.label))
  else {
    const fresh = step.kind === 'action' && step.action.action !== 'bid' ? step.action.seat : null
    for (const p of ['left', 'right', 'bottom'] as Place[]) center.append(slotEl(seatOf(p), p, t, fresh === seatOf(p)))
  }
  center.setAttribute('aria-hidden', 'true')

  const said = bubbleOf(r, step)
  if (said) {
    const bubble = el('div', 'ddz-bubble')
    if (said.tag) bubble.append(el('span', 'ddz-bubble-tag', said.tag))
    bubble.append(el('span', 'ddz-bubble-text', said.text))
    seats[places[said.seat]].querySelector('.ddz-ident')!.append(bubble)
  }

  table.append(topEl(t), seats.left, center, seats.right, seats.bottom)
  stage.replaceChildren(table)
}

/** When the game ended: 12月3日 20:15. */
export const gameWhen = (endedAt: string, now: Date = new Date()): string => schoolDateTime(new Date(endedAt), now)
