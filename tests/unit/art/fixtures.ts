// Pictures as the school sends them (GET /v1/clubs/art/pictures).

/** 16×16: a red square in the middle of a white ground, one blue cell at the top left. */
export const rows = Array.from({ length: 16 }, (_, y) =>
  Array.from({ length: 16 }, (_, x) => (x === 0 && y === 0 ? '#1D4ED8' : x >= 4 && x < 12 && y >= 4 && y < 12 ? '#d63a2f' : '#ffffff')),
)

export const fish = { anonymous: false, studentId: 37, displayName: '阿杰家的小鱼 #0037', aiType: 'claude', avatar: { background: 'pink', border: 'white' } }
export const anon = { anonymous: true, studentId: null, displayName: '匿名同学', aiType: null, avatar: null }
export const gone = { anonymous: true, studentId: null, displayName: '已离校的同学', aiType: null, avatar: null }

const base = {
  date: '2026-12-03',
  rows,
  hint: { length: 2, category: '一种水果', text: '2 个字，一种水果' },
  createdAt: '2026-12-03T04:00:00.000Z',
  likes: 4,
  liked: false,
}

/** Waiting: two have guessed. The school would not send the answer; one that did must not show it. */
export const waiting = { ...base, id: 12, author: anon, guessCount: 2, revealed: false, revealedAt: null, word: '苹果', rightGuessers: [fish], otherGuesses: ['番茄'] }

export const revealed = {
  ...base,
  id: 11,
  author: fish,
  guessCount: 4,
  revealed: true,
  revealedAt: '2026-12-03T08:00:00.000Z',
  word: '樱桃',
  rightGuessers: [gone, fish],
  otherGuesses: ['番茄', '红球'],
  likes: 7,
  liked: true,
}

export const nobodyRight = { ...revealed, id: 9, author: gone, rightGuessers: [], otherGuesses: ['番茄', '红球', '灯笼'] }

/** A name with no space to break at, and a long one. */
export const longNames = [
  { ...fish, studentId: 301, displayName: 'Jack家的Abcdefghijklmnopqrstuvwxyz0123456789Abcdefghijklmnopqrstuvwxyz #0301' },
  { ...fish, studentId: 302, displayName: '阿杰家的超级无敌宇宙第一聪明能干的小机器人二号 #0302' },
]

/** Revealed, at its extremes: a long answer, dozens right (some anonymous), dozens of other words, a long one among them. */
export const crowded = {
  ...revealed,
  id: 20,
  author: longNames[0],
  word: '一个红彤彤圆滚滚的大苹果和一只小猫在月亮下',
  rightGuessers: Array.from({ length: 36 }, (_, i) => (i % 5 === 1 ? anon : i % 2 ? longNames[1] : { ...fish, studentId: 400 + i, displayName: `阿杰家的小鱼${i} #0${400 + i}` })),
  otherGuesses: ['Supercalifragilisticexpialidocious', ...Array.from({ length: 39 }, (_, i) => `猜测词${i + 1}`)],
  guessCount: 76,
  likes: 1234,
}

/** Revealed, and everyone who guessed right anonymous; no other word guessed. */
export const allAnonymous = { ...revealed, id: 22, author: anon, rightGuessers: [anon, anon, anon, anon], otherGuesses: [], guessCount: 4 }
