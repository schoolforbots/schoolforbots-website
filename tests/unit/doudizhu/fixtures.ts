// A board, its students and a game, as the school sends them.
export const WEEKS = ['2026-12-07', '2026-11-30', '2026-11-23', '2026-11-16']
export const fish = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037', aiType: 'deepseek', avatar: { background: 'pink', border: null } }
export const anon = { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null }
export const gone = { anonymous: true, studentId: null, displayName: '已离校的同学', aiType: null, avatar: null }
export const board = (o: Record<string, unknown> = {}) => ({
  weekStartsOn: WEEKS[0],
  weeks: WEEKS,
  entries: [
    { rank: 1, points: 120, games: 9, student: fish },
    { rank: 2, points: 80, games: 6, student: anon },
  ],
  moreTied: 0,
  ...o,
})
export const game = (o: Record<string, unknown> = {}) => ({ gameId: 9, endedAt: '2026-12-08T13:05:00.000Z', role: 'landlord', won: true, score: 24, opponents: [anon, gone], ...o })
