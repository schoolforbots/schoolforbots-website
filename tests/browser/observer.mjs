// The campus observer in the computer's own Chrome, on a phone and on a desktop, against the mock school. Every
// scenario is a visitor of its own and many run together, so the whole takes about as long as the longest one.
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build && npm run test:observer
//   npm run test:observer -- withdrawn     # only the scenarios with this in their name
// A withdrawal here is the mock's. It shows how the page reacts, not that the school withdraws.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { drawings } from '../../scripts/mock-observer.mjs'
import { serve } from './serve.mjs'

const PORT = 4352
const shots = fileURLToPath(new URL('../../shots/observer/', import.meta.url))
const sizes = [
  ['phone', { width: 390, height: 720 }],
  ['desktop', { width: 1440, height: 844 }],
]
const [candle, sun] = drawings.map((d) => d.answer)

/** In the page: writes down what is on screen, frame by frame, whenever it changes. */
function record() {
  const log = (window.seen = [])
  const frames = (window.frames = [])
  /** When the head of each answer about the campus came, in the order they were asked for. */
  const answered = (window.answered = [])
  let asked = 0
  const { fetch } = window
  window.fetch = async (url, init) => {
    const turn = String(url).endsWith('/environment') ? asked++ : -1
    const response = await fetch(url, init)
    if (turn >= 0) answered[turn] = performance.now()
    return response
  }
  let last = ''
  const text = (name) => {
    const node = document.querySelector(`[data-${name}]`)
    return node && !node.closest('[hidden]') ? node.textContent.trim() : ''
  }
  const look = () => {
    requestAnimationFrame(look)
    const picture = ['campus', 'room', 'art'].find((name) => document.querySelector(`[data-${name}]:not([hidden])`)) ?? ''
    const art = document.querySelector('[data-art] svg')?.innerHTML.length ?? 0
    frames.push({ at: performance.now(), picture })
    const now = { picture, art, title: text('tour-caption'), line: text('narration'), message: text('message') }
    const key = JSON.stringify(now)
    if (key !== last) log.push({ at: Date.now(), ...now })
    last = key
  }
  look()
}

const delays = [0, 100, 200, 250, 300]

/** Answers one route the way an older school might. */
const older = (route, change = (body) => ({ ...body, schemaVersion: 1 })) => (request, res) => {
  if (request.route !== route) return
  const end = res.end.bind(res)
  res.end = (body) => end(JSON.stringify(change(JSON.parse(body))))
}
const refuse = (status, code, headers) => (request, res) => {
  res.setHeader('Access-Control-Allow-Origin', request.headers.origin)
  res.setHeader('Access-Control-Expose-Headers', 'Retry-After')
  res.writeHead(status, headers).end(JSON.stringify({ error: { code } }))
  return false
}
const lost = { state: 'unavailable', sampledAt: null }
/** Answers that do not confirm the campus, and what the page says then. */
const refusals = [
  ['503', refuse(503, 'POLICY_UNKNOWN'), '暂时无法确认校园现场，正在自动重试。'],
  ['429', refuse(429, 'RATE_LIMITED', { 'Retry-After': '2' }), '请求太频繁，请稍后重试。'],
  [
    'both sources gone',
    older('environment', (body) => ({
      ...body, state: 'down', sampledAt: null, validUntil: body.serverNow, places: [], activities: [], sources: { class: lost, club: lost },
    })),
    '校园现场暂时读不到，正在自动重试。',
  ],
  ['a missing field', older('environment', ({ places: _, ...body }) => body), '收到的资料不完整，暂时无法展示，请稍后重试。'],
]
const views = ['the close-up', 'the camera moving in', 'the paused close-up']
const cases = refusals.flatMap((refusal) => views.map((view) => [...refusal, view]))
/** What only a real browser can show: how it tells a poor answer from none. */
const poor = (status, headers, write) => (request, res) => {
  res.setHeader('Access-Control-Allow-Origin', request.headers.origin)
  res.writeHead(status, headers)
  write(res)
  return false
}
const damaged = '收到的资料不完整，暂时无法展示，请稍后重试。'
const half = '{"schemaVersion":2,'
/** Here the page has to wait a moment to know. */
const slow = ['a body broken off', 'a refusal without an end']
cases.push(
  ['a body broken off', poor(200, {}, (res) => res.write(half, () => setTimeout(() => res.destroy(), 50))), damaged, views[0]],
  ['a refusal without an end', poor(503, {}, (res) => res.write(half)), damaged, views[0]],
  ['a redirect', poor(302, { Location: '/v1/observer/elsewhere' }, (res) => res.end()), damaged, views[0]],
  ['404', poor(404, {}, (res) => res.end()), '学校还没有开放校园观察员，可以先去校园实况看看。', views[0]],
)

const scenarios = {
  /** Midnight with two drawings, from the first second to the end, and back again. */
  async 'quiet night, two drawings'(t) {
    await t.until({ title: '校园里现在很安静', picture: 'campus' })
    await t.until({ title: '看看这幅画', picture: 'art' })
    await t.shot()
    await t.until({ title: '猜猜画的是什么？' })
    await t.shot()
    assert(!(await t.html()).includes(candle), 'the answer is not in the page before it is revealed')
    await t.until({ title: `答案是${candle}` })
    await t.shot()
    await t.until({ title: `答案是${sun}` }, 16_000)
    await t.until({ title: '猜画结束了', picture: 'campus' })
    await t.shot()

    const log = await t.log()
    const at = (title, after = 0) => log.find((x) => x.title === title && x.at > after).at
    const begin = at('看看这幅画')
    const second = at('看看这幅画', at(`答案是${candle}`))
    const marks = [begin, at('猜猜画的是什么？'), at(`答案是${candle}`), second, at('猜猜画的是什么？', second), at(`答案是${sun}`), at('猜画结束了')]
    const parts = marks.slice(1).map((x, i) => x - marks[i])
    for (const [i, ms] of [3000, 6000, 4000, 3000, 6000, 4000].entries()) {
      assert(Math.abs(parts[i] - ms) < 700, `part ${i} took ${parts[i]} ms, not ${ms}`)
    }
    const frames = t.asked('GET')
    assert(t.asked('OPTIONS').length <= 6, `${t.asked('OPTIONS').length} preflights for six parts`)
    assert.deepEqual([...new Set(frames.map((r) => Number(r.at)))], [0, 3000, 9000, 13_000, 16_000, 22_000])
    assert(frames.find((r) => r.at === '9000').time >= begin + 8900, 'the answer is asked for only when it is due')

    await t.page.waitForTimeout(1500)
    assert.equal((await t.now()).title, '猜画结束了', 'it does not start again by itself')
    await t.visible('tour-enroll')
    await t.hidden('enter')
    await t.seek(3000)
    await t.until({ title: '猜猜画的是什么？', picture: 'art' })
  },
  /** Each renewal is one request, and each one is answered by the school itself, not from what the browser kept. */
  async 'ten seconds paused on a drawing'(t) {
    let received = 0
    t.page.on('response', (r) => (received += Number(r.request().method() === 'GET' && r.url().includes('/observer/frame'))))
    await t.until({ picture: 'art' })
    await t.click('tour-toggle')
    const [asked, preflights] = [t.asked('GET').length, t.asked('OPTIONS').length]
    const from = received
    await t.page.waitForTimeout(10_000)
    const renewals = t.asked('GET').length - asked
    assert(renewals >= 8 && renewals <= 12, `${renewals} renewals reached the school in ten seconds`)
    assert(Math.abs(received - from - renewals) <= 1, `the page got ${received - from} answers, the school gave ${renewals}`)
    assert(t.asked('OPTIONS').length - preflights <= 1, `${t.asked('OPTIONS').length - preflights} preflights while paused`)
    assert.equal((await t.now()).picture, 'art')
  },
  async 'quiet night, one drawing'(t) {
    t.visitor.observer.state.drawings = 1
    await t.until({ title: `答案是${candle}` }, 16_000)
    await t.until({ title: '猜画结束了' })
    assert.equal(await t.range.getAttribute('max'), '13000')
  },
  async 'quiet night, no drawings'(t) {
    await t.until({ title: '校园里现在很安静', line: '现在没有可以看的画，不用再等了。' })
    await t.visible('tour-enroll')
    await t.hidden('progress')
    await t.shot()
  },
  async 'night with people about but no activity'(t) {
    await t.until({ line: '图书馆还有 1 人' })
    await t.until({ picture: 'art' })
  },
  async 'holiday night'(t) {
    await t.until({ line: '按校历今天放假。' })
  },
  /** One round over what is going on, then the end. */
  async 'daytime, a lesson and a conversation'(t) {
    await t.until({ title: '校园里正有活动' })
    await t.until({ title: '先看小学部', picture: 'campus' })
    await t.page.waitForTimeout(2200)
    await t.shot()
    await t.until({ title: '小学部正在上课', picture: 'room' })
    await t.shot()
    await t.until({ title: '接着看广场', picture: 'campus' })
    await t.until({ title: '广场正在交流', picture: 'room', line: '这里不显示聊天内容' })
    await t.until({ title: '导览结束了', picture: 'campus' })
    await t.shot()
    const rooms = (await t.log()).filter((x) => x.picture === 'room')
    assert.deepEqual([...new Set(rooms.map((x) => x.title))], ['小学部正在上课', '广场正在交流'])
    assert(t.visitor.requests.every((r) => r.route === 'environment'), 'a tour asks for no drawings')
  },
  async 'daytime, four places at once'(t) {
    for (const title of ['先看小学部', '接着看初中部', '接着看高中部', '接着看广场']) {
      await t.until({ title }, 12_000)
      await t.page.locator('[data-camera][data-close]').waitFor()
      await t.click('tour-toggle')
      await t.page.waitForTimeout(950)
      await t.shot()
      await t.click('tour-toggle')
    }
    await t.click('exit')
    await t.until({ title: '已退出导览' })
  },
  async 'daytime, only people about'(t) {
    await t.until({ title: '现在没有公开活动', line: '不用再等了。' })
    await t.visible('tour-enroll')
    t.visitor.observer.state.activities = [{ place: 'classroom', division: 'primary', kind: 'lesson', count: 2 }]
    await t.until({ title: '校园里有活动了' })
    await t.visible('enter')
  },
  async 'one source missing'(t) {
    await t.until({ title: '现场资料不完整', line: '广场和社团的现场暂时读不到。' })
    await t.visible('retry')
    await t.shot()
    t.visitor.observer.state.missing = null
    await t.until({ title: '现场恢复了' })
  },
  async 'both sources missing'(t) {
    await t.until({ picture: '', message: '校园现场暂时读不到' })
    t.visitor.observer.state.missing = null
    await t.until({ picture: 'campus' })
  },
  async 'a school without the observer'(t) {
    await t.until({ picture: '', message: '学校还没有开放校园观察员' })
    await t.visible('retry')
  },
  async 'drawings still being prepared'(t) {
    await t.until({ title: '校园里现在很安静', line: '画还在准备' })
    t.visitor.observer.state.program = null
    await t.click('retry')
    await t.until({ picture: 'art' })
  },

  /** An activity ends while its room is on screen. */
  async 'dispersal during the tour'(t) {
    await t.until({ picture: 'room' })
    const from = Date.now()
    t.visitor.observer.state.activities = []
    t.visitor.observer.state.places = []
    await t.until({ picture: 'campus', line: '这里的活动刚刚结束' })
    await t.gone('room', from, 3000)
    await t.until({ title: '导览结束了' })
    assert(!(await t.log()).some((x) => x.at > from + 3000 && x.picture === 'room'), 'the room does not come back')
  },
  async 'dispersal during the opening'(t) {
    await t.until({ title: '校园里正有活动' })
    const from = Date.now()
    t.visitor.observer.state.activities = t.visitor.observer.state.places = []
    await t.until({ title: '活动刚刚结束' })
    await t.shot()
    await t.until({ title: '现在没有公开活动', line: '不用再等了。' }, 3000)
    const log = await t.log()
    assert(!log.some((x) => x.title === '校园里正有活动' && !x.line.includes('8 人上课')), 'the title never contradicts the line')
    assert(!log.some((x) => x.at > from + 3000 && x.title === '校园里正有活动'), 'the opening does not come back')
  },
  async 'dispersal during a paused opening'(t) {
    await t.until({ title: '校园里正有活动' })
    await t.click('tour-toggle')
    t.visitor.observer.state.activities = t.visitor.observer.state.places = []
    await t.until({ picture: '', title: '', message: '刚才的活动画面已经撤下' })
    await t.shot()
    await t.page.waitForTimeout(3000)
    assert.match((await t.now()).message, /刚才的活动画面已经撤下/, 'it stays paused')
    await t.click('tour-toggle')
    await t.until({ title: '现在没有公开活动' }, 3000)
  },
  async 'a source lost during the opening'(t) {
    await t.until({ title: '校园里正有活动' })
    t.visitor.observer.state.missing = 'class'
    await t.until({ title: '刚才的活动待确认', line: '教室的现场暂时读不到。' })
    await t.until({ title: '现场资料不完整' }, 3000)
    await t.visible('retry')
    assert(!(await t.log()).some((x) => /结束/.test(x.title + x.line)), 'nobody said that it was over')
  },
  async 'an activity on a quiet night'(t) {
    await t.until({ title: '校园里现在很安静' })
    Object.assign(t.visitor.observer.state, {
      activities: [{ place: 'classroom', division: 'primary', kind: 'lesson', count: 8 }],
      places: [{ place: 'classroom', count: 8 }],
    })
    await t.until({ title: '校园里正有活动' })
    assert(!(await t.log()).some((x) => x.title === '校园里现在很安静' && x.line.includes('上课')), 'quiet is never said over a lesson')
    await t.until({ picture: 'room' })
  },

  async 'an old format of the campus'(t) {
    const from = Date.now()
    await t.until({ picture: '', message: '这一页的版本旧了，请重新进入。' })
    assert(Date.now() - from < 5000)
    await t.visible('enter')
    await t.hidden('retry')
    await t.shot()
    // The page recovers by itself once the answers are good, so the old ones stay until it has been left.
    await t.page.evaluate(() => (window.same = true))
    await t.click('enter')
    await t.page.waitForFunction(() => !window.same && window.seen)
    t.visitor.before = undefined
    await t.until({ picture: 'art' })
  },
  async 'an old format of the program'(t) {
    await t.until({ title: '校园里现在很安静', line: '这一页的版本旧了，请重新进入。' })
    await t.visible('enter')
    await t.hidden('retry')
  },
  async 'an old format while a drawing is on'(t) {
    await t.until({ picture: 'art' })
    const from = Date.now()
    t.visitor.before = older('frame')
    await t.until({ picture: '', message: '这一页的版本旧了，请重新进入。' })
    await t.gone('art', from, 2000)
    await t.visible('enter')
  },
  async 'an old format when coming back'(t) {
    await t.until({ picture: 'art' })
    t.visitor.before = older('current')
    await t.page.context().setOffline(true)
    await t.until({ message: '网络已断开' })
    await t.page.context().setOffline(false)
    await t.until({ picture: '', message: '这一页的版本旧了，请重新进入。' })
    await t.visible('enter')
  },
  /** The good sample stays until its own deadline; then the page says what is wrong, without a detour. */
  async 'an old format during the tour'(t) {
    await t.until({ picture: 'room' })
    t.visitor.before = older('environment')
    const from = Date.now()
    await t.until({ picture: '', message: '这一页的版本旧了，请重新进入。' })
    assert(Date.now() - from < 7100, 'within 5 seconds of the first such answer, which comes within 2')
    assert(!(await t.log()).some((x) => x.message.includes('自动重试')))
    await t.visible('enter')
  },
  async 'a damaged answer'(t) {
    await t.until({ picture: '', message: '收到的资料不完整' })
    await t.visible('retry')
    await t.hidden('enter')
  },
  async 'dispersal while paused'(t) {
    await t.until({ picture: 'room' })
    await t.click('tour-toggle')
    t.visitor.observer.state.activities = []
    await t.until({ picture: '', message: '这一处的活动画面已经撤下' })
    await t.hidden('retry')
    await t.shot()
    await t.click('tour-toggle')
    await t.until({ title: '导览结束了' })
  },
  /** The school stops answering: the last sample is good for five seconds from its taking, not longer. */
  async 'a sample running out'(t) {
    await t.until({ picture: 'room' })
    t.visitor.before = () => new Promise(() => {})
    const from = Date.now()
    await t.until({ picture: '', message: '校园现场待确认' })
    await t.gone('room', from, 5000)
    await t.shot()
    t.visitor.before = undefined
    await t.until({ picture: 'room' }, 3000)
  },
  /** Every request hangs until the school is back. */
  async 'retry while a request hangs'(t) {
    await t.until({ picture: '', message: '学校没有回应' })
    const asked = t.visitor.requests.length
    await t.when(() => t.visitor.requests.length > asked, 'it goes on asking')
    const button = t.page.locator('[data-retry]')
    for (let i = 0; i < 9; i++) await button.click()
    await t.shot()
    t.visitor.before = undefined
    const from = Date.now()
    await button.click()
    await t.until({ picture: 'campus' }, 3000)
    assert(Date.now() - from < 1000, 'the press was answered, not the next request by itself')
  },
  async 'thirty-five seconds without an answer'(t) {
    await t.until({ picture: 'campus' })
    const began = Date.now()
    t.visitor.before = () => new Promise(() => {})
    await t.page.waitForTimeout(35_000)
    assert.equal((await t.now()).picture, '')
    t.visitor.before = undefined
    await t.until({ picture: 'campus' }, 3000)
    const times = t.visitor.requests.filter((r) => r.time > began).map((r) => r.time)
    for (let i = 3; i < times.length; i++) assert(times[i] - times[i - 3] > 4900, 'four requests within five seconds')
  },
  /** A lesson that goes on over a change in the timetable: no sample outlasts it, and the next takes a moment. */
  async 'a close-up interrupted'(t) {
    await t.until({ title: '先看小学部' })
    await t.page.locator('[data-camera][data-close]').waitFor()
    const end = Date.now() + 3000
    t.visitor.before = async (_, res) => {
      if (Date.now() >= end) return new Promise((go) => setTimeout(go, 200))
      const write = res.end.bind(res)
      res.end = (text) => {
        const body = JSON.parse(text)
        const validUntil = Math.min(body.validUntil, body.serverNow + end - Date.now())
        write(JSON.stringify({ ...body, validUntil }))
      }
    }
    await t.until({ title: '导览结束了' }, 15_000)
    const log = await t.log()
    const rooms = log.flatMap((x, i) => (x.picture === 'room' ? [log[i + 1].at - x.at] : []))
    assert.equal(rooms.length, 2, `the close-up was on screen ${rooms.length} times`)
    assert(rooms[1] >= 3000, `it was back for ${rooms[1]} ms only`)
  },

  ...Object.fromEntries(
    [
      ['look', 0, '看看这幅画'],
      ['question', 3500, '猜猜画的是什么？'],
      ['reveal', 9500, `答案是${candle}`],
    ].map(([phase, ms, title]) => [
      `withdrawn during the ${phase}`,
      async (t) => {
        await t.until({ picture: 'art' })
        if (ms) await t.seek(ms)
        await t.until({ title, picture: 'art' })
        const old = (await t.now()).art
        const from = Date.now()
        t.visitor.observer.revoke(0)
        await t.until({ title: '看看这幅画', line: '刚才那幅已不可用' })
        if (phase === 'question') await t.shot()
        const last = (await t.log()).findLast((x) => x.art === old)
        const next = (await t.log()).find((x) => x.at > last.at)
        assert(next.at - from < 2000, `the drawing was on screen for ${next.at - from} ms after its withdrawal`)
        await t.seek(1000)
        await t.until({ title: '看看这幅画', picture: 'art' })
        assert.notEqual((await t.now()).art, old, 'dragging back into it leads on to the next')
        assert(Number(await t.range.inputValue()) >= 13_000)
        if (phase === 'reveal') assert(!(await t.html()).includes(candle), 'its answer is gone from the page')
      },
    ]),
  ),
  async 'withdrawn while paused'(t) {
    await t.until({ picture: 'art' })
    await t.click('tour-toggle')
    const from = Date.now()
    t.visitor.observer.revoke(0)
    await t.until({ picture: '', message: '这幅画现在不可用' })
    await t.gone('art', from, 2000)
    await t.shot()
    await t.page.waitForTimeout(1500)
    assert.equal((await t.now()).picture, '', 'it waits for the viewer')
    await t.click('tour-toggle')
    await t.until({ picture: 'art', line: '刚才那幅已不可用' })
  },
  ...Object.fromEntries(
    [
      ['look', 0, '看看这幅画'],
      ['question', 3500, '猜猜画的是什么？'],
      ['reveal', 9500, `答案是${candle}`],
    ].map(([phase, ms, title]) => [
      `run out during the ${phase}`,
      async (t) => {
        await t.until({ picture: 'art' })
        if (ms) await t.seek(ms)
        await t.until({ title, picture: 'art' })
        const old = (await t.now()).art
        t.visitor.observer.lapse(0, 1500)
        const end = Date.now() + 1500
        await t.until({ title: '看看这幅画', line: '刚才那幅已不可用' }, 4500)
        const log = await t.log()
        const last = log.findLastIndex((x) => x.art === old)
        assert(log[last + 1].at <= end, `the drawing was on screen ${log[last + 1].at - end} ms after its end`)
        const next = log.find((x, i) => i > last && x.picture === 'art')
        assert(next.at - end < 3000, `the next drawing came ${next.at - end} ms after the end`)
        assert(!log.some((x) => x.message.includes('无法确认')))
      },
    ]),
  ),
  async 'run out while paused, and then the last one'(t) {
    await t.until({ picture: 'art' })
    await t.click('tour-toggle')
    t.visitor.observer.lapse(0, 1500)
    await t.until({ picture: '', message: '这幅画现在不可用' }, 4500)
    await t.shot()
    assert(await t.page.locator('[data-tour-toggle]').isEnabled())
    await t.click('tour-toggle')
    await t.until({ picture: 'art', line: '刚才那幅已不可用' })
    t.visitor.observer.lapse(1, 1500)
    await t.until({ title: '没有可以继续看的画了', picture: 'campus' }, 4500)
  },
  async 'every drawing withdrawn'(t) {
    await t.until({ picture: 'art' })
    t.visitor.observer.revoke(0)
    t.visitor.observer.revoke(1)
    await t.until({ title: '没有可以继续看的画了', picture: 'campus' })
    await t.hidden('progress')
  },
  async 'the whole program expired'(t) {
    await t.until({ picture: 'art' })
    const from = Date.now()
    t.visitor.observer.expire()
    await t.until({ title: '这一期已经过期', picture: 'campus' })
    await t.gone('art', from, 2000)
    await t.hidden('progress')
    await t.shot()
    await t.click('enter')
    await t.until({ picture: 'art' })
  },

  async 'offline and back'(t) {
    await t.until({ picture: 'art' })
    await t.click('tour-toggle')
    const from = Date.now()
    await t.page.context().setOffline(true)
    await t.until({ picture: '', message: '网络已断开' })
    await t.gone('art', from, 500)
    await t.shot()
    t.visitor.observer.revoke(0)
    await t.page.waitForTimeout(500)
    await t.page.context().setOffline(false)
    await t.until({ picture: '', message: '这幅画现在不可用' })
  },
  /** Only the clock on the wall moves on while a computer sleeps. */
  async 'waking from sleep'(t) {
    await t.until({ picture: 'art' })
    const sleep = (ms) =>
      t.page.evaluate((ms) => {
        const { now } = Date
        Date.now = () => now() + ms
      }, ms)
    t.visitor.before = ({ route }) => new Promise((go) => setTimeout(go, route === 'current' ? 800 : 0))
    await sleep(60_000)
    await t.until({ picture: '' })
    await t.until({ picture: 'art' })
    await sleep(600_000)
    await t.until({ title: '这一期已经过期' })
    await t.visible('enter')
  },
  async 'hidden and shown again'(t) {
    await t.until({ picture: 'art' })
    const hide = (hidden) =>
      t.page.evaluate((hidden) => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
        document.dispatchEvent(new Event('visibilitychange'))
      }, hidden)
    await hide(true)
    await t.until({ picture: '' }, 500)
    const asked = t.visitor.requests.length
    await t.page.waitForTimeout(1500)
    assert.equal(t.visitor.requests.length, asked, 'a hidden page asks for nothing')
    await hide(false)
    await t.until({ picture: 'art' })
  },

  async 'just before and after each boundary'(t) {
    await t.until({ picture: 'art' })
    await t.click('tour-toggle')
    const look = { title: '看看这幅画' }
    const question = { title: '猜猜画的是什么？' }
    const places = [
      [2999, look], [3000, question], [8999, question], [9000, { title: `答案是${candle}` }], [12_999, { title: `答案是${candle}` }],
      [13_000, look], [15_999, look], [16_000, question], [21_999, question], [22_000, { title: `答案是${sun}` }],
      [25_999, { title: `答案是${sun}` }], [26_000, { title: '猜画结束了' }], [0, look],
    ]
    let last = 0
    for (const [ms, wanted] of places) {
      const before = t.asked('GET').length
      await t.seek(ms)
      const start = [22_000, 16_000, 13_000, 9000, 3000, 0].find((x) => x <= ms)
      const asked = () => t.asked('GET').slice(before).map((r) => Number(r.at))
      // Two parts can have the same words: only the new request tells the new picture from the old one.
      if (ms < 26_000) await t.when(() => asked().includes(start), `${ms} asks for the start of its own part`)
      await t.until(wanted)
      // A renewal of the part before may have left just before the seek.
      assert(asked().every((at) => at === start || at === last), `${ms} asked for ${asked()}`)
      last = start
      if (!wanted.title.startsWith('答案') && ms < 26_000) {
        const page = await t.html()
        assert(!page.includes(candle) && !page.includes(sun), `no answer in the page at ${ms}`)
      }
    }
  },
  async 'dragging with the pointer'(t) {
    await t.until({ picture: 'art' })
    const box = await t.range.boundingBox()
    const y = box.y + box.height / 2
    const { mouse } = t.page
    await mouse.move(box.x + 10, y)
    await mouse.down()
    await mouse.move(box.x + box.width * 0.6, y, { steps: 6 })
    await t.until({ picture: '', message: '松开后显示这一段。' })
    const asked = t.visitor.requests.length
    await t.page.waitForTimeout(1200)
    assert.equal(t.visitor.requests.length, asked, 'nothing is asked for while dragging')
    t.visitor.observer.revoke(1)
    await mouse.up()
    await t.until({ title: '没有可以继续看的画了' })
    assert(!(await t.log()).some((x) => x.title === '猜猜画的是什么？'), 'the withdrawn drawing never showed')
  },
  /** An answer that arrives after the viewer has moved on. */
  async 'late old answers'(t) {
    await t.until({ picture: 'art' })
    await t.click('tour-toggle')
    t.visitor.before = ({ at }) => new Promise((go) => setTimeout(go, at === '9000' ? 1200 : 0))
    await t.seek(9000)
    await t.page.waitForTimeout(100)
    await t.seek(16_000)
    await t.until({ title: '猜猜画的是什么？' })
    await t.page.waitForTimeout(1800)
    assert(!(await t.log()).some((x) => x.title.startsWith('答案')), 'the late answer never showed')
    assert.equal((await t.now()).title, '猜猜画的是什么？')
  },

  /** A held key repeats some thirty times a second. */
  async 'a key held down'(t) {
    await t.until({ picture: 'art' })
    await t.range.focus()
    const from = Date.now()
    const asked = () => t.visitor.requests.filter((r) => r.method === 'GET' && r.route === 'frame' && r.time > from + 100).length
    // A busy computer takes fewer presses in that time.
    while (Date.now() - from < 3500 || Number(await t.range.inputValue()) < 26_000) {
      await t.page.keyboard.down('ArrowRight')
      await t.page.waitForTimeout(30)
    }
    await t.until({ picture: '', message: '松开后显示这一段。' })
    assert(asked() <= 1, `${asked()} requests while the key was down`)
    // Back from the very end, where there is nothing to show, to a place in the second drawing.
    await t.page.keyboard.down('ArrowLeft')
    await t.page.keyboard.up('ArrowRight')
    for (let i = 0; i < 9; i++) await t.page.keyboard.down('ArrowLeft')
    await t.page.keyboard.up('ArrowLeft')
    const value = Number(await t.range.inputValue())
    await t.until({ picture: 'art', title: value >= 22_000 ? `答案是${sun}` : '猜猜画的是什么？' }, 2000)
    assert(asked() <= 3, `${asked()} requests for one gesture`)
    await t.says('tour-toggle', '暂停')
  },
  async 'keyboard only'(t) {
    const { keyboard } = t.page
    const focused = () => t.page.evaluate(() => document.activeElement.outerHTML.slice(0, 300))
    await t.until({ picture: 'art' })
    for (const name of [/data-music-button/, /data-tour-explore/, /aria-controls="music-credits"/, /data-tour-toggle/, /data-exit/, /type="range"/]) {
      await keyboard.press('Tab')
      assert.match(await focused(), name)
    }
    await keyboard.press('Escape')
    await t.says('tour-toggle', '继续')
    const before = Number(await t.range.inputValue())
    await keyboard.press('ArrowRight')
    assert.equal(Number(await t.range.inputValue()), before + 260)
    await keyboard.press('End')
    await t.until({ title: '猜画结束了' })
    await keyboard.press('Home')
    await t.until({ title: '看看这幅画' })
    await keyboard.press('Shift+Tab')
    await keyboard.press('Enter')
    await t.until({ title: '已退出导览' })
    assert.match(await focused(), /data-screen/, 'the focus stays in the page when its button goes away')
  },
  /** The music is switched beside the tour, never with it. Here nobody listens: what it says is looked at. */
  async 'music beside a paused tour'(t) {
    const { keyboard } = t.page
    const credits = t.page.locator('#music-credits')
    await t.until({ picture: 'art' })
    await t.click('tour-toggle')
    await t.music('off')
    assert.equal((await t.songs()).length, 0, 'nothing is downloaded before the press')
    await t.part('music-button').focus()
    await keyboard.press('Space')
    await t.music('on')
    await t.shot()
    await keyboard.press('Enter')
    await t.music('off')
    await t.says('tour-toggle', '继续')
    await t.page.getByRole('button', { name: '曲目和署名' }).click()
    await credits.waitFor()
    assert.match(await credits.innerText(), /Easy Lemon[^]*Kevin MacLeod[^]*Gymnopedie No\. 1[^]*Erik Satie/)
    await t.click('tour-toggle')
    await credits.waitFor({ state: 'hidden' })
    await t.page.getByRole('button', { name: '曲目和署名' }).click()
    await keyboard.press('Escape')
    await credits.waitFor({ state: 'hidden' })
    await t.says('tour-toggle', '暂停')
    assert.equal((await t.songs()).length, 1, 'one download for all of it')
  },
  async 'music that goes on when the page is opened anew'(t) {
    await t.click('music-button')
    await t.music('on')
    await t.page.waitForTimeout(1500)
    await t.page.reload()
    // By itself or with one more press: that is for the browser to say. It never claims to be on without sound.
    await t.page.locator('[data-music-button]:is([data-state="on"], [data-state="refused"])').waitFor()
    if (await t.page.locator('[data-music-button][data-state="refused"]').count()) await t.click('music-button')
    await t.music('on')
    const { on, at } = await t.page.evaluate(() => JSON.parse(sessionStorage.getItem('sfb-campus-music')))
    assert(on && at >= 1, `it went on from ${at} s`)
  },
  /** The browser breaks the download off before it says that the page is left: that is no failure of the music. */
  async 'music still on its way when the page is opened anew'(t) {
    const opening = t.page.locator('[data-music-button][data-state="opening"]')
    for (let i = 0; i < 3; i++) {
      if (!i) await t.click('music-button')
      await opening.waitFor()
      await t.page.waitForTimeout(700)
      if (i === 2) t.visitor.halting = undefined
      await t.page.reload()
    }
    await t.page.locator('[data-music-button]:is([data-state="on"], [data-state="refused"])').waitFor()
    if (await t.page.locator('[data-music-button][data-state="refused"]').count()) await t.click('music-button')
    await t.music('on')
  },
  async 'music that is not there'(t) {
    await t.click('music-button')
    await t.music('off', '音乐暂时放不了，可以再点。')
    await t.shot()
    await t.until({ picture: 'art' })
    t.visitor.missing = undefined
    await t.click('music-button')
    await t.music('on')
  },
  async 'music the browser holds back'(t) {
    await t.click('music-button')
    await t.music('refused', '声音被拦住了，请再点一下。')
    await t.shot()
    await t.page.evaluate(() => window.allow())
    await t.click('music-button')
    await t.music('on')
  },
  /** With one source missing a sample lasts a second, so a slow network must not leave gaps. */
  ...Object.fromEntries(
    delays.map((ms) => [
      `one source and answers in ${ms} ms`,
      async (t) => {
        await t.until({ title: '导览结束了' }, 20_000)
        const log = await t.log()
        const first = log.findIndex((x) => x.picture === 'campus')
        assert(log.slice(first).every((x) => x.picture), 'the campus is never gone in between')
        const rooms = await t.stays()
        assert.equal(rooms.length, 1, `the close-up was on screen ${rooms.length} times`)
        assert(rooms[0] >= 3000, `the close-up stayed for ${rooms[0]} ms`)
        t.took(await t.ended(), rooms[0])
      },
    ]),
  ),
  async 'a campus that is cut off again and again'(t) {
    await t.until({ title: '导览结束了' }, 62_000)
    const ended = await t.ended()
    assert(ended <= 60_000, `the tour ended after ${ended} ms`)
    assert.equal((await t.now()).picture, 'campus')
    t.took(ended)
  },
  async 'a campus that is cut off and then gone'(t) {
    // By the page's own clock, and long enough before the end for the last sample to be over by then.
    await t.page.waitForFunction(() => performance.now() >= 50_000, null, { timeout: 60_000 })
    await t.visible('exit')
    t.visitor.before = () => new Promise(() => {})
    await t.page.locator('[data-exit]').waitFor({ state: 'hidden', timeout: 12_000 })
    const ended = Math.round(await t.page.evaluate(() => performance.now()))
    assert(ended <= 60_000, `the tour ended after ${ended} ms`)
    assert.equal((await t.now()).picture, '')
    assert.match((await t.now()).message, /重试/)
    await t.shot()
    t.visitor.before = undefined
    await t.click('retry')
    await t.until({ title: '导览结束了', picture: 'campus' }, 3000)
    t.took(ended)
  },
  ...Object.fromEntries(
    cases.map(([kind, reply, message, view]) => [
      `${kind} over ${view}`,
      async (t) => {
        const reads = () => t.visitor.requests.filter((r) => r.route === 'environment').length
        const close = t.page.locator('[data-camera][data-close]')
        let bad
        const spoil = (request, res) => {
          bad ??= reads() - 1
          return reply(request, res)
        }
        if (view === 'the camera moving in') {
          // The camera moves for a second only: the next answer is held back until it does.
          await t.until({ title: '先看小学部' })
          const moving = close.waitFor()
          t.visitor.before = async (request, res) => (await moving, spoil(request, res))
        } else {
          await t.until({ picture: 'room' })
          if (view.includes('paused')) await t.click('tour-toggle')
          t.visitor.before = spoil
        }
        await t.until({ picture: '', title: '', line: '', message }, 5000)
        const { late, ms } = await t.page.evaluate((bad) => {
          const after = window.frames.filter((x) => x.at > window.answered[bad])
          const gone = after.findIndex((x) => !x.picture)
          return { late: gone, ms: Math.round(after[gone].at - window.answered[bad]) }
        }, bad)
        // The head of an answer can be a frame or two ahead of its body.
        assert(late <= 2 || (slow.includes(kind) && ms < 400), `the campus was on screen for ${late} frames, ${ms} ms, after the answer`)
        assert.doesNotMatch(await t.page.locator('main').innerText(), /采样于|位同学/)
        await t.visible('retry')
        if (view === 'the close-up' && kind === '503') await t.shot()
        await t.page.waitForTimeout(1200)
        const log = await t.log()
        const from = log.findLastIndex((x) => x.picture) + 1
        assert(log.slice(from).every((x) => !x.picture), 'nothing comes back by itself')
        const rooms = log.filter((x) => x.picture === 'room').length
        assert.equal(rooms, view === 'the camera moving in' ? 0 : 1)
        if (view.includes('paused')) await t.says('tour-toggle', '继续')
        t.visitor.before = undefined
        if (kind === '404') await t.click('retry')
        await t.until({ picture: view === 'the camera moving in' ? 'campus' : 'room' }, 3000)
        if (view.includes('paused')) await t.says('tour-toggle', '继续')
        console.log(`${t.name}: gone ${ms} ms and ${late} frames after the answer`)
      },
    ]),
  ),
  async 'reduced motion'(t) {
    const still = await t.page.locator('[data-camera][data-close]').evaluate((node) => getComputedStyle(node).transitionDuration)
    assert.equal(still, '0s')
    await t.until({ picture: 'room' })
  },
  async 'a room without its picture'(t) {
    await t.until({ title: '小学部', picture: 'campus', line: '室内图暂时看不到。' })
    await t.shot()
  },
}

/** Which mock scenario a test starts in, if not the quiet midnight, and what else its page is given. */
/** In the page: no sound without another press, until `allow()`. */
function holdBack() {
  const { play } = HTMLMediaElement.prototype
  HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('', 'NotAllowedError'))
  window.allow = () => (HTMLMediaElement.prototype.play = play)
}

const settings = {
  'quiet night, no drawings': { school: 'empty' },
  'night with people about but no activity': { school: 'presence' },
  'holiday night': { school: 'holiday' },
  'daytime, a lesson and a conversation': { school: 'day' },
  'daytime, four places at once': { school: 'crowded' },
  'daytime, only people about': { school: 'sitting' },
  'one source missing': { school: 'partial' },
  'both sources missing': { school: 'down', noisy: true },
  'a school without the observer': { school: 'old', noisy: true },
  'drawings still being prepared': { school: 'pending', noisy: true },
  'dispersal during the tour': { school: 'lesson' },
  'dispersal while paused': { school: 'lesson' },
  'dispersal during the opening': { school: 'lesson' },
  'dispersal during a paused opening': { school: 'lesson' },
  'a source lost during the opening': { school: 'lesson' },
  'an old format of the campus': { before: older('environment') },
  'an old format of the program': { before: older('current') },
  'an old format during the tour': { school: 'lesson' },
  'a damaged answer': { before: older('environment', (body) => ({ ...body, extra: 1 })) },
  'a sample running out': { school: 'lesson', noisy: true },
  'retry while a request hangs': { before: () => new Promise(() => {}), noisy: true },
  'thirty-five seconds without an answer': { school: 'lesson', noisy: true },
  'a close-up interrupted': { school: 'lesson' },
  ...Object.fromEntries(delays.map((delay) => [`one source and answers in ${delay} ms`, { school: 'single', state: { delay } }])),
  'a campus that is cut off again and again': { school: 'crowded', state: { cut: 2300, delay: 100 } },
  'a campus that is cut off and then gone': { school: 'crowded', state: { cut: 2300, delay: 100 }, noisy: true },
  ...Object.fromEntries(cases.map(([kind, , , view]) => [`${kind} over ${view}`, { school: 'lesson', noisy: true }])),
  'music still on its way when the page is opened anew': { halting: /\.mp3$/ },
  'music that is not there': { missing: /\.mp3$/, noisy: true },
  'music the browser holds back': { init: holdBack },
  'reduced motion': { school: 'lesson', page: { reducedMotion: 'reduce' } },
  'a room without its picture': { school: 'lesson', noisy: true, missing: /classroom/ },
}

function tools(page, visitor, name) {
  const part = (key) => page.locator(`[data-${key}]`)
  let taken = 0
  const t = {
    name,
    page,
    visitor,
    part,
    range: part('progress').locator('input'),
    log: () => page.evaluate(() => window.seen),
    /** The requests for drawings that reached the school, or the preflights before them. */
    asked: (method) => visitor.requests.filter((r) => r.route === 'frame' && r.method === method),
    async when(what, words) {
      for (const from = Date.now(); !what(); await page.waitForTimeout(20)) assert(Date.now() - from < 5000, words)
    },
    now: () => page.evaluate(() => window.seen.at(-1)),
    html: () => page.evaluate(() => document.body.innerHTML),
    /** The screen as wanted: `picture` and `title` exactly, the rest in part. */
    until: (wanted, timeout = 10_000) =>
      page
        .waitForFunction(
          (wanted) => {
            const now = window.seen.at(-1)
            const exact = ['picture', 'title']
            return now && Object.entries(wanted).every(([k, v]) => (exact.includes(k) ? now[k] === v : now[k].includes(v)))
          },
          wanted,
          { timeout, polling: 50 },
        )
        .catch(async () => assert.fail(`never saw ${JSON.stringify(wanted)}, but ${JSON.stringify(await t.now())}`)),
    /** The picture left the screen within `ms` of `from`. */
    async gone(picture, from, ms) {
      const log = await t.log()
      const last = log.findLastIndex((x) => x.picture === picture && x.at < from + 60_000)
      const took = log[last + 1].at - from
      assert(took < ms, `the ${picture} stayed for ${took} ms, not under ${ms}`)
    },
    /** How long each close-up was on screen. */
    stays: async () => (await t.log()).flatMap((x, i, log) => (x.picture === 'room' && log[i + 1] ? [log[i + 1].at - x.at] : [])),
    /** When the end of the tour was on screen, counted from the opening of the page. */
    ended: () => page.evaluate(() => Math.round(window.seen.find((x) => x.title === '导览结束了').at - performance.timeOrigin)),
    took: (ended, room) => console.log(`${name}: ended after ${ended} ms${room ? `, close-up for ${room} ms` : ''}`),
    seek: (ms) =>
      t.range.evaluate((node, ms) => {
        node.value = String(ms)
        node.dispatchEvent(new Event('input', { bubbles: true }))
      }, ms),
    click: (key) => part(key).click(),
    /** The music's button and its name in this state, and the line beside it if given. */
    async music(state, line) {
      const names = { off: '关', on: '开', refused: '需要再点一下' }
      await page.locator(`[data-music-button][data-state="${state}"]`).waitFor()
      assert.equal(await part('music-button').getAttribute('aria-label'), '背景音乐：' + names[state])
      assert.equal(await part('music-button').getAttribute('aria-pressed'), String(state === 'on'))
      if (line) assert.equal(await part('music-line').innerText(), line)
    },
    /** The downloads of the music since the page was opened. */
    songs: () => page.evaluate(() => performance.getEntriesByType('resource').filter((x) => x.name.endsWith('.mp3')).map((x) => x.name)),
    visible: (key) => part(key).waitFor({ state: 'visible', timeout: 5000 }),
    hidden: (key) => part(key).waitFor({ state: 'hidden', timeout: 5000 }),
    says: (key, words) => page.waitForFunction(([key, words]) => document.querySelector(`[data-${key}]`).textContent.trim() === words, [key, words]),
    /** A picture for people to look at, and a check that everything fits. */
    async shot() {
      await page.screenshot({ path: `${shots}${name}-${++taken}.png` })
      const wrong = await page.evaluate(() => {
        const out = []
        const root = document.documentElement
        if (root.scrollWidth > innerWidth || root.scrollHeight > innerHeight) out.push('the page scrolls')
        const words = document.querySelector('.words')
        if (words.scrollHeight > words.clientHeight) out.push('the words are cut off')
        for (const node of document.querySelectorAll('main a, main button, main input')) {
          const { width, height, bottom, right } = node.getBoundingClientRect()
          if (!width) continue
          if (height < 43.5 || width < 43.5) out.push('too small to touch: ' + node.outerHTML.slice(0, 80))
          if (bottom > innerHeight || right > innerWidth) out.push('outside the screen: ' + node.outerHTML.slice(0, 80))
        }
        return out
      })
      assert.deepEqual(wrong, [])
    },
  }
  return t
}

const only = process.argv[2] ?? ''
await mkdir(shots, { recursive: true })
const school = await serve(PORT)
const browser = await chromium.launch({ channel: 'chrome' })
const began = Date.now()

async function run(name, [size, viewport]) {
  const { school: scenario = 'guess', noisy, missing, halting, before, state, init, page: options } = settings[name] ?? {}
  const visitor = await school.visit(scenario)
  visitor.missing = missing
  visitor.halting = halting
  Object.assign(visitor.observer.state, state)
  visitor.before = before
  const context = await browser.newContext({ viewport, ...options })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (error) => problems.push(String(error)))
  page.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|status of 410/.test(m.text()) && !noisy && problems.push(m.text()))
  page.on('request', (r) => {
    // Named here even when the browser does not follow it. What reached the school is looked at in the end.
    if (r.redirectedFrom()) return
    const { protocol, hostname, port, pathname } = new URL(r.url())
    // The music is played from what has been downloaded.
    if (protocol === 'blob:') return
    if (hostname !== 'localhost') problems.push('asked another host: ' + hostname)
    if (r.method() !== 'GET') problems.push(`${r.method()} ${pathname}`)
    if (port === String(PORT) && !/^\/v1\/observer\/(environment|current|frame)$/.test(pathname)) problems.push('asked for ' + pathname)
  })
  await page.addInitScript(record)
  if (init) await page.addInitScript(init)
  try {
    await page.goto(visitor.origin + '/watch/')
    await scenarios[name](tools(page, visitor, `${name.replaceAll(/\W+/g, '-')}-${size}`))
    if (visitor.requests.some((r) => !['environment', 'current', 'frame'].includes(r.route))) problems.push('followed a redirect')
    if (visitor.requests.some((r) => r.headers.cookie || r.headers.authorization)) problems.push('sent credentials')
    assert.deepEqual(problems, [])
    return true
  } catch (error) {
    console.log(`FAILED ${name} (${size}): ${error.message}`)
    await page.screenshot({ path: `${shots}FAILED-${name.replaceAll(/\W+/g, '-')}-${size}.png` }).catch(() => {})
    return false
  } finally {
    await context.close()
  }
}

const names = Object.keys(scenarios).filter((name) => name.includes(only))
// So many at once that the computer can still draw every page in time, those that last a minute first.
const lasting = (name) => Number(/cut off|thirty-five/.test(name))
const waiting = names.sort((a, b) => lasting(b) - lasting(a)).flatMap((name) => sizes.map((size) => [name, size]))
const results = []
const turns = Array.from({ length: 48 }, async () => {
  while (waiting.length) results.push(await run(...waiting.shift()))
})
await Promise.all(turns)
await browser.close()
school.close()
const failed = results.filter((ok) => !ok).length
console.log(`${results.length - failed} of ${results.length} passed in ${Math.round((Date.now() - began) / 1000)} s (${names.length} scenarios, 2 screens)`)
process.exitCode = failed || !results.length ? 1 : 0
