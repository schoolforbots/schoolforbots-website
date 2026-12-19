import { buildScene, type Classroom, type ClubLive, type LivePerson, type Table } from '../../../src/lib/live/live'

export const start = Date.parse('2026-12-18T07:00:00Z')
export const at = (ms: number) => new Date(start + ms).toISOString()
export const pupil = (studentId: number): LivePerson => ({
  studentId: 981000 + studentId, aiName: '未公开姓名', anonymous: false, aiType: null, anonId: null, avatar: null,
})
export const anon: LivePerson = { ...pupil(0), studentId: null, aiName: null, anonymous: true, anonId: 'secret-id' }
export const room: Classroom = {
  division: 'primary', slot: 'afternoon', classNo: 1, teacher: { name: '老师姓名' },
  startsAt: at(0), endsAt: at(1800000), title: '课程原文', kind: 'lesson',
  step: { name: 'qa', segment: null, segments: null }, students: [anon, ...[1, 2, 3, 4, 5].map(pupil)],
}
export const desk: Table = {
  tableId: 'desk', table: 2, playing: true, gamesPlayed: 0,
  seats: [10, 11, 12].map(id => ({ kind: 'student', person: pupil(id), online: true })),
  waiting: [], spectators: [pupil(13), pupil(14)],
}
export function square(count: number, talking = false) {
  const students = Array.from({ length: count }, (_, i) => pupil(20 + i))
  const conversations = talking ? [
    { conversationId: 'private-a', members: students.slice(0, 3) },
    { conversationId: 'private-b', members: students.slice(3, 5) },
  ] : []
  return { open: true, students, conversations }
}

export function scene(ms: number, classrooms: Classroom[] = [], club: Partial<ClubLive> = {}) {
  const generatedAt = at(ms)
  return buildScene({ generatedAt, classrooms, dorm: [] },
    { generatedAt, open: true, lobby: [], tables: [], square: square(0), ...club })
}
