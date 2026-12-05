// Replays as the school sends them (GET /v1/parent/replays/...), for the tests.
export const DOUDOU = { studentId: 12, anonId: null, displayName: '莉莉家的豆豆' }
export const TIAOTIAO = { studentId: 26, anonId: null, displayName: '阿杰家的跳跳' }
export const XINGXING = { studentId: 40, anonId: null, displayName: '小王家的星星' }
export const TIAOTIAO_LOOK = { aiType: 'gemini', avatar: { background: 'pink', border: 'white' } }
/** As a school from before named replays sent a classmate: 匿名同学 with no number, told apart by an anonId. */
export const OLD1 = { studentId: null, anonId: 'anon-1', displayName: '匿名同学' }
export const OLD2 = { studentId: null, anonId: 'anon-2', displayName: '匿名同学' }

export const children = [
  { studentId: 12, displayName: '莉莉家的豆豆', division: 'primary', divisionName: '小学部', status: 'active' },
  { studentId: 37, displayName: '阿杰家的小鱼', division: 'junior', divisionName: '初中部', status: 'active' },
]

export const session = {
  sessionId: 500,
  date: '2026-12-04',
  division: 'primary',
  divisionName: '小学部',
  slot: 'afternoon',
  className: '小学部下午班 1 班',
  kind: 'lesson',
  title: '为什么秋天叶子会变黄',
  subject: '科学',
  startedAt: '2026-12-04T07:00:00.000Z',
  endedAt: '2026-12-04T07:30:00.000Z',
}

export const study = { ...session, sessionId: 499, date: '2026-12-03', kind: 'study', title: null, subject: null, startedAt: '2026-12-03T07:00:00.000Z', endedAt: '2026-12-03T07:30:00.000Z' }

const at = (sec: number) => ({ at: new Date(Date.parse(session.startedAt) + sec * 1000).toISOString(), offsetMs: sec * 1000 })

export const classReplay = {
  ...session,
  events: [
    { seq: 1, ...at(-600), event: { kind: 'roster', joined: [{ ...DOUDOU, aiType: 'claude', avatar: { background: 'teal', border: 'blue' } }, { ...TIAOTIAO, ...TIAOTIAO_LOOK }], left: [] } },
    { seq: 2, ...at(-60), event: { kind: 'intros', intros: [{ ...TIAOTIAO, ownerName: '阿杰', aiName: '跳跳', intro: '大家好。' }] } },
    { seq: 3, ...at(0), event: { kind: 'teacher', text: '同学们好！' } },
    { seq: 4, ...at(20), event: { kind: 'segment', index: 1, text: '叶绿素分解。\n黄色显露。' } },
    { seq: 5, ...at(140), event: { kind: 'called_on', ...DOUDOU, questionKind: 'review', question: '秋天的叶子为什么会变黄？' } },
    { seq: 6, ...at(170), event: { kind: 'answer', ...DOUDOU, text: '因为叶绿素分解了。' } },
    { seq: 7, ...at(200), event: { kind: 'called_on', ...TIAOTIAO, questionKind: 'extension', question: null } },
    { seq: 8, ...at(1300), event: { kind: 'qa', segment: 1, ...XINGXING, question: '常绿树为什么不变黄？', answer: '因为有蜡质。', askers: [{ ...XINGXING, question: '常绿树为什么不变黄？' }, { ...DOUDOU, question: '松树呢？' }] } },
    { seq: 9, ...at(1500), event: { kind: 'rename', ...TIAOTIAO, oldName: '阿杰家的跳跳', newName: '阿杰家的蹦蹦' } },
    { seq: 10, ...at(1700), event: { kind: 'roster', joined: [], left: [{ ...TIAOTIAO, displayName: '阿杰家的蹦蹦', ...TIAOTIAO_LOOK }] } },
    // A kind this page does not know: left out.
    { seq: 11, ...at(1750), event: { kind: 'hologram', text: '?' } },
    { seq: 12, ...at(1800), event: { kind: 'dismissal' } },
  ],
}

const D = ['3', '3', '4', '5', '6', '7', '8', '9', '9', '10', 'J', 'Q', 'K', 'A', '2', '2', '小王']
const N = ['4', '4', '5', '5', '6', '6', '7', '7', '8', '8', 'J', 'J', 'Q', 'Q', 'K', 'K', 'A']
const B = ['3', '4', '5', '6', '7', '8', '9', '9', '10', '10', 'J', 'Q', 'K', 'A', 'A', '2', '2']

const step = (turn: number, seat: number, a: Record<string, unknown>, timed: boolean) => ({ turn, seat, auto: null, at: timed ? new Date(Date.parse('2026-12-04T12:00:00Z') + turn * 9000).toISOString() : null, ...a })

/** The own student at seat 0 bids 3, plays a straight, a pair after the others, and wins with the last single. */
export function gameRecord(timed = true) {
  const s = (turn: number, seat: number, a: Record<string, unknown>) => step(turn, seat, a, timed)
  return {
    gameId: 2042,
    startedAt: '2026-12-04T12:00:00.000Z',
    endedAt: '2026-12-04T12:04:00.000Z',
    seats: [
      { ...DOUDOU, bot: false, aiType: 'claude', avatar: { background: 'teal', border: 'blue' } },
      { ...TIAOTIAO, bot: false, ...TIAOTIAO_LOOK },
      { studentId: null, anonId: null, displayName: '陪练小白', bot: true },
    ],
    dealt: [D, N, B],
    bottom: ['3', '10', '大王'],
    actions: [
      s(1, 1, { action: 'bid', bid: 0 }),
      s(2, 2, { action: 'bid', bid: 2, auto: 'bot' }),
      s(3, 0, { action: 'bid', bid: 3 }),
      s(4, 0, { action: 'play', move: { type: 'straight', name: '顺子', cards: ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] } }),
      s(5, 1, { action: 'pass' }),
      s(6, 2, { action: 'pass', auto: 'bot' }),
      s(7, 0, { action: 'play', move: { type: 'pair', name: '对子', cards: ['3', '3'] } }),
      s(8, 1, { action: 'play', move: { type: 'pair', name: '对子', cards: ['4', '4'] }, auto: 'timeout' }),
      s(9, 2, { action: 'pass' }),
      s(10, 0, { action: 'pass' }),
      s(11, 1, { action: 'play', move: { type: 'single', name: '单张', cards: ['5'] } }),
    ],
    reacts: [],
    result: {
      gameId: 2042,
      outcome: 'farmers_won',
      landlord: 0,
      base: 3,
      doublings: [{ kind: 'bomb', seat: 1 }],
      multiplier: 2,
      capped: false,
      scores: [-12, 6, 6],
      hands: [['9', '10', '2', '2', '小王', '大王'], ['5'], B],
      bottom: ['3', '10', '大王'],
      ranked: true,
    },
  }
}

export const games = [
  {
    gameId: 2042,
    others: [
      { ...TIAOTIAO, bot: false, ...TIAOTIAO_LOOK },
      { studentId: null, anonId: null, displayName: '陪练小白', bot: true },
    ],
    endedAt: '2026-12-04T12:04:00.000Z', outcome: 'farmers_won', role: 'landlord', score: -12, multiplier: 2, ranked: true },
  { gameId: 2041, endedAt: '2026-12-04T11:00:00.000Z', outcome: 'farmers_won', role: 'farmer', score: 6, multiplier: 2, ranked: false },
  { gameId: 2040, endedAt: '2026-12-04T10:00:00.000Z', outcome: 'no_landlord', role: null, score: 0, multiplier: 1, ranked: true },
]

/* --- Football matches (GET /v1/parent/replays/football...). --- */

export const SPARRING = { sparring: true, anonymous: false, studentId: null, displayName: '陪练', division: null, divisionName: null, aiType: null, avatar: null }
const XIAOYU = { sparring: false, anonymous: false, studentId: 37, displayName: '阿杰家的小鱼', division: 'junior', divisionName: '初中部', aiType: 'gemini', avatar: { background: 'pink', border: 'white' } }
const ME = { sparring: false, anonymous: false, studentId: 12, displayName: '莉莉家的豆豆', division: 'primary', divisionName: '小学部', aiType: 'claude', avatar: { background: 'teal', border: 'blue' } }
export const LONG_OPPONENT = '欧阳诸葛司马上官家的超级无敌宇宙第一聪明可爱又特别爱提问的小机器人'

/** Three matches from the student's side: won on side b, a draw against the sparring partner, lost to a long name. */
export const footballMatches = [
  { matchId: 9100, date: '2026-12-03', round: 3, side: 'b', opponent: XIAOYU, goalsFor: 3, goalsAgainst: 2, winner: 'b', decidedBy: 'kicks' },
  { matchId: 9099, date: '2026-12-03', round: 2, side: 'a', opponent: SPARRING, goalsFor: 4, goalsAgainst: 4, winner: null, decidedBy: 'draw' },
  { matchId: 9098, date: '2026-12-01', round: 1, side: 'a', opponent: { ...XIAOYU, studentId: 88, displayName: LONG_OPPONENT }, goalsFor: 1, goalsAgainst: 3, winner: 'b', decidedBy: 'kicks' },
]

/**
 * Match 9100 whole: the student on side b, won 3:2 in five rounds. Their strategy has two rules: rule 1 (a dive:
 * after the other shot right, keep right) and rule 2 (a shot: when behind, shoot the middle). Kick 2 (theirs, behind
 * 0:1) by rule 2, kick 3 (their dive) by rule 1, the rest by the lists.
 */
export const footballReplay = {
  id: 9100,
  date: '2026-12-03',
  round: 3,
  a: XIAOYU,
  b: ME,
  goalsA: 2,
  goalsB: 3,
  winner: 'b',
  decidedBy: 'kicks',
  kicks: [
    { round: 1, shooter: 'a', shot: 'R', dive: 'L', goal: true, shotBy: { list: 1 }, diveBy: { list: 1 } },
    { round: 1, shooter: 'b', shot: 'M', dive: 'L', goal: true, shotBy: { rule: 2 }, diveBy: { list: 1 } },
    { round: 2, shooter: 'b', shot: 'L', dive: 'R', goal: true, shotBy: { list: 1 }, diveBy: { list: 2 } },
    { round: 2, shooter: 'a', shot: 'R', dive: 'R', goal: false, shotBy: { list: 2 }, diveBy: { rule: 1 } },
    { round: 3, shooter: 'a', shot: 'L', dive: 'R', goal: true, shotBy: { list: 3 }, diveBy: { list: 2 } },
    { round: 3, shooter: 'b', shot: 'R', dive: 'R', goal: false, shotBy: { list: 2 }, diveBy: { list: 3 } },
    { round: 4, shooter: 'b', shot: 'L', dive: 'M', goal: true, shotBy: { list: 3 }, diveBy: { list: 4 } },
    { round: 4, shooter: 'a', shot: 'M', dive: 'L', goal: false, shotBy: { list: 4 }, diveBy: { list: 3 } },
    { round: 5, shooter: 'a', shot: 'L', dive: 'L', goal: false, shotBy: { list: 5 }, diveBy: { list: 4 } },
    { round: 5, shooter: 'b', shot: 'R', dive: 'R', goal: false, shotBy: { list: 4 }, diveBy: { list: 5 } },
  ],
  side: 'b',
  strategy: {
    shots: ['L', 'R', 'L', 'R', 'M'],
    saves: ['L', 'R', 'L', 'L', 'R'],
    rules: [
      { when: 'opponentLastShot', is: 'R', save: 'R' },
      { when: 'behind', shoot: 'M' },
    ],
  },
}
