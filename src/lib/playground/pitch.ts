// The replay's picture of a penalty: seen from behind the one taking it, so the goal's left (L) is on the left of the
// picture, as the school counts the sides (the shooter's view, for the shot and the dive alike). Drawn in SVG, no
// pictures: the running track behind the goal, the grass, the goal and its net, the box lines and the penalty spot,
// then the keeper, the one shooting and the ball. The two players wear the students' round avatars from the live
// campus (lib/live/look.ts): a student their own robot type and colours (the default when the school does not say, as
// for one who has left), the sparring partner and the anonymous theirs. Over it a scoreboard (the round, the score, who
// shoots and who keeps) and, after a kick, 进了 or 扑出; under it a strip with the kick's line of commentary
// (lib/playground/commentary.ts). Colours: components/playground/shootout.css (`--pg-*`, from the theme's).
//
// A kick plays in phases (lib/playground/shootout.ts): over the picture the round and who shoots and who keeps, the two
// walking to their places (changing places when the other side shoots now), the keeper swaying on his line, the
// run-up and the shot, the dive half a beat later, then 进了 or 扑出, the commentary and the score. Each phase is a
// `data-phase` on the scene (for what components/playground/shootout.css shows and fades, as long as `--pg-*-ms`
// say); the players and the ball move by Web Animations. A pause stops it all where it is (`pauseFrame`), playing again goes on from there
// (`resumeFrame`), and a new speed takes hold at once (`setFrameSpeed`). A step drawn at once (a jump, a step back)
// shows its end; with reduced motion the phases still follow each other, nothing moving, each said in words.
import type { StepContext } from '../ui/replay'
import { badge } from '../ui/badge'
import { look, type Look } from '../live/look'
import { studentName } from '../ui/student-name'
import { OWN_MARK } from '../replays/people'
import { endTitle, kickRoundName, playerName, type AB, type PlaygroundMatch, type PlaygroundPlayer, type Side } from './playground'
import { endText, PHASE_MS, roundName, SIDE_WORDS, START_MS, type CaptionPart, type KickPhase, type PhaseAt, type ShootoutFrame } from './shootout'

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
  // Its pose (the keeper's sway), apart from where it stands.
  const pose = svgEl('g', {}, 'pg-pose')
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
  pose.append(inner)
  g.append(pose)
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
  root: HTMLElement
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
  banner: HTMLElement
  cue: HTMLElement
  extra: HTMLElement
  result: HTMLElement
  talk: HTMLElement
  talkText: HTMLElement
  /** The step drawn, and the phases of it being played, if they are. */
  frame: ShootoutFrame | null
  clock: Clock | null
  /** The movements under way (Web Animations), stopped and sped with the phases. */
  moves: Set<Animation>
}

/** Plays a step's phases one after another, and can stop where it is, go on, or change speed on the way. */
interface Clock {
  phases: PhaseAt[]
  setPhase: (phase: KickPhase) => void
  /** The next phase to come. */
  next: number
  /** How far into the step it is, in ms at 1×, as of `from`. */
  elapsed: number
  from: number
  speed: number
  running: boolean
  timer: ReturnType<typeof setTimeout> | null
}

const scenes = new WeakMap<HTMLElement, Scene>()

/** The scoreboard and the picture, made once in a stage; `own` the side marked 自家孩子 by its name. */
function sceneOf(stage: HTMLElement, m: PlaygroundMatch, own: AB | null = null): Scene {
  const known = scenes.get(stage)
  if (known && stage.contains(known.board)) return known
  const root = el('div', 'pg-scene')
  const board = el('div', 'pg-board')
  const round = el('p', 'pg-round')
  const side = (s: 'a' | 'b') => {
    const box = el('p', `pg-side pg-side-${s}`)
    // On a phone the scoreboard is narrow: a long name runs on to the next line rather than being cut.
    const name = studentName(playerName(m[s], { className: 'pg-name', wrap: true }))
    const role = el('span', 'pg-role')
    if (s === own) {
      // The mark beside the name, on the same line when there is room.
      const line = el('span', 'pg-name-line')
      line.append(name, badge(OWN_MARK, { tone: 'outline', size: 'sm', className: 'pg-own' }))
      box.dataset.own = ''
      box.append(line, role)
    } else box.append(name, role)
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
  // Over the picture, each in its own place so nothing moves: who shoots and who keeps (getting ready), the phase in
  // words (reduced motion), the 加赛 card, then 进了 or 扑出. Screen readers hear the step's sentence instead.
  const banner = el('p', 'pg-banner')
  const cue = el('p', 'pg-cue')
  const extra = el('div', 'pg-extra')
  extra.append(badge('加赛', { tone: 'num', size: 'lg' }), el('span', 'pg-extra-how', '五轮踢完还是平分，一轮一轮接着踢'))
  for (const n of [banner, cue, extra]) n.setAttribute('aria-hidden', 'true')
  const result = el('div', 'pg-result')
  field.append(svg, banner, cue, extra, result)
  // The commentary: the replay's caption says it to screen readers, with the rest of the kick, so not this.
  const talk = el('p', 'pg-commentary')
  talk.setAttribute('aria-hidden', 'true')
  const talkText = el('span', 'pg-commentary-text')
  talk.append(talkText)
  root.append(board, field, talk)
  stage.replaceChildren(root)
  const scene: Scene = {
    root,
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
    banner,
    cue,
    extra,
    result,
    talk,
    talkText,
    frame: null,
    clock: null,
    moves: new Set(),
  }
  scenes.set(stage, scene)
  return scene
}

/** The score; the side that has just scored marked, for its number to jump. */
function setScore(s: Scene, a: number, b: number, scored: AB | null = null): void {
  const num = (side: AB, n: number) => {
    const span = el('span', undefined, String(n))
    if (side === scored) span.dataset.scored = ''
    return span
  }
  s.score.replaceChildren(num('a', a), el('span', 'pg-colon', ':'), num('b', b))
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
    let node: Node
    if ('text' in p) node = document.createTextNode(p.text)
    else if ('round' in p) node = el('span', 'pg-cap-round', roundName(p.round))
    else if ('who' in p) node = whoNode(m[p.who])
    else if ('side' in p) node = el('b', 'pg-dir', SIDE_WORDS[p.side])
    else node = badge(p.goal ? '进了' : '扑出', { tone: p.goal ? 'live' : 'num', size: 'sm' })
    // What happens later in the kick shows as it happens (its place kept, so the words do not move).
    if (p.after) {
      const later = el('span', 'pg-cap-later')
      later.dataset.after = p.after
      later.append(node)
      node = later
    }
    out.append(node)
  }
  return out
}

/* --- Where the players stand as a phase starts (CSS transforms, from where they stand at the kick). --- */

/** The one to shoot comes from the goal line, smaller, and the keeper from behind the ball, larger: they change places. */
export const SWAP_FROM = { shooter: 'translate(16px, -86px) scale(0.74)', keeper: 'translate(-16px, 86px) scale(1.35)' }
/** Before the first kick both come on from the sides. */
export const COME_ON_FROM = { shooter: 'translate(-120px, 6px)', keeper: 'translate(120px, 0px)' }
/** The same one shooting again (the first kick): a step up to the ball. */
const STEP_UP_FROM = 'translate(-14px, 10px)'
/** The run-up, then the shot: towards the ball and into it. */
export const RUN_UP = 'translate(5px, -6px)'
export const SHOT = 'translate(9px, -9px)'

/** The phase in words, for reduced motion (the picture does not move then). */
export function cueText(frame: ShootoutFrame, phase: KickPhase): string {
  if (phase === 'walk') return frame.kind === 'start' ? '入场' : frame.swap ? '换边' : '就位'
  return { extra: '', ready: '准备', runup: '助跑', shot: '射门', dive: '扑救', result: '' }[phase]
}

/** The words over the picture as the players get ready: the round, who shoots and who keeps. */
function bannerNode(m: PlaygroundMatch, frame: ShootoutFrame): DocumentFragment {
  const out = document.createDocumentFragment()
  const shooting: AB = frame.kick?.shooter ?? 'a'
  const keeping: AB = shooting === 'a' ? 'b' : 'a'
  out.append(
    el('span', 'pg-banner-round', frame.kind === 'start' ? '比赛开始' : roundName(frame.round)),
    el('span', 'pg-banner-dot', '·'),
    whoNode(m[shooting]),
    el('span', 'pg-banner-role', frame.kind === 'start' ? '先罚' : '罚球'),
    el('span', 'pg-banner-dot', '/'),
    whoNode(m[keeping]),
    el('span', 'pg-banner-role', '守门'),
  )
  return out
}

/** How long a step's movements take at 1×, in ms (the CSS `--pg-*-ms`, set at the speed it plays). */
function durations(frame: ShootoutFrame): Record<string, number> {
  // Each movement done a little before its phase ends (its transition is the phase's alone).
  return {
    walk: (frame.kind === 'start' ? START_MS.walk : PHASE_MS.walk) - 60,
    ready: frame.kind === 'start' ? START_MS.ready : PHASE_MS.ready,
    runup: PHASE_MS.runup - 40,
    // The ball is in the net (or the keeper's hands) as the result shows.
    flight: PHASE_MS.shot + PHASE_MS.dive - 60,
    dive: PHASE_MS.dive - 40,
    fade: 250,
  }
}

/**
 * Draws step `frame` of match `m` in the replay's stage. Drawn at once (a jump, a step back, measuring) it shows the end
 * of the step; otherwise its phases play one after another (`frame.phases`, at `ctx.speed`), with no movement when
 * the reader asked for reduced motion: the players and the ball are just there, the phases said in words.
 */
export function drawFrame(
  stage: HTMLElement,
  m: PlaygroundMatch,
  frame: ShootoutFrame,
  ctx: Pick<StepContext, 'instant'> & Partial<StepContext>,
  o: { own?: AB | null } = {},
): void {
  const s = sceneOf(stage, m, o.own ?? null)
  // From the sixth round on, a 加赛 badge before the round's number.
  const extraRound = frame.extra && frame.kind !== 'end'
  s.round.replaceChildren(document.createTextNode(frame.kind === 'end' ? '比赛结束' : kickRoundName(frame.round, { extra: false })))
  if (extraRound) s.round.prepend(badge('加赛', { tone: 'num', size: 'sm' }), ' ')
  s.board.toggleAttribute('data-extra', frame.extra)
  const kick = frame.kick
  // Who shoots now, and who keeps; nobody before the first kick or after the last.
  s.roleA.textContent = kick ? (kick.shooter === 'a' ? '罚球' : '守门') : ''
  s.roleB.textContent = kick ? (kick.shooter === 'b' ? '罚球' : '守门') : ''
  s.board.dataset.shooter = kick?.shooter ?? ''
  // Who stands where: the one to shoot next behind the ball (side A before the first kick and at the end), the other in goal.
  const shooting: AB = kick?.shooter ?? 'a'
  dress(s.shooter, m[shooting])
  dress(s.keeper, m[shooting === 'a' ? 'b' : 'a'])
  s.banner.replaceChildren(frame.kind === 'end' ? '' : bannerNode(m, frame))
  s.talkText.textContent = frame.commentary ?? ''
  s.talk.removeAttribute('data-said')

  stop(s)
  const speed = ctx.speed && ctx.speed > 0 ? ctx.speed : 1
  setDurations(s, frame, speed)
  // The caption's words for what happens later in the kick follow the phases (the player's, not the probe's stage).
  const player = stage.parentElement?.classList.contains('ui-replay') ? stage.parentElement : null
  const svg = s.svg

  const showResult = (bump: boolean) => {
    s.result.replaceChildren()
    s.result.removeAttribute('data-kind')
    const scored: AB | null = bump && kick?.goal ? kick.shooter : null
    setScore(s, frame.goalsA, frame.goalsB, scored)
    if (frame.kind === 'end') {
      s.result.dataset.kind = 'end'
      const card = el('div', 'pg-end')
      card.append(el('strong', 'pg-end-title', endTitle(m)), el('span', 'pg-end-how', endText(m)))
      s.result.append(card)
    } else if (kick) {
      s.result.dataset.kind = kick.goal ? 'goal' : 'saved'
      s.result.append(badge(kick.goal ? '进了' : '扑出', { tone: kick.goal ? 'live' : 'num', size: 'lg' }))
    }
    if (frame.commentary) s.talk.toggleAttribute('data-said', true)
  }

  // Drawn at once, or nothing to play: the end of the step. With reduced motion the phases follow each other, nothing
  // moving.
  const play = !ctx.instant || (ctx.reducedMotion === true && ctx.jump === false)
  const moving = !ctx.instant
  const ms = durations(frame)
  const ease = (name: string, fallback: string) => getComputedStyle(s.root).getPropertyValue(name).trim() || fallback
  const easeOut = ease('--sfb-ease-out', 'ease-out')
  const easeInOut = ease('--sfb-ease-in-out', 'ease-in-out')

  /** Puts a figure or the ball at `to`: moving there from where it is, when the step moves. */
  const move = (node: SVGElement, to: string, duration: number, easing: string) => {
    const from = node.style.transform || 'none'
    node.style.transform = to
    if (!moving || typeof node.animate !== 'function') return
    const a = node.animate([{ transform: from }, { transform: to || 'none' }], { duration, easing })
    a.playbackRate = s.clock?.speed ?? speed
    if (s.clock && !s.clock.running) a.pause()
    s.moves.add(a)
    a.addEventListener('finish', () => s.moves.delete(a))
    // Cancelled when the step is left before it ends: not an error.
    a.finished?.catch(() => {})
  }
  const walkFrom = (): [string, string] => (frame.kind === 'start' ? [COME_ON_FROM.shooter, COME_ON_FROM.keeper] : frame.swap ? [SWAP_FROM.shooter, SWAP_FROM.keeper] : [STEP_UP_FROM, ''])
  const placeAtStart = () => {
    const [shooter, keeper] = walkFrom()
    s.shooter.style.transform = shooter
    s.keeper.style.transform = keeper
    s.ball.style.transform = ''
  }

  const setPhase = (phase: KickPhase | 'done') => {
    s.root.dataset.phase = phase
    if (player) {
      if (phase === 'done') player.removeAttribute('data-pg-phase')
      else player.dataset.pgPhase = phase
    }
    s.cue.textContent = phase === 'done' ? '' : cueText(frame, phase)
    if (phase === 'extra') placeAtStart()
    else if (phase === 'walk') {
      placeAtStart()
      move(s.shooter, '', ms.walk, easeInOut)
      move(s.keeper, '', ms.walk, easeInOut)
    } else if (phase === 'runup') move(s.shooter, RUN_UP, ms.runup, easeInOut)
    else if (phase === 'shot' && kick) {
      move(s.shooter, SHOT, ms.fade, easeOut)
      move(s.ball, ballTransform(kick.shot, kick.dive, kick.goal), ms.flight, easeOut)
      svg.dataset.goal = String(kick.goal)
    } else if (phase === 'dive' && kick) move(s.keeper, diveTransform(kick.dive), ms.dive, easeOut)
    else if (phase === 'result') showResult(true)
  }

  if (!play || !frame.phases.length) {
    s.shooter.style.transform = kick ? SHOT : ''
    s.keeper.style.transform = kick ? diveTransform(kick.dive) : ''
    s.ball.style.transform = kick ? ballTransform(kick.shot, kick.dive, kick.goal) : ''
    if (kick) svg.dataset.goal = String(kick.goal)
    setPhase('done')
    showResult(false)
    return
  }
  // The score before the kick until its result; nothing over the picture yet.
  setScore(s, frame.before.a, frame.before.b)
  s.result.replaceChildren()
  s.result.removeAttribute('data-kind')
  s.clock = { phases: frame.phases, setPhase, next: 0, elapsed: 0, from: Date.now(), speed, running: true, timer: null }
  tick(s)
}

/* --- The phases' clock. --- */

/** The CSS animations' durations (`--pg-*-ms`) at `speed`. */
function setDurations(s: Scene, frame: ShootoutFrame, speed: number): void {
  s.frame = frame
  for (const [k, ms] of Object.entries(durations(frame))) s.root.style.setProperty(`--pg-${k}-ms`, `${Math.round(ms / speed)}ms`)
}

/** Shows the phases that are due, and waits for the next one. */
function tick(s: Scene): void {
  const c = s.clock
  if (!c || !c.running) return
  while (c.next < c.phases.length && c.phases[c.next].at <= c.elapsed) c.setPhase(c.phases[c.next++].phase)
  if (c.next >= c.phases.length) return
  const due = c.phases[c.next].at
  c.from = Date.now()
  c.timer = setTimeout(() => {
    c.timer = null
    c.elapsed = due
    tick(s)
  }, (due - c.elapsed) / c.speed)
}

/** Takes the time played since `from` into `elapsed`, and stops waiting. */
function hold(c: Clock): void {
  if (c.timer !== null) {
    clearTimeout(c.timer)
    c.timer = null
    c.elapsed += (Date.now() - c.from) * c.speed
  }
}

/** Drops the step being played: its phases still to come and its movements. */
function stop(s: Scene): void {
  if (s.clock) hold(s.clock)
  s.clock = null
  for (const a of s.moves) a.cancel()
  s.moves.clear()
  s.root.removeAttribute('data-paused')
}

/** Stops the step being played in `stage` where it is (the phase shown, the players mid-move). */
export function pauseFrame(stage: HTMLElement): void {
  const s = scenes.get(stage)
  const c = s?.clock
  if (!s || !c || !c.running) return
  hold(c)
  c.running = false
  for (const a of s.moves) a.pause()
  s.root.toggleAttribute('data-paused', true)
}

/** Goes on with the step stopped in `stage`, from where it stopped. */
export function resumeFrame(stage: HTMLElement): void {
  const s = scenes.get(stage)
  const c = s?.clock
  if (!s || !c || c.running) return
  c.running = true
  for (const a of s.moves) a.play()
  s.root.removeAttribute('data-paused')
  tick(s)
}

/** Plays the rest of the step in `stage` at `speed`. */
export function setFrameSpeed(stage: HTMLElement, speed: number): void {
  const s = scenes.get(stage)
  if (!s || !(speed > 0)) return
  const c = s.clock
  if (c) {
    hold(c)
    c.speed = speed
    for (const a of s.moves) a.playbackRate = speed
    tick(s)
  }
  if (s.frame) setDurations(s, s.frame, speed)
}
