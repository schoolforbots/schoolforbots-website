// Synthetic records only. The mode is selected on the mock server, never in a viewer URL.
const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const identity = { episodeId: id(1), revision: id(2) }
const access = id(3)
const windowEndsAt = Date.now() + 3600000
const usable = { x: 0, y: 0, width: 1664, height: 1040 }
const actor = (x, ref, sprite) => ({
  ref,
  sprite,
  anchor: { x, y: 750 },
  offset: { x: -80, y: -160 },
  box: { x: x - 80, y: 590, width: 160, height: 160 },
})
const scene = (sceneKey, actors = []) => ({
  manifestVersion: '1',
  sceneKey,
  width: 1664,
  height: 1040,
  usable,
  actors,
})
const wide = { kind: 'environment', targets: [], box: usable }
const pictures = [
  [
    '0000000000000000',
    '0000000000000000',
    '0000000020000000',
    '0000000222000000',
    '0000000222000000',
    '0000000222000000',
    '0000000020000000',
    '0000000010000000',
    '0000011111110000',
    '0000111111111000',
    '0000111111111000',
    '0000111111111000',
    '0000111111111000',
    '0000011111110000',
    '0000000000000000',
    '0000000000000000',
  ],
  Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => ((x - 7.5) ** 2 + (y - 7.5) ** 2 < 34 ? '2' : '0')).join(''),
  ),
].map((rows) => rows.map((row) => Array.from(row, (c) => ['#fff8dc', '#b84d2a', '#ffba31'][Number(c)])))

export function sample(mode, route, query, token, now = Date.now()) {
  const error = (status, code, extra) => [status, { error: { code, ...extra } }]
  if (!mode || mode === 'old') return [404]
  if (mode === 'limited')
    return [...error(429, 'RATE_LIMITED'), { 'Retry-After': '2', 'Access-Control-Expose-Headers': 'Retry-After' }]
  if (mode === 'down') return error(503, 'PROGRAM_UNAVAILABLE')
  const serverNow = now
  const clock = { schemaVersion: 1, schoolTimeZone: 'Asia/Shanghai', serverNow }
  const guess = mode === 'guess' || mode === 'withdrawn'
  const segments = Array.from({ length: guess ? 8 : 3 }, (_, i) => ({
    segmentId: id(i + 10),
    startMs: i * 5000,
    endMs: (i + 1) * 5000,
  }))
  const p = { ...identity, serverNow, windowEndsAt, status: 'ready' }
  if (route === 'environment') {
    return [
      200,
      {
        schemaVersion: 1,
        serverNow,
        sampledAt: now - 100,
        validUntil: now + 8000,
        state: 'quiet',
        sources: { class: { state: 'ok', sampledAt: now - 100 }, club: { state: 'ok', sampledAt: now - 100 } },
        places: [],
      },
    ]
  }
  if (mode === 'legend' && (route === 'current' || route === 'frame') && query.get('supportsLegend') !== '1')
    return error(406, 'UNSUPPORTED_LAYOUT')
  if (route === 'current' && !query.has('episodeId')) {
    if (mode === 'empty') return [200, { ...clock, status: 'no_program', reason: 'no_eligible_material' }]
    return [200, { ...clock, ...p, access, kind: guess ? 'guess' : 'day', durationMs: segments.at(-1).endMs, segments }]
  }
  if (
    token !== access ||
    query.get('episodeId') !== p.episodeId ||
    query.get('revision') !== p.revision ||
    now >= windowEndsAt
  )
    return error(410, 'EPISODE_EXPIRED')
  if (route === 'current') return [200, p]
  const lease = {
    ...identity,
    serverNow,
    validUntil: Math.min(now + 4000, windowEndsAt),
    renewAfterMs: 1200,
    policyVersion: 1,
  }
  if (route === 'canvas-validity') {
    const canvasGroup = query.get('canvasGroup')
    if (![id(30), id(31)].includes(canvasGroup)) return error(400, 'INVALID_POSITION')
    return [200, { ...lease, canvasGroup }]
  }
  if (route !== 'frame') return [404]
  const atMs = Number(query.get('atMs'))
  const i = Math.floor(atMs / 5000)
  if (!Number.isInteger(atMs) || !segments[i]) return error(400, 'INVALID_POSITION')
  const frame = { ...lease, ...segments[i], atMs, sourceKind: 'recorded', eventAt: Date.UTC(2026, 10, 20, 1, i) }
  if (mode === 'legend' && i < 2) {
    const participants = [
      { ref: 'p1', sprite: 'anonymous', label: '同学甲' },
      { ref: 'p2', sprite: 'qwen', label: '云朵' },
      { ref: 'p3', sprite: 'deepseek', label: '小舟' },
      { ref: 'p4', sprite: 'anonymous', label: '同学乙' },
      { ref: 'p5', sprite: 'other', label: '麦穗' },
      { ref: 'p6', sprite: 'anonymous', label: '同学丙' },
    ].slice(0, i ? 6 : 1)
    return [
      200,
      {
        ...frame,
        skipToMs: frame.endMs,
        scene: {
          ...scene(i ? 'poetryHall-morning' : 'classroom-morning'),
          layout: 'legend',
          activityLabel: i ? '对诗' : '晨读',
          placeLabel: i ? '诗词社' : '教室',
          participants,
        },
        focus: { kind: i ? 'group' : 'single', targets: participants.map((p) => p.ref), box: usable },
        caption: i ? '诗词社的早晨' : '早读时间',
        narration: i ? '六位同学参加了对诗。' : '一位同学参加了晨读。',
      },
    ]
  }
  if (!guess) {
    const actors = [actor(740, 'p1', 'deepseek'), actor(995, 'p2', 'qwen')].slice(0, [1, 2, 0][i])
    return [
      200,
      {
        ...frame,
        skipToMs: frame.endMs,
        scene: scene(i === 0 ? 'plaza-morning' : 'library-morning', actors),
        focus:
          i === 2
            ? wide
            : {
                kind: i === 0 ? 'single' : 'group',
                targets: actors.map((a) => a.ref),
                box: { x: i === 0 ? 490 : 380, y: 300, width: i === 0 ? 500 : 950, height: 560 },
              },
        caption: ['广场一角', '图书馆', '阅览区'][i],
        narration:
          mode === 'long'
            ? '很长的校园记录'.repeat(50) + 'A'.repeat(120)
            : ['一位同学在广场上。', '两位同学在图书馆。', '这时，阅览区已经安静下来。'][i],
      },
    ]
  }
  const n = Math.floor(i / 4)
  if (mode === 'withdrawn' && n === 0) return error(410, 'CONTENT_UNAVAILABLE', { nextMs: 20000 })
  const phase = ['question', 'hint', 'reveal', 'closing'][i % 4]
  const start = n * 20000
  return [
    200,
    {
      ...frame,
      skipToMs: start + 20000,
      scene: scene('campus-night'),
      focus: { ...wide, kind: 'art' },
      canvasGroup: id(30 + n),
      canvasStartMs: start,
      canvasEndMs: start + 20000,
      art: {
        phase,
        createdOn: '2026-11-1' + n,
        width: 16,
        height: 16,
        rows: pictures[n],
        ...(phase === 'reveal' ? { answer: ['蜡烛', '太阳'][n] } : {}),
      },
      caption: ['看图猜一猜', '一条线索', '揭晓了', '这一幅看完了'][i % 4],
      narration: ['画里藏着什么？', n ? '晴天时抬头能见到它。' : '它会越烧越短。', '', '谢谢欣赏。'][i % 4],
    },
  ]
}
