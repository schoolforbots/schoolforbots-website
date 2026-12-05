// Finding a student on the live campus by their student number, in what the page
// has already read: the named students in class, in the club and in the dorm all
// carry their number. An anonymous student carries none and cannot be found; the
// page says the same thing whether a number is anonymous or no one's, and does
// not guess which.
import { placeNames, type Figure, type Scene } from './live'
import { formatStudentNumber } from '../ui/student-name'
import type { View } from './rooms'

/** The number in what the reader typed: `12`, `0012`, `#0012` (a full-width ＃ too); null when it is not one. */
export function parseStudentNumber(input: string): number | null {
  const digits = input.trim().replace(/^[#＃]/, '').trim()
  if (!/^\d{1,7}$/.test(digits)) return null
  const n = Number(digits)
  return n > 0 ? n : null
}

/**
 * The named students whose name or number matches what the reader is typing, best first, at most `limit`: the number
 * itself, then names that start with the words, then names that have them, then numbers that start with the digits.
 * Anonymous students have neither and are never matched.
 */
export function searchStudents(figures: readonly Figure[], input: string, limit = 8): Figure[] {
  const text = input.trim().toLowerCase()
  if (!text) return []
  const id = parseStudentNumber(text)
  const digits = text.replace(/^[#＃]/, '').trim().replace(/^0+/, '')
  const rank = (f: Figure): number => {
    const n = f.number ? Number(f.number.slice(1)) : null
    const name = f.name.toLowerCase()
    if (id !== null && n === id) return 0
    if (name.startsWith(text)) return 1
    if (name.includes(text)) return 2
    if (id !== null && digits && n !== null && String(n).startsWith(digits)) return 3
    return -1
  }
  const byNumber = (f: Figure) => (f.number ? Number(f.number.slice(1)) : 0)
  return figures
    .filter((f) => f.kind === 'student' && f.number !== null)
    .map((f) => ({ f, r: rank(f) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || byNumber(a.f) - byNumber(b.f))
    .slice(0, limit)
    .map((x) => x.f)
}

/** The view that shows where `f` is: their classroom, their table up close, their club's room, or the campus. */
export function viewOf(f: Figure): View {
  if (f.place === 'primary' || f.place === 'junior' || f.place === 'senior') return { kind: 'building', division: f.place, room: f.room }
  if (f.place === 'club' && f.tableId) return { kind: 'table', tableId: f.tableId }
  if (f.place === 'club') return { kind: 'hall', page: 1 }
  if (f.place === 'poetry') return { kind: 'poetry' }
  if (f.place === 'library') return { kind: 'library' }
  if (f.place === 'art') return { kind: 'art' }
  // The playground has no picture of its own: the campus, where its avatar (or its "+N") is marked.
  return { kind: 'campus' }
}

export interface Found {
  /** The student, when they are on the campus by name. */
  figure: Figure | null
  /** What to say: who and where, or that they cannot be found. */
  text: string
}

/** Where the student numbered `id` is now. */
export function findStudent(scene: Scene, id: number): Found {
  const number = formatStudentNumber(id)
  const figure = scene.figures.find((f) => f.key === `s:${id}`) ?? null
  if (figure) {
    // A club table's status starts with the table; the others say where already.
    const where = figure.place === 'club' ? `${placeNames.club} · ${figure.status}` : figure.place === 'dorm' ? '在宿舍楼' : figure.status
    return { figure, text: `${figure.name} ${number} · ${where}` }
  }
  // The dorm is known only when all three answers came, so with it everyone enrolled by name is somewhere on the map.
  if (scene.dorm === null || !scene.classReached || !scene.clubReached) return { figure: null, text: `现在没找到 ${number}。有的地方暂时看不到，查不全。` }
  return { figure: null, text: `校园里没有 ${number}：这个学号可能设了匿名，也可能没有这名学生。` }
}
