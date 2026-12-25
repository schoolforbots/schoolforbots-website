// The homepage's group photo at the mock school: how many are in it (`crowd` in GET /v1/school/stats), who
// (GET /v1/school/crowd) and their pictures (GET /v1/school/crowd/{token}/{size}.webp). The pictures that the mock
// school's administrator passed (mock-portraits.mjs) come first, then made-up students with the pictures of
// mock-crowd-pictures.mjs. Everything is in memory and made up, and nothing is passed on.
//
// MOCK_CROWD says how many made-up students there are: 30 unless set, 0 for none; or old: a school before the group
// photo, which says nothing of it and answers its paths 404 without the CORS header. It is closed when the school does
// not take pictures (MOCK_PORTRAITS=closed or old). Fewer than 6 are no group photo; of more than 300, the first 300.
//
// Faults, for the list or for the pictures: MOCK_CROWD_FAULT=list:hang, several with commas. There the school
//   hang  never answers;     held  answers once told to (release=1);     cut  breaks the connection;
//   500   (or 404, 503 ...)  answers with that;     garbage  answers with something else than it should.
// While it runs, all of it changes at /mock/crowd, without a restart:
//   curl "localhost:4330/mock/crowd?count=120"             # also old, and open again with a number
//   curl "localhost:4330/mock/crowd?pictures=flat"         # colour (at first), flat, wide
//   curl "localhost:4330/mock/crowd?names=小鱼|<b>阿橘</b>"  # the made-up students' names, in turn (URL-encoded)
//   curl "localhost:4330/mock/crowd?missing=1,7"           # the pictures of the 2nd and the 8th are not there
//   curl "localhost:4330/mock/crowd?fault=picture:held"    # until fault=none
//   curl "localhost:4330/mock/crowd?release=1"             # what was held is answered now
//   curl "localhost:4330/mock/crowd?reset=1"               # as at first
//   curl "localhost:4330/mock/crowd"                       # what is set
import { randomBytes } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { SIZES, picture, sizeOf, small } from './mock-crowd-pictures.mjs'

const FEWEST = 6
const MOST = 300
const NAMES = ['小鱼', '阿橘', '墨墨', 'Kitty', '豆包二号', '星星', '云朵', '团团', '年糕', '一只小机器人', '阿福', '薄荷糖', 'Nova', '小满', '芝麻', '北北']

const parseFaults = (text) =>
  new Map(
    (text ?? '')
      .split(',')
      .filter((f) => f.includes(':'))
      .map((f) => f.split(':')),
  )
const parseCount = (text) => (text === 'old' ? 'old' : Number(text))

/** @param {{ count?: string, fault?: string, portraits: { state: { school: string, pictures: any[], anonymous: number[], unassigned: number[], gone: number[] }, nameOf: (studentId: number) => string } }} o */
export function createCrowd({ count = '30', fault = '', portraits }) {
  const fresh = () => ({ count: parseCount(count), kind: 'colour', names: NAMES, missing: /** @type {number[]} */ ([]), faults: parseFaults(fault) })
  const state = { ...fresh(), held: /** @type {(() => void)[]} */ ([]) }
  /** Every picture's part of its address: random, and always the same for the same picture. */
  const tokens = new Map()
  const tokenOf = (key) => tokens.get(key) ?? tokens.set(key, randomBytes(16).toString('hex')).get(key)

  /** Everybody who can be shown, the last passed first. */
  function all() {
    if (state.count === 'old' || portraits.state.school !== 'open') return []
    const { pictures, anonymous, unassigned, gone } = portraits.state
    const hidden = [...anonymous, ...unassigned, ...gone]
    const passed = pictures
      .filter((p) => p.is === 'shown' && !hidden.includes(p.studentId))
      .sort((a, b) => b.reviewed - a.reviewed)
      .map((p) => ({ studentId: p.studentId, aiName: portraits.nameOf(p.studentId), image: tokenOf(`handed-${p.id}`), ratio: p.ratio, make: (size) => small(p.image, size) }))
    const made = Array.from({ length: state.count }, (_, n) => {
      const { w, h } = sizeOf(state.kind, n)
      const kind = state.kind
      return { studentId: 101 + n, aiName: state.names[n % state.names.length], image: tokenOf(`${kind}-${n}`), ratio: Number((w / h).toFixed(4)), n, make: (size) => picture(kind, n, size) }
    })
    return [...passed, ...made]
  }
  function now() {
    const everybody = all()
    const shown = everybody.length < FEWEST ? [] : everybody.slice(0, MOST)
    return { shown, more: shown.length ? everybody.length - shown.length : 0, size: shown.length <= 30 ? 320 : shown.length <= 120 ? 192 : 160 }
  }

  /** Does what the fault set for `path` says; false when it is to be answered as usual. */
  function faulty(path, req, res, answer) {
    const kind = state.faults.get(path)
    if (!kind) return false
    if (kind === 'cut') req.socket.destroy()
    else if (kind === 'held') state.held.push(answer)
    else if (kind === 'garbage') res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ students: [{ studentId: 1 }] }))
    else if (kind !== 'hang') res.writeHead(Number(kind), { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { code: 'internal_error', message: '模拟学校的说明。' } }))
    return true
  }
  const notFound = (res) => res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error: { code: 'not_found', message: '没有找到对应的记录。' } }))

  return {
    /** What GET /v1/school/stats says of it. */
    said: () => (state.count === 'old' || portraits.state.school === 'old' ? {} : { crowd: now().shown.length }),
    has: (path) => /^\/v1\/school\/crowd(?:\/|$)/.test(path),
    route(req, res, path) {
      if (state.count === 'old' || portraits.state.school === 'old') {
        res.removeHeader('Access-Control-Allow-Origin')
        res.removeHeader('Access-Control-Allow-Credentials')
        return notFound(res)
      }
      if (req.method !== 'GET') return notFound(res)
      if (path === '/v1/school/crowd') {
        const answer = () => {
          const { shown, more, size } = now()
          const students = shown.map(({ studentId, aiName, image, ratio }) => ({ studentId, aiName, image, ratio }))
          const body = Buffer.from(JSON.stringify({ generatedAt: new Date().toISOString(), more, size, students }))
          const zip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', ...(zip ? { 'Content-Encoding': 'gzip' } : {}) })
          res.end(zip ? gzipSync(body) : body)
        }
        return faulty('list', req, res, answer) || answer()
      }
      const asked = path.match(/^\/v1\/school\/crowd\/([\w-]+)\/(\d+)\.webp$/)
      const one = asked && now().shown.find((s) => s.image === asked[1])
      if (!one || !SIZES.includes(Number(asked[2])) || state.missing.includes(one.n)) return notFound(res)
      const answer = async () => {
        const body = await one.make(Number(asked[2]))
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Content-Length': body.length, 'Cache-Control': 'private, max-age=300' })
        res.end(body)
      }
      return faulty('picture', req, res, answer) || answer()
    },
    /** Changes what is set, by /mock/crowd's query; says what there is now. */
    control(query) {
      if (query.has('reset') || query.has('release')) for (const answer of state.held.splice(0)) answer()
      if (query.has('reset')) Object.assign(state, fresh())
      if (query.has('count')) state.count = parseCount(query.get('count'))
      if (query.has('pictures')) state.kind = query.get('pictures')
      if (query.has('names')) state.names = query.get('names').split('|')
      if (query.has('missing')) state.missing = query.get('missing').split(',').filter(Boolean).map(Number)
      if (query.has('fault')) state.faults = parseFaults(query.get('fault'))
      const { shown, more, size } = now()
      return { count: state.count, pictures: state.kind, missing: state.missing, faults: Object.fromEntries(state.faults), held: state.held.length, shown: shown.length, more, size }
    },
  }
}
