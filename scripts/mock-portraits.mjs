// The pictures parents hand in for the homepage's group photo, at the mock school: taken or not (GET /v1/parent/me), a
// parent's students and how each stands (GET /v1/parent/portraits), handing one in, seeing one, taking one back, with
// the checks in the order the school makes them. Everything is in memory and made up, and nothing is passed on.
//
// `school` is what MOCK_PORTRAITS says: open (the default), closed, or old: a school before the pictures, which says
// nothing of them and answers their paths 404 without the CORS header, so that a page cannot read even that.
//
// Any parent has the mock school's own students; yi@... has one other, and bing@... none.
//
// Faults, for one path each (list, image, submit, delete): MOCK_PORTRAITS_FAULT=submit:lost, several with commas. There
// the school
//   hang   never answers, and has not taken the request;   lost  takes the request, and never answers;
//   held   takes the request, and answers once told to (release=1);
//   cut    breaks the connection, the request not taken;   cut-after  the same, the request taken;
//   stall  stops taking the file in, partway;   cut-halfway  breaks the connection there;
//   expired  has let the sign-in run out (everybody's);    or answers with an error by its code (see REFUSALS), a
//   picture refused by its reason (submit:too_short).
// A browser sends a request again by itself when a connection used before breaks before any answer, or (over HTTP/1.1)
// answers 408: cut and portrait_slow with times=1 are seen by nobody.
// While it runs, all of it changes at /mock/portraits, without a restart:
//   curl "localhost:4330/mock/portraits?school=closed"
//   curl "localhost:4330/mock/portraits?fault=submit:lost&times=1"      # once; without times, until fault=none
//   curl "localhost:4330/mock/portraits?release=1"                      # what was held is answered now
//   curl "localhost:4330/mock/portraits?approve=1"                      # as an administrator: picture 1 passed
//   curl "localhost:4330/mock/portraits?reject=2&reason=other&note=..." # refused; remove=1&reason=... takes one down
//   curl "localhost:4330/mock/portraits?anonymous=12,37"                # these students are anonymous now
//   curl "localhost:4330/mock/portraits?unassigned=12"                  # waiting to be put in a class; gone=12: left
//   curl "localhost:4330/mock/portraits?later=24"                       # that many hours later than it is
//   curl "localhost:4330/mock/portraits?limit=0"                        # a file may take as long as it likes (else 120 s)
//   curl "localhost:4330/mock/portraits?reset=1"                        # nothing handed in, everything as at first
//   curl "localhost:4330/mock/portraits"                                # what there is, and what is set
import { createHash } from 'node:crypto'

const MAX_BYTES = 5 * 1024 * 1024
const MAX_SIDE = 4096
const A_DAY = 5
const HOUR = 3600_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REASONS = ['format', 'animated', 'broken', 'dimensions', 'too_short', 'too_wide', 'not_transparent', 'empty']

/** The errors by code, as the school answers them. */
const REFUSALS = {
  invalid_request: 400,
  portrait_agree: 400,
  not_logged_in: 401,
  forbidden_origin: 403,
  not_found: 404,
  portrait_slow: 408,
  portrait_closed: 409,
  portrait_student: 409,
  portrait_changed: 409,
  portrait_key_reused: 409,
  payload_too_large: 413,
  portrait_refused: 422,
  portrait_daily_limit: 429,
  rate_limited: 429,
  internal_error: 500,
  portrait_busy: 503,
}
const refusal = (code, more = {}) => [REFUSALS[code], { error: { code, message: '模拟学校的说明。', ...more } }]
const beijingDay = (ms) => new Date(ms + 8 * HOUR).toISOString().slice(0, 10)

/** What the file's headers say, chunk by chunk: its kind and size, or the reason it is refused. */
function header(b) {
  if (b.length >= 33 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    if (b.toString('latin1', 12, 16) !== 'IHDR') return 'broken'
    for (let at = 8; at + 8 <= b.length; at += 12 + b.readUInt32BE(at)) {
      const type = b.toString('latin1', at + 4, at + 8)
      if (type === 'acTL') return 'animated'
      if (type === 'IDAT') break
    }
    return { kind: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
  }
  if (b.length >= 30 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const type = b.toString('latin1', 12, 16)
    if (type === 'VP8X') return b[20] & 2 ? 'animated' : { kind: 'webp', w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 }
    if (type === 'VP8L') return { kind: 'webp', w: (b.readUInt32LE(21) & 0x3fff) + 1, h: ((b.readUInt32LE(21) >> 14) & 0x3fff) + 1 }
    if (type === 'VP8 ') return { kind: 'webp', w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff }
    return 'broken'
  }
  return 'format'
}

/**
 * Looks at a picture with sharp, as the school does: { reason } when it is refused; else the picture for looking at
 * (cut to the figure, turned upright), and where the figure was found.
 */
export async function inspect(file) {
  const { default: sharp } = await import('sharp')
  const head = header(file)
  if (typeof head === 'string') return { reason: head }
  if (head.w > MAX_SIDE || head.h > MAX_SIDE) return { reason: 'dimensions' }
  const open = () => sharp(file, { limitInputPixels: MAX_SIDE * MAX_SIDE, failOn: 'warning' })
  try {
    const { hasAlpha, orientation, pages } = await open().metadata()
    if ((pages ?? 1) > 1) return { reason: 'animated' }
    if (!hasAlpha) return { reason: 'not_transparent' }
    const { data, info } = await open().toColourspace('srgb').ensureAlpha().extractChannel('alpha').raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true })
    const { width: w, height: h } = info
    let clear = 0
    let [left, top, right, bottom] = [w, -1, -1, -1]
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const alpha = data[y * w + x]
        if (alpha === 0) clear++
        else if (alpha >= 128) {
          if (top < 0) top = y
          bottom = y
          if (x < left) left = x
          if (x > right) right = x
        }
      }
    }
    if ([0, w - 1, (h - 1) * w, h * w - 1].some((i) => data[i] !== 0) || clear * 10 < w * h) return { reason: 'not_transparent' }
    if (top < 0) return { reason: 'empty' }
    const box = { left, top, width: right - left + 1, height: bottom - top + 1 }
    // A PNG is turned as it says, a WebP is not: as a browser shows them.
    const turn = head.kind === 'png' ? (orientation ?? 1) : 1
    const [fw, fh] = turn >= 5 ? [box.height, box.width] : [box.width, box.height]
    if (fh < 400) return { reason: 'too_short' }
    if (fw * 10 > fh * 12) return { reason: 'too_wide' }
    const cut = await open().toColourspace('srgb').extract(box).png().toBuffer()
    const upright = await sharp(cut).withMetadata({ orientation: turn }).toBuffer()
    const image = await sharp(upright).autoOrient().resize({ height: 1200, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer()
    return { image, ratio: fw / fh, height: fh }
  } catch {
    return { reason: 'broken' }
  }
}

const parseFaults = (text) =>
  new Map(
    (text ?? '')
      .split(',')
      .filter((f) => f.includes(':'))
      .map((f) => f.split(':'))
      .map(([path, kind]) => [path, { kind, times: Infinity }]),
  )

/** @param {{ school?: string, fault?: string, children?: () => { studentId: number, displayName: string }[] }} [o] */
export function createPortraits({ school = 'open', fault = '', children = () => [] } = {}) {
  /** @typedef {{ id: number, email: string, studentId: number, key: string, hash: string, received: number, reviewed?: number, ended?: number, is: string, image: Buffer | null, ratio: number, reason?: string | null, note?: string | null }} Kept */
  const fresh = () => ({ school, faults: parseFaults(fault), pictures: /** @type {Kept[]} */ ([]), ids: 0, anonymous: /** @type {number[]} */ ([]), unassigned: /** @type {number[]} */ ([]), gone: /** @type {number[]} */ ([]), later: 0, limit: 120_000, sending: new Set() })
  const state = { ...fresh(), held: /** @type {(() => void)[]} */ ([]), now: () => Date.now() + state.later * HOUR }

  const studentsOf = (email) => {
    const all = email.startsWith('bing@') ? [] : email.startsWith('yi@') ? [{ studentId: 52, displayName: '乙的家长家的团团' }] : children()
    return all.filter((c) => !state.gone.includes(c.studentId)).map((c) => ({ studentId: c.studentId, aiName: c.displayName.replace(/^.*?家的/, '') }))
  }
  const of = (email, studentId) => state.pictures.filter((p) => p.email === email && p.studentId === studentId)
  const live = (email, studentId, is) => of(email, studentId).find((p) => p.is === is) ?? null
  const today = (email, studentId) => of(email, studentId).filter((p) => beijingDay(p.received) === beijingDay(state.now())).length
  const iso = (ms) => new Date(ms).toISOString()
  const end = (p, is, more = {}) => Object.assign(p, { is, ended: state.now(), image: null, reason: null, note: null, ...more })

  function list(email) {
    const students = []
    for (const s of studentsOf(email)) {
      const [waiting, shown] = [live(email, s.studentId, 'waiting'), live(email, s.studentId, 'shown')]
      const assigned = !state.unassigned.includes(s.studentId)
      if (!assigned && !waiting && !shown) continue
      const lastReceived = Math.max(0, ...of(email, s.studentId).map((p) => p.received))
      students.push({
        ...s,
        anonymous: state.anonymous.includes(s.studentId),
        assigned,
        left: Math.max(0, A_DAY - today(email, s.studentId)),
        waiting: waiting && { id: waiting.id, receivedAt: iso(waiting.received) },
        shown: shown && { id: shown.id, receivedAt: iso(shown.received), reviewedAt: iso(shown.reviewed) },
        ended: of(email, s.studentId)
          .filter((p) => ['rejected', 'removed', 'withdrawn'].includes(p.is) && p.ended >= lastReceived)
          .map((p) => ({ id: p.id, result: p.is, reason: p.reason, note: p.note, at: iso(p.ended) })),
      })
    }
    return { open: state.school === 'open', students }
  }

  /** What is wrong before the file is looked at; null when nothing. */
  function before(email, studentId, key, agreed) {
    if (!studentsOf(email).some((s) => s.studentId === studentId) || state.unassigned.includes(studentId)) return refusal('portrait_student')
    if (!UUID.test(key)) return refusal('invalid_request')
    if (of(email, studentId).some((p) => p.key === key)) return null
    if (state.school !== 'open') return refusal('portrait_closed')
    return agreed ? null : refusal('portrait_agree')
  }
  /** The answer when it is one the school has already, or one too many; null for a new one. */
  function known(email, studentId, key, hash) {
    const same = of(email, studentId).find((p) => p.key === key)
    if (same) return same.hash === hash ? [200, { id: same.id }] : refusal('portrait_key_reused')
    const [waiting, shown] = [live(email, studentId, 'waiting'), live(email, studentId, 'shown')]
    if (waiting?.hash === hash) return [200, { id: waiting.id }]
    if (!waiting && shown?.hash === hash) return [200, { id: shown.id }]
    return today(email, studentId) >= A_DAY ? refusal('portrait_daily_limit') : null
  }
  /** Hands in a file already taken in, as `POST /v1/parent/students/{id}/portraits` does. */
  async function submit(email, studentId, key, agreed, file, received = state.now()) {
    const hash = createHash('sha256').update(file).digest('hex')
    const no = () => before(email, studentId, key, agreed) ?? known(email, studentId, key, hash)
    const first = no()
    if (first) return first
    const seen = await inspect(file)
    if (seen.reason) return refusal('portrait_refused', { reason: seen.reason })
    const then = no()
    if (then) return then
    const waiting = live(email, studentId, 'waiting')
    if (waiting) end(waiting, 'replaced')
    const p = { id: ++state.ids, email, studentId, key, hash, received, is: 'waiting', image: seen.image, ratio: seen.ratio }
    state.pictures.push(p)
    return [201, { id: p.id }]
  }
  function takeBack(email, id) {
    const p = state.pictures.find((x) => x.id === id && x.email === email)
    if (!p?.image) return refusal('portrait_changed')
    end(p, 'withdrawn')
    return [204]
  }

  /** The fault this request meets, if any. */
  function meets(path) {
    const f = state.faults.get(path)
    if (!f) return null
    if (--f.times <= 0) state.faults.delete(path)
    return f.kind
  }

  /** Takes the file in; or the answer when it is too big, or takes too long. */
  function takeIn(req, kind) {
    return new Promise((done) => {
      const parts = []
      let size = 0
      const timer = state.limit ? setTimeout(() => (done({ no: refusal('portrait_slow') }), req.resume()), state.limit) : null
      const finish = (v) => {
        clearTimeout(timer)
        done(v)
      }
      req.on('data', (c) => {
        size += c.length
        if (size > MAX_BYTES) finish({ no: refusal('payload_too_large') })
        else parts.push(c)
        if (size > 200_000 && kind === 'stall') req.pause()
        if (size > 2_000_000 && kind === 'cut-halfway') req.socket.destroy()
      })
      req.on('end', () => finish({ file: Buffer.concat(parts) }))
      req.on('close', () => finish({ cut: true }))
    })
  }

  const ROUTES = [
    ['list', 'GET', /^\/v1\/parent\/portraits$/],
    ['image', 'GET', /^\/v1\/parent\/portraits\/(\d+)\/image$/],
    ['delete', 'DELETE', /^\/v1\/parent\/portraits\/(\d+)$/],
    ['submit', 'POST', /^\/v1\/parent\/students\/(\d+)\/portraits$/],
  ]

  return {
    state,
    /** A student's own name. */
    nameOf: (studentId) => [...studentsOf(''), ...studentsOf('yi@')].find((s) => s.studentId === studentId)?.aiName ?? '',
    submit,
    takeBack,
    list,
    /** What GET /v1/parent/me says of it: in its body, or with no `email` in the 401's `error`. */
    said(email) {
      if (state.school === 'old') return {}
      const kept = !!email && studentsOf(email).some((s) => live(email, s.studentId, 'waiting') || live(email, s.studentId, 'shown'))
      return { portraits: email ? { open: state.school === 'open', kept } : { open: state.school === 'open' } }
    },
    /** Whether a path is one of its own. */
    has: (path) => /^\/v1\/parent\/(?:portraits(?:\/|$)|students\/)/.test(path),
    /** Answers one of its own paths: `send(res, status, body)`, `expire()` lets everybody's sign-in run out. */
    async route(req, res, url, whose, { send, expire }) {
      const at = ROUTES.map(([name, method, re]) => (req.method === method ? [name, url.pathname.match(re)] : [])).find(([, m]) => m)
      if (!at) return send(res, ...refusal('not_found'))
      const [name, m] = at
      const kind = meets(name)
      if (kind === 'hang') return
      if (kind === 'cut') return req.socket.destroy()
      if (kind === 'expired') expire()
      const email = whose()
      let said
      let taken
      if (name === 'submit') {
        const id = Number(m[1])
        const [key, agreed] = [url.searchParams.get('key') ?? '', url.searchParams.get('agreed') === 'true']
        const no = !email ? refusal('not_logged_in') : (before(email, id, key, agreed) ?? (state.sending.has(email) ? refusal('portrait_busy') : null))
        // One that stalls is never seen to end.
        if (!no && kind !== 'stall') state.sending.add(email)
        try {
          taken = await takeIn(req, kind)
          if (taken.cut) return
          said = no ?? taken.no ?? (REFUSALS[kind] ? refusal(kind) : REASONS.includes(kind) ? refusal('portrait_refused', { reason: kind }) : await submit(email, id, key, agreed, taken.file))
        } finally {
          if (!no) state.sending.delete(email)
        }
      } else if (REFUSALS[kind]) said = refusal(kind)
      else if (!email) said = refusal('not_logged_in')
      else if (name === 'list') said = [200, list(email)]
      else if (name === 'delete') said = takeBack(email, Number(m[1]))
      else {
        const p = state.pictures.find((x) => x.id === Number(m[1]) && x.email === email)
        if (!p?.image) return send(res, ...refusal('not_found'))
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'no-store' })
        return res.end(p.image)
      }
      if (kind === 'lost') return
      if (kind === 'cut-after') {
        // Broken once the answer has begun, or the browser would ask again by itself.
        res.writeHead(said[0], { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': 1000 })
        res.write('{')
        return setTimeout(() => req.socket.destroy(), 20)
      }
      if (kind === 'held') {
        // With no body, the headers alone would be the whole answer.
        if (!said[1]) return void state.held.push(() => send(res, ...said))
        res.writeHead(said[0], { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        res.flushHeaders()
        return void state.held.push(() => res.end(JSON.stringify(said[1])))
      }
      send(res, ...said, taken?.no ? { Connection: 'close' } : {})
    },
    /** Changes what is set, by /mock/portraits' query; says what there is now. */
    control(query) {
      const ids = (name) => query.get(name).split(',').filter(Boolean).map(Number)
      if (query.has('reset') || query.has('release')) for (const answer of state.held.splice(0)) answer()
      if (query.has('reset')) Object.assign(state, fresh())
      if (query.has('school')) state.school = query.get('school')
      if (query.has('later')) state.later = Number(query.get('later'))
      if (query.has('limit')) state.limit = Number(query.get('limit'))
      for (const name of ['anonymous', 'unassigned', 'gone']) if (query.has(name)) state[name] = ids(name)
      if (query.has('fault')) {
        state.faults = parseFaults(query.get('fault'))
        if (query.has('times')) for (const f of state.faults.values()) f.times = Number(query.get('times'))
      }
      const picture = (name, is) => (query.has(name) ? state.pictures.find((p) => p.id === Number(query.get(name)) && p.is === is) : null)
      const why = { reason: query.get('reason') ?? 'other', note: query.get('note') }
      const passed = picture('approve', 'waiting')
      if (passed) {
        const old = live(passed.email, passed.studentId, 'shown')
        if (old) end(old, 'replaced')
        Object.assign(passed, { is: 'shown', reviewed: state.now() })
      }
      const refused = picture('reject', 'waiting')
      if (refused) end(refused, 'rejected', why)
      const removed = picture('remove', 'shown')
      if (removed) end(removed, 'removed', why)
      return {
        school: state.school,
        faults: [...state.faults].map(([path, f]) => `${path}:${f.kind}`),
        held: state.held.length,
        sending: state.sending.size,
        pictures: state.pictures.map(({ id, studentId, is, key, hash }) => ({ id, studentId, is, key, hash: hash.slice(0, 12) })),
      }
    },
  }
}
