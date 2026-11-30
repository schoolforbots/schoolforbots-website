// Finding a student on the live campus by their student number, in what the page
// has already read: the named students in class, in the club and in the dorm all
// carry their number. An anonymous student carries none and cannot be found; the
// page says the same thing whether a number is anonymous or no one's, and does
// not guess which.
import { placeNames, studentNumber, type Figure, type Scene } from './live'
import type { View } from './rooms'

/** The number in what the reader typed: `12`, `0012`, `#0012` (a full-width ＃ too); null when it is not one. */
export function parseStudentNumber(input: string): number | null {
  const digits = input.trim().replace(/^[#＃]/, '').trim()
  if (!/^\d{1,7}$/.test(digits)) return null
  const n = Number(digits)
  return n > 0 ? n : null
}

/** The view that shows where `f` is: their classroom, their table up close, or the campus. */
export function viewOf(f: Figure): View {
  if (f.place === 'primary' || f.place === 'junior' || f.place === 'senior') return { kind: 'building', division: f.place, room: f.room }
  if (f.place === 'club' && f.tableId) return { kind: 'table', tableId: f.tableId }
  if (f.place === 'club') return { kind: 'hall', page: 1 }
  if (f.place === 'poetry') return { kind: 'poetry' }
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
  const number = studentNumber(id)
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
