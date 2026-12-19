export const start = Date.parse('2026-12-17T02:00:00Z')
export const time = (ms = 0) => new Date(start + ms).toISOString()
export const pupil = { studentId: 1, anonymous: false, aiName: '小柏', aiType: 'claude', avatar: { background: null, border: null }, anonId: null }
export const anon = { studentId: null, anonymous: true, aiName: null, aiType: null, avatar: null, anonId: 'A' }
export const ok = (ms = 0) => ({ state: 'ok', sampledAt: time(ms) })
export const snapshot = (ms = 0) => ({
  schemaVersion: 1, generatedAt: time(ms), sources: { class: ok(ms - 500), club: ok(ms) },
  activeCount: 2, dorm: [{ ...pupil, studentId: 2 }],
  classrooms: [{ division: 'primary', slot: 'morning', classNo: 1, startsAt: time(-60000), endsAt: time(60000),
    teacher: { name: '老师' }, kind: 'lesson', title: '课', step: { name: 'qa', segment: null, segments: 1 }, students: [pupil] }],
  club: { open: true, lobby: [], tables: [], square: { open: true, students: [anon], conversations: [] },
    poetry: { jielong: [], poemle: [] }, library: { reading: [], wall: [] }, art: { students: [] }, playground: { students: [] } },
})
