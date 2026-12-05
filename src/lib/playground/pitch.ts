// The replay's picture of a penalty: seen from behind the one taking it, so the goal's left (L) is on the left of the
// picture, as the school counts the sides (the shooter's view, for the shot and the dive alike). Drawn in SVG, no
// pictures: the running track behind the goal, the grass, the goal and its net, the box lines and the penalty spot,
// then the keeper, the one shooting and the ball. The two players wear the students' round avatars from the live
// campus (lib/live/look.ts): a student their own robot type and colours (the default when the school does not say, as
// for one who has left), the sparring partner and the anonymous theirs. Over it a scoreboard (the round, the score, who
// shoots and who keeps) and, after a kick, 进了 or 扑出; under it a strip with the kick's line of commentary
// (lib/playground/commentary.ts). Colours: components/playground/PlaygroundBoard.astro (`--pg-*`, from the theme's).
//
// Each step is drawn at once when asked (`instant`: a jump, a step back, reduced motion); otherwise the ball flies and
// the keeper dives (CSS transitions on `data-phase="kick"`).
import type { StepContext } from '../ui/replay'
import { badge } from '../ui/badge'
import { look, type Look } from '../live/look'
import { studentName } from '../ui/student-name'
import { endTitle, kickRoundName, playerName, type AB, type PlaygroundMatch, type PlaygroundPlayer, type Side } from './playground'
import { endText, roundName, SIDE_WORDS, type CaptionPart, type ShootoutFrame } from './shootout'

const NS = 'http://www.w3.org/2000/svg'

function svgEl(tag: string, attrs: Record<string, string | number> = {}, cls?: string): SVGElement {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  if (cls) el.setAttribute('class', cls)
  return el
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/* --- Where things go, in the picture's units (320 × 200). --- */

export const VIEW = { width: 320, height: 200 }
const GOAL = { left: 96, right: 224, top: 46, line: 106 }
export const SPOT = { x: 160, y: 156 }
const KEEPER = { x: 160, y: GOAL.line }

/** Where the keeper ends up: a move and a turn from the middle of the goal line. */
export function diveTransform(dive: Side): string {
  if (dive === 'L') return 'translate(-42px, -6px) rotate(-62deg)'
  if (dive === 'R') return 'translate(42px, -6px) rotate(62deg)'
  return 'translate(0px, -8px)'
}

/**
 * Where the ball ends up, from the spot: in the net on the side shot at, or in the keeper's hands on the side dived to
 * (then it drops in front of him). Both in the middle and in: over the keeper, under the bar.
 */
export function ballTarget(shot: Side, dive: Side, goal: boolean): { x: number; y: number } {
  const x = { L: GOAL.left + 22, M: 160, R: GOAL.right - 22 }
  if (goal) return { x: x[shot], y: shot === 'M' ? GOAL.top + 10 : GOAL.top + 26 }
  // Saved: knocked down in front of the keeper.
  const hands = { L: 124, M: 160, R: 196 }
  return { x: hands[dive], y: GOAL.line + 10 }
}

export function ballTransform(shot: Side, dive: Side, goal: boolean): string {
  const t = ballTarget(shot, dive, goal)
  // Further away, smaller.
  return `translate(${t.x - SPOT.x}px, ${t.y - SPOT.y}px) scale(${goal ? 0.62 : 0.72})`
}

/* --- The picture. --- */

function field(): SVGElement {
  const g = svgEl('g', {}, 'pg-field')
  // The running track behind the goal: its ground, and the lane lines.
  g.append(svgEl('rect', { x: 0, y: 0, width: VIEW.width, height: 30 }, 'pg-track'))
  for (const y of [9, 19]) g.append(svgEl('line', { x1: 0, y1: y, x2: VIEW.width, y2: y }, 'pg-lane'))
  // The grass, mown in bands that widen towards the viewer.
  g.append(svgEl('rect', { x: 0, y: 30, width: VIEW.width, height: VIEW.height - 30 }, 'pg-grass'))
  for (const [y, h] of [
    [30, 22],
    [80, 28],
    [140, 34],
  ])
    g.append(svgEl('rect', { x: 0, y, width: VIEW.width, height: h }, 'pg-stripe'))
  // The lines: the goal line, the goal area, the penalty area and its arc, the spot.
  const lines = svgEl('g', {}, 'pg-lines')
  lines.append(
    svgEl('line', { x1: 0, y1: GOAL.line, x2: VIEW.width, y2: GOAL.line }),
    svgEl('path', { d: `M70 ${GOAL.line} L60 126 L260 126 L250 ${GOAL.line}` }),
    svgEl('path', { d: `M24 ${GOAL.line} L4 176 L316 176 L296 ${GOAL.line}` }),
    svgEl('path', { d: 'M128 176 Q160 196 192 176' }),
  )
  g.append(lines, svgEl('ellipse', { cx: SPOT.x, cy: SPOT.y, rx: 3, ry: 1.8 }, 'pg-spot'))
  // The goal: the net, then the posts and the bar in front of it.
  const net = svgEl('g', {}, 'pg-net')
  for (let x = GOAL.left + 8; x < GOAL.right; x += 8) net.append(svgEl('line', { x1: x, y1: GOAL.top, x2: x, y2: GOAL.line }))
  for (let y = GOAL.top + 8; y < GOAL.line; y += 8) net.append(svgEl('line', { x1: GOAL.left, y1: y, x2: GOAL.right, y2: y }))
  g.append(net, svgEl('path', { d: `M${GOAL.left} ${GOAL.line} V${GOAL.top} H${GOAL.right} V${GOAL.line}` }, 'pg-goal'))
  return g
}

/** A side's avatar: the student's own, the sparring partner's or the anonymous one's. */
export function playerLook(p: PlaygroundPlayer): Look {
  return look({ kind: p.sparring ? 'sparring' : p.anonymous ? 'anonymous' : 'student', aiType: p.aiType, avatar: p.avatar })
}

let clips = 0

/**
 * A player, simply: legs, a body in the kit's colour and the round avatar for a head, drawn standing with the feet at
 * (0, 0). The avatar's picture and colours are put on by `dress()`.
 */
function figure(cls: string, scale: number): SVGElement {
  const g = svgEl('g', {}, `pg-player ${cls}`)
  const inner = svgEl('g', { transform: `scale(${scale})` })
  const id = `pg-clip-${++clips}`
  const clip = svgEl('clipPath', { id })
  clip.append(svgEl('circle', { cx: 0, cy: -33, r: 9 }))
  const avatar = svgEl('g', {}, 'pg-avatar')
  avatar.append(svgEl('circle', { cx: 0, cy: -33, r: 9.5 }, 'pg-avatar-bg'), svgEl('image', { x: -9, y: -42, width: 18, height: 18, 'clip-path': `url(#${id})`, preserveAspectRatio: 'xMidYMid slice' }), svgEl('circle', { cx: 0, cy: -33, r: 9.5 }, 'pg-avatar-ring'))
  inner.append(
    clip,
    svgEl('path', { d: 'M-5 0 L-3.5 -13 M5 0 L3.5 -13' }, 'pg-legs'),
    svgEl('path', { d: 'M-12 -22 L-7 -25 L7 -25 L12 -22 L7 -20 L7 -12 L-7 -12 L-7 -20 Z' }, 'pg-kit'),
    avatar,
  )
  g.append(inner)
  return g
}

/** Puts `p`'s avatar on a figure. */
function dress(fig: SVGElement, p: PlaygroundPlayer): void {
  const l = playerLook(p)
  const image = fig.querySelector('image')!
  if (image.getAttribute('href') !== l.image) image.setAttribute('href', l.image)
  fig.querySelector<SVGElement>('.pg-avatar-bg')!.style.fill = l.background
  fig.querySelector<SVGElement>('.pg-avatar-ring')!.style.stroke = l.border
}

function picture(): SVGSVGElement {
  const svg = svgEl('svg', { viewBox: `0 0 ${VIEW.width} ${VIEW.height}`, 'aria-hidden': 'true', focusable: 'false' }, 'pg-pitch') as SVGSVGElement
  // The keeper: stands on the goal line, dives from there.
  const keeper = svgEl('g', { transform: `translate(${KEEPER.x} ${KEEPER.y})` })
  const keeperMove = figure('pg-keeper', 1)
  keeper.append(keeperMove)
  // The one shooting: behind the ball, nearer to us, so bigger; steps up to the ball.
  const shooter = svgEl('g', { transform: `translate(${SPOT.x - 16} ${SPOT.y + 36})` })
  shooter.append(figure('pg-shooter', 1.35))
  const ball = svgEl('g', { transform: `translate(${SPOT.x} ${SPOT.y - 4})` })
  const ballMove = svgEl('g', {}, 'pg-ball')
  ballMove.append(svgEl('circle', { cx: 0, cy: 0, r: 5 }), svgEl('path', { d: 'M-2.5 -1.5 L0 -3.2 L2.5 -1.5 L1.6 1.6 L-1.6 1.6 Z' }, 'pg-ball-patch'))
  ball.append(ballMove)
  svg.append(field(), keeper, shooter, ball)
  return svg
}

interface Scene {
  board: HTMLElement
  round: HTMLElement
  nameA: HTMLElement
  nameB: HTMLElement
  roleA: HTMLElement
  roleB: HTMLElement
  score: HTMLElement
  field: HTMLElement
  svg: SVGSVGElement
  keeper: SVGElement
  shooter: SVGElement
  ball: SVGElement
  result: HTMLElement
  talk: HTMLElement
}

const scenes = new WeakMap<HTMLElement, Scene>()

/** The scoreboard and the picture, made once in a stage. */
function sceneOf(stage: HTMLElement, m: PlaygroundMatch): Scene {
  const known = scenes.get(stage)
  if (known && stage.contains(known.board)) return known
  const board = el('div', 'pg-board')
  const round = el('p', 'pg-round')
  const side = (s: 'a' | 'b') => {
    const box = el('p', `pg-side pg-side-${s}`)
    // On a phone the scoreboard is narrow: a long name runs on to the next line rather than being cut.
    const name = studentName(playerName(m[s], { className: 'pg-name', wrap: true }))
    const role = el('span', 'pg-role')
    box.append(name, role)
    return { box, name, role }
  }
  const a = side('a')
  const b = side('b')
  const score = el('p', 'pg-score')
  const line = el('div', 'pg-line')
  line.append(a.box, score, b.box)
  board.append(round, line)
  const field = el('div', 'pg-field-box')
  const svg = picture()
  const result = el('div', 'pg-result')
  field.append(svg, result)
  // The commentary: the replay's caption says it to screen readers, with the rest of the kick, so not this.
  const talk = el('p', 'pg-commentary')
  talk.setAttribute('aria-hidden', 'true')
  stage.replaceChildren(board, field, talk)
  const scene: Scene = {
    board,
    round,
    nameA: a.name,
    nameB: b.name,
    roleA: a.role,
    roleB: b.role,
    score,
    field,
    svg,
    keeper: svg.querySelector<SVGElement>('.pg-keeper')!,
    shooter: svg.querySelector<SVGElement>('.pg-shooter')!,
    ball: svg.querySelector<SVGElement>('.pg-ball')!,
    result,
    talk,
  }
  scenes.set(stage, scene)
  return scene
}

function setScore(s: Scene, a: number, b: number): void {
  s.score.replaceChildren(el('span', undefined, String(a)), el('span', 'pg-colon', ':'), el('span', undefined, String(b)))
}

/** A side's name as the replay's words show it: in bold, the student number right after it (the shared student name). */
export function whoNode(p: PlaygroundPlayer): HTMLElement {
  const box = el('strong', 'pg-who')
  box.append(studentName(playerName(p)))
  return box
}

/** A step's words laid out for the eye (the replay's caption): the round, the names, where to, in or saved. */
export function captionNode(m: PlaygroundMatch, parts: readonly CaptionPart[]): DocumentFragment {
  const out = document.createDocumentFragment()
  for (const p of parts) {
    if ('text' in p) out.append(p.text)
    else if ('round' in p) out.append(el('span', 'pg-cap-round', roundName(p.round)))
    else if ('who' in p) out.append(whoNode(m[p.who]))
    else if ('side' in p) out.append(el('b', 'pg-dir', SIDE_WORDS[p.side]))
    else out.append(badge(p.goal ? '进了' : '扑出', { tone: p.goal ? 'live' : 'num', size: 'sm' }))
  }
  return out
}

/** Draws step `frame` of match `m` in the replay's stage. */
export function drawFrame(stage: HTMLElement, m: PlaygroundMatch, frame: ShootoutFrame, ctx: Pick<StepContext, 'instant'>): void {
  const s = sceneOf(stage, m)
  // From the sixth round on, a 加赛 badge before the round's number.
  const extraRound = frame.extra && frame.kind !== 'end'
  s.round.replaceChildren(document.createTextNode(frame.kind === 'end' ? '比赛结束' : kickRoundName(frame.round, { extra: false })))
  if (extraRound) s.round.prepend(badge('加赛', { tone: 'num', size: 'sm' }), ' ')
  s.board.toggleAttribute('data-extra', frame.extra)
  setScore(s, frame.goalsA, frame.goalsB)
  const kick = frame.kick
  // Who shoots now, and who keeps; nobody before the first kick or after the last.
  s.roleA.textContent = kick ? (kick.shooter === 'a' ? '罚球' : '守门') : ''
  s.roleB.textContent = kick ? (kick.shooter === 'b' ? '罚球' : '守门') : ''
  s.board.dataset.shooter = kick?.shooter ?? ''
  // Who stands where: the one to shoot next behind the ball (side A before the first kick and at the end), the other in goal.
  const shooting: AB = kick?.shooter ?? 'a'
  dress(s.shooter, m[shooting])
  dress(s.keeper, m[shooting === 'a' ? 'b' : 'a'])

  // The line fades in as the ball arrives (at once when drawn at once); taken off first, so it fades in again each kick.
  s.talk.removeAttribute('data-said')
  s.talk.toggleAttribute('data-instant', ctx.instant)
  s.talk.textContent = frame.commentary ?? ''
  if (frame.commentary) {
    if (!ctx.instant) void s.talk.offsetWidth
    s.talk.toggleAttribute('data-said', true)
  }

  s.result.replaceChildren()
  s.result.removeAttribute('data-kind')
  if (frame.kind === 'end') {
    s.result.dataset.kind = 'end'
    const card = el('div', 'pg-end')
    card.append(el('strong', 'pg-end-title', endTitle(m)), el('span', 'pg-end-how', endText(m)))
    s.result.append(card)
  } else if (kick) {
    s.result.dataset.kind = kick.goal ? 'goal' : 'saved'
    s.result.append(badge(kick.goal ? '进了' : '扑出', { tone: kick.goal ? 'live' : 'num', size: 'lg' }))
  }

  // The picture: the ball on the spot and the keeper in the middle, then the kick.
  const svg = s.svg
  const ready = () => {
    s.keeper.style.transform = ''
    s.ball.style.transform = ''
    svg.dataset.phase = 'ready'
  }
  const kicked = () => {
    if (!kick) return
    s.keeper.style.transform = diveTransform(kick.dive)
    s.ball.style.transform = ballTransform(kick.shot, kick.dive, kick.goal)
    svg.dataset.phase = 'kick'
    svg.dataset.goal = String(kick.goal)
  }
  svg.toggleAttribute('data-instant', true)
  ready()
  if (!kick) return
  if (ctx.instant) {
    kicked()
    return
  }
  // Commit the ready state before the transitions are turned back on, then kick.
  void svg.getBoundingClientRect()
  svg.toggleAttribute('data-instant', false)
  kicked()
}
