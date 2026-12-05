// The replay's picture of a penalty: seen from behind the one taking it, so the goal's left (L) is on the left of the
// picture, as the school counts the sides (the shooter's view, for the shot and the dive alike). Drawn in SVG, no
// pictures: the running track behind the goal, the grass, the goal and its net, the box lines and the penalty spot,
// then the keeper, the one shooting and the ball. The two players are their round avatars alone, as the live campus
// draws them (lib/live/look.ts): a student their own robot type and colours (the default when the school does not say,
// as for one who has left), the sparring partner and the anonymous theirs; the one shooting is nearer, so larger. Over
// it a scoreboard (the round, the score, who shoots and who keeps), after a kick 进了 or 扑出, and what the players say
// in a bubble beside the one speaking (the shared bubble, lib/ui/bubble.ts; the lines from
// lib/playground/commentary.ts). Colours: components/playground/shootout.css (`--pg-*`, from the theme's).
//
// A kick plays in phases (lib/playground/shootout.ts): over the picture the round and who shoots and who keeps, the two
// moving from where the step before left them to their places (changing places when the other side shoots now; the
// first kick goes on from where the players came on, nothing moving), a line as they get ready, the run-up and the
// shot, the dive half a beat later, then 进了 or 扑出, a line and the score. Each phase is a `data-phase` on the scene
// (for what components/playground/shootout.css shows and fades, as long as `--pg-*-ms` say); the avatars and the ball
// move by Web Animations, each step starting where the one before ended (`framePoses`). A pause stops it all where it
// is (`pauseFrame`), playing again goes on from there (`resumeFrame`), and a new speed takes hold at once
// (`setFrameSpeed`). A step drawn at once (a jump, a step back) shows its end; with reduced motion the phases still
// follow each other, nothing moving, each said in words.
import type { StepContext } from '../ui/replay'
import { badge } from '../ui/badge'
import { bubble } from '../ui/bubble'
import { look, type Look } from '../live/look'
import { studentName } from '../ui/student-name'
import { OWN_MARK } from '../replays/people'
import { endTitle, kickRoundName, playerName, type AB, type PlaygroundMatch, type PlaygroundPlayer, type Side } from './playground'
import { endText, PHASE_MS, roundName, SIDE_WORDS, START_MS, type CaptionPart, type KickPhase, type PhaseAt, type ShootoutFrame } from './shootout'
import type { SaidLine, Speaker } from './commentary'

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

/** An avatar's radius at its own size (the keeper's); the one shooting, nearer, is `SHOOTER_SCALE` times as large. */
export const AVATAR_R = 10
const SHOOTER_SCALE = 1.3
/** The ball's radius on the spot; flown into the goal it is smaller, further away (`BALL_SCALE`). */
export const BALL_R = 5
const BALL_SCALE = { goal: 0.62, saved: 0.72 }

/**
 * Where an avatar or the ball is (its centre), turned and sized: a CSS transform from the picture's top left, in its
 * units. All three are drawn round their own 0 0 and placed the same way (components/playground/shootout.css), so
 * where the ball ends up and where the keeper does are in the same units, from the same corner.
 */
interface Pose {
  x: number
  y: number
  turn?: number
  scale?: number
}

/** A pose as a CSS transform, always of the same three parts, so one moves smoothly into another. */
export function poseTransform(p: Pose): string {
  return `translate(${p.x}px, ${p.y}px) rotate(${p.turn ?? 0}deg) scale(${p.scale ?? 1})`
}

/** The keeper on his line, the middle of the goal; the one shooting behind the ball, a little to its left. */
const KEEPER_AT: Pose = { x: 160, y: GOAL.line - AVATAR_R - 2 }
const SHOOTER_AT: Pose = { x: SPOT.x - 24, y: SPOT.y + 20, scale: SHOOTER_SCALE }
/** The run-up, then the shot: towards the ball and into it. */
const RUN_UP_AT: Pose = { x: SPOT.x - 14, y: SPOT.y + 10, scale: SHOOTER_SCALE }
const SHOT_AT: Pose = { x: SPOT.x - 9, y: SPOT.y + 4, scale: SHOOTER_SCALE }
/** Before the first kick both come on from the sides, from beyond the picture. */
const COME_ON_AT: Record<Speaker, Pose> = { shooter: { x: -16, y: SHOOTER_AT.y, scale: SHOOTER_SCALE }, keeper: { x: VIEW.width + 16, y: KEEPER_AT.y } }

/** Where the keeper dives to: flung out to the side dived to and leaning into it, or up in the middle (a goal's end). */
export function divePose(dive: Side): Pose {
  if (dive === 'L') return { x: KEEPER_AT.x - 42, y: KEEPER_AT.y + 2, turn: -20 }
  if (dive === 'R') return { x: KEEPER_AT.x + 42, y: KEEPER_AT.y + 2, turn: 20 }
  return { x: KEEPER_AT.x, y: KEEPER_AT.y - 10 }
}

export const diveTransform = (dive: Side): string => poseTransform(divePose(dive))

/** The CSS transforms of a step's places: the keeper on his line, the one shooting behind the ball. */
export const PLACES: Record<Speaker, string> = { shooter: poseTransform(SHOOTER_AT), keeper: poseTransform(KEEPER_AT) }
/** The one shooting at the end of a kick: into the ball. */
export const SHOT = poseTransform(SHOT_AT)
export const RUN_UP = poseTransform(RUN_UP_AT)

/** The ball on the spot, resting on it, before a kick. */
const BALL_AT: Pose = { x: SPOT.x, y: SPOT.y - 4 }
export const BALL_SPOT = poseTransform(BALL_AT)

/**
 * Where a saved ball is caught, on the side dived to: low by the post's side of the keeper's reach, or up in the middle
 * of the goal. The keeper's end is worked out from it (`keeperEnd`), so the ball is always in his hands.
 */
const CATCH_AT: Record<Side, Pose> = {
  L: { x: KEEPER_AT.x - 45, y: KEEPER_AT.y - 1 },
  M: { x: KEEPER_AT.x, y: KEEPER_AT.y - 13 },
  R: { x: KEEPER_AT.x + 45, y: KEEPER_AT.y - 1 },
}
/** Where the keeper's centre is from the ball he caught: a little in towards the goal's middle and down. */
const HOLD = { in: 3, down: 3 }

/**
 * Where the ball ends up (its centre, and how large): in the net on the side shot at, or, saved, where it is caught on
 * the side dived to. Both in the middle and in: over the keeper, under the bar.
 */
export function ballPose(shot: Side, dive: Side, goal: boolean): Pose {
  const x = { L: GOAL.left + 22, M: 160, R: GOAL.right - 22 }
  if (goal) return { x: x[shot], y: shot === 'M' ? GOAL.top + 10 : GOAL.top + 26, scale: BALL_SCALE.goal }
  return { ...CATCH_AT[dive], scale: BALL_SCALE.saved }
}

/**
 * Where the keeper ends a kick. In: flung out to the side he dived to (`divePose`). Saved: from where the ball is
 * caught, his avatar over it, the ball's centre well inside it (on the side he dived to, leaning into it).
 */
export function keeperEnd(k: { shot: Side; dive: Side; goal: boolean }): Pose {
  if (k.goal) return divePose(k.dive)
  const ball = ballPose(k.shot, k.dive, false)
  const out = k.dive === 'L' ? -1 : k.dive === 'R' ? 1 : 0
  return { x: ball.x - out * HOLD.in, y: ball.y + HOLD.down, turn: divePose(k.dive).turn }
}

export const keeperEndTransform = (k: { shot: Side; dive: Side; goal: boolean }): string => poseTransform(keeperEnd(k))

export const ballTarget = (shot: Side, dive: Side, goal: boolean): { x: number; y: number } => {
  const { x, y } = ballPose(shot, dive, goal)
  return { x, y }
}

export const ballTransform = (shot: Side, dive: Side, goal: boolean): string => poseTransform(ballPose(shot, dive, goal))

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
 * A player: their round avatar alone, as the live campus and the replays draw it (`rp-avatar`, styles/avatar.css):
 * the picture on the ground colour, clipped round, in a ring of the border colour, its centre at (0, 0). The picture
 * and colours are put on by `dress()`; where it is, by its transform (`poseTransform`).
 */
function figure(cls: string): SVGElement {
  const g = svgEl('g', {}, `pg-figure ${cls}`)
  const id = `pg-clip-${++clips}`
  const clip = svgEl('clipPath', { id })
  clip.append(svgEl('circle', { cx: 0, cy: 0, r: AVATAR_R }))
  // The ring a sixteenth of the width, as the avatar's 2px border on its 2rem.
  const ring = (AVATAR_R * 2) / 16
  g.append(
    clip,
    svgEl('circle', { cx: 0, cy: 0, r: AVATAR_R }, 'pg-avatar-bg'),
    svgEl('image', { x: -AVATAR_R, y: -AVATAR_R, width: AVATAR_R * 2, height: AVATAR_R * 2, 'clip-path': `url(#${id})`, preserveAspectRatio: 'xMidYMid slice' }),
    svgEl('circle', { cx: 0, cy: 0, r: AVATAR_R - ring / 2, 'stroke-width': ring }, 'pg-avatar-ring'),
  )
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
  // The keeper on the goal line, and the one shooting behind the ball (each placed by its transform).
  const keeper = figure('pg-keeper')
  const shooter = figure('pg-shooter')
  keeper.style.transform = PLACES.keeper
  shooter.style.transform = PLACES.shooter
  // The ball round its own 0 0, placed by its transform as the avatars are (on the spot, or where it flew).
  const ball = svgEl('g', {}, 'pg-ball')
  ball.append(svgEl('circle', { cx: 0, cy: 0, r: BALL_R }), svgEl('path', { d: 'M-2.5 -1.5 L0 -3.2 L2.5 -1.5 L1.6 1.6 L-1.6 1.6 Z' }, 'pg-ball-patch'))
  ball.style.transform = BALL_SPOT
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
  /** Where a player's line shows, in a bubble beside them. */
  said: HTMLElement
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
  // words (reduced motion), the 加赛 card, then 进了 or 扑出, and a player's line beside them. Screen readers hear the
  // step's sentence instead (the players' lines are for the eye: lib/playground/shootout.ts).
  const banner = el('p', 'pg-banner')
  const cue = el('p', 'pg-cue')
  const extra = el('div', 'pg-extra')
  extra.append(badge('加赛', { tone: 'num', size: 'lg' }), el('span', 'pg-extra-how', '五轮踢完还是平分，一轮一轮接着踢'))
  const said = el('div', 'pg-said')
  for (const n of [banner, cue, extra, said]) n.setAttribute('aria-hidden', 'true')
  const result = el('div', 'pg-result')
  field.append(svg, banner, cue, extra, said, result)
  root.append(board, field)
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
    said,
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

/* --- Where the players are as a step starts and as it ends (CSS transforms), each step going on from the last. --- */

/** The side shooting in a step: the kick's; the first kick's before it; the last kick's at the end. */
export const shootingSide = (frame: ShootoutFrame): AB => frame.shooter

/** Where the two are at the end of a kick: the one shooting into the ball, the keeper where he dived. */
const afterKick = (k: { shot: Side; dive: Side; goal: boolean }): Record<Speaker, string> => ({ shooter: SHOT, keeper: keeperEndTransform(k) })

/**
 * Where the one shooting in a step and its keeper are as the step starts (`start`) and as it ends (`end`). A step
 * starts where the one before it ended: the players coming on from the sides before the first kick; the first kick
 * where they came on to (their places); a later kick where the kick before left them (each player where they were:
 * when the sides change, the one to shoot was the keeper); the end where the last kick left them.
 */
export function framePoses(frame: ShootoutFrame, at: 'start' | 'end'): Record<Speaker, string> {
  if (frame.kind === 'start') return at === 'start' ? { shooter: poseTransform(COME_ON_AT.shooter), keeper: poseTransform(COME_ON_AT.keeper) } : { ...PLACES }
  if (frame.kind === 'end') return frame.lastKick ? afterKick(frame.lastKick) : { ...PLACES }
  if (at === 'end') return afterKick(frame.kick!)
  if (!frame.lastKick) return { ...PLACES }
  const before = afterKick(frame.lastKick)
  return frame.swap ? { shooter: before.keeper, keeper: before.shooter } : before
}

/** The phase in words, for reduced motion (the picture does not move then). */
export function cueText(frame: ShootoutFrame, phase: KickPhase): string {
  if (phase === 'walk') return frame.kind === 'start' ? '入场' : frame.swap ? '换边' : '就位'
  if (phase === 'ready') return frame.kind === 'start' ? '' : '准备'
  return { extra: '', runup: '助跑', shot: '射门', dive: '扑救', result: '' }[phase]
}

/**
 * Where a line's bubble points from, in the picture's units: just beside the avatar of the one saying it, where they
 * are then (`pose`, a step's places or its end). The one shooting has the empty grass on their left; the keeper, the
 * goal area under him, between the goal and the ball.
 */
export function lineAnchor(who: Speaker, pose: Pose): { x: number; y: number } {
  const r = AVATAR_R * (pose.scale ?? 1)
  return who === 'shooter' ? { x: pose.x - r - 3, y: pose.y } : { x: pose.x, y: pose.y + r + 2 }
}

/**
 * Puts `line` in a bubble beside the one saying it (as they stand at `pose`), or takes the bubble away: fading out
 * (`fade`, as the kick goes on) or at once (a new step).
 */
function showLine(s: Scene, line: SaidLine | null, pose: Pose | null, fade = false): void {
  if (!line || !line.text || !pose) {
    const b = s.said.querySelector<HTMLElement>('.ui-bubble')
    if (fade && b) b.dataset.gone = ''
    else {
      s.said.replaceChildren()
      s.said.removeAttribute('data-who')
    }
    return
  }
  const at = lineAnchor(line.who, pose)
  s.said.dataset.who = line.who
  s.said.style.setProperty('--pg-said-x', String(at.x))
  s.said.style.setProperty('--pg-said-y', String(at.y))
  // The keeper's bubble under him, pointing up; the shooter's on their left, pointing at them.
  s.said.replaceChildren(bubble({ as: 'div', point: line.who === 'keeper' ? 'up' : 'right', text: line.text, className: 'pg-bubble' }))
}

/** The words over the picture as the players get ready: the round, who shoots and who keeps. */
function bannerNode(m: PlaygroundMatch, frame: ShootoutFrame): DocumentFragment {
  const out = document.createDocumentFragment()
  // Before the first kick, who plays whom; the round and who shoots and who keeps are the first kick's to say.
  if (frame.kind === 'start') {
    out.append(el('span', 'pg-banner-round', '比赛开始'), el('span', 'pg-banner-dot', '·'), whoNode(m.a), el('span', 'pg-banner-role', '对'), whoNode(m.b))
    return out
  }
  const shooting = shootingSide(frame)
  const keeping: AB = shooting === 'a' ? 'b' : 'a'
  out.append(
    el('span', 'pg-banner-round', roundName(frame.round)),
    el('span', 'pg-banner-dot', '·'),
    whoNode(m[shooting]),
    el('span', 'pg-banner-role', '罚球'),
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
  // From the sixth round on, a 加赛 badge before the round's number; before the first kick, 比赛开始.
  const extraRound = frame.extra && frame.kind === 'kick'
  s.round.replaceChildren(document.createTextNode(frame.kind === 'end' ? '比赛结束' : frame.kind === 'start' ? '比赛开始' : kickRoundName(frame.round, { extra: false })))
  if (extraRound) s.round.prepend(badge('加赛', { tone: 'num', size: 'sm' }), ' ')
  s.board.toggleAttribute('data-extra', frame.extra)
  const kick = frame.kick
  // Who shoots now, and who keeps; nobody before the first kick or after the last.
  s.roleA.textContent = kick ? (kick.shooter === 'a' ? '罚球' : '守门') : ''
  s.roleB.textContent = kick ? (kick.shooter === 'b' ? '罚球' : '守门') : ''
  s.board.dataset.shooter = kick?.shooter ?? ''
  // Who stands where: the one shooting behind the ball (side A before the first kick, the last one's at the end), the
  // other in goal.
  const shooting = shootingSide(frame)
  dress(s.shooter, m[shooting])
  dress(s.keeper, m[shooting === 'a' ? 'b' : 'a'])
  s.banner.replaceChildren(frame.kind === 'end' ? '' : bannerNode(m, frame))
  s.root.dataset.step = frame.kind
  // The ball is put back on the spot (out of sight) only when the players walk to their places.
  s.root.toggleAttribute('data-walked', frame.phases.some((p) => p.phase === 'walk'))
  showLine(s, null, null)

  stop(s)
  const speed = ctx.speed && ctx.speed > 0 ? ctx.speed : 1
  setDurations(s, frame, speed)
  // The caption's words for what happens later in the kick follow the phases (the player's, not the probe's stage).
  const player = stage.parentElement?.classList.contains('ui-replay') ? stage.parentElement : null
  const svg = s.svg
  /** The kick's line when its result is in, beside the one saying it where they ended up. */
  const resultLine = () => {
    if (!kick || !frame.said) return
    const who = frame.said.result.who
    showLine(s, frame.said.result, who === 'shooter' ? SHOT_AT : keeperEnd(kick))
  }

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
    resultLine()
  }

  // Drawn at once, or nothing to play: the end of the step. With reduced motion the phases follow each other, nothing
  // moving.
  const play = !ctx.instant || (ctx.reducedMotion === true && ctx.jump === false)
  const moving = !ctx.instant
  const ms = durations(frame)
  const ease = (name: string, fallback: string) => getComputedStyle(s.root).getPropertyValue(name).trim() || fallback
  const easeOut = ease('--sfb-ease-out', 'ease-out')
  const easeInOut = ease('--sfb-ease-in-out', 'ease-in-out')

  /** Puts an avatar or the ball at `to`: moving there from where it is, when the step moves. */
  const move = (node: SVGElement, to: string, duration: number, easing: string) => {
    const from = node.style.transform || 'none'
    node.style.transform = to
    if (!moving || typeof node.animate !== 'function' || from === (to || 'none')) return
    const a = node.animate([{ transform: from }, { transform: to || 'none' }], { duration, easing })
    a.playbackRate = s.clock?.speed ?? speed
    if (s.clock && !s.clock.running) a.pause()
    s.moves.add(a)
    a.addEventListener('finish', () => s.moves.delete(a))
    // Cancelled when the step is left before it ends: not an error.
    a.finished?.catch(() => {})
  }
  const from = framePoses(frame, 'start')
  const placeAtStart = () => {
    s.shooter.style.transform = from.shooter
    s.keeper.style.transform = from.keeper
    s.ball.style.transform = BALL_SPOT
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
      move(s.shooter, PLACES.shooter, ms.walk, easeInOut)
      move(s.keeper, PLACES.keeper, ms.walk, easeInOut)
    } else if (phase === 'ready') {
      // A kick with no walk (the first) goes on from where the players stand; a line as they get ready.
      if (!frame.phases.some((p) => p.phase === 'walk')) placeAtStart()
      if (frame.said) showLine(s, frame.said.ready, frame.said.ready.who === 'shooter' ? SHOOTER_AT : KEEPER_AT)
    } else if (phase === 'runup') {
      showLine(s, null, null, true)
      move(s.shooter, RUN_UP, ms.runup, easeInOut)
    } else if (phase === 'shot' && kick) {
      move(s.shooter, SHOT, ms.fade, easeOut)
      move(s.ball, ballTransform(kick.shot, kick.dive, kick.goal), ms.flight, easeOut)
      svg.dataset.goal = String(kick.goal)
    } else if (phase === 'dive' && kick) move(s.keeper, keeperEndTransform(kick), ms.dive, easeOut)
    else if (phase === 'result') showResult(true)
  }

  if (!play || !frame.phases.length) {
    const end = framePoses(frame, 'end')
    s.shooter.style.transform = end.shooter
    s.keeper.style.transform = end.keeper
    const shot = kick ?? (frame.kind === 'end' ? frame.lastKick : null)
    s.ball.style.transform = shot ? ballTransform(shot.shot, shot.dive, shot.goal) : BALL_SPOT
    if (shot) svg.dataset.goal = String(shot.goal)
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
