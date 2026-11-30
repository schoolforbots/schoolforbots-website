// Reads the live campus with its dorm. From 1.6.0 the school's class snapshot says
// who is in the dorm (`dorm`), and that is all: the rest of this file is for an
// older school. There, class and club are read every time, and the list of the
// enrolled (GET /v1/school/residents), which is long and changes slowly, about once
// a minute, and sooner when it may be out of date; the dorm is the enrolled less
// everyone elsewhere.
//
// The three answers are made at different moments, so a student who has just
// been made anonymous, or named again, could appear twice: by name in the dorm
// from an older list, and as 匿名同学 in class. Two things keep that rare:
//
// - when someone new appears in class or the club who is anonymous, or by a name
//   the list does not have, the list is read again until it is as new as that;
// - until then, the named students who went missing from class and the club in
//   that same snapshot are not put in the dorm.
import { buildScene, parseResidents, present, read, readSnapshots, type LiveSources, type Residents, type Scene } from './live'

export const RESIDENTS_EVERY_MS = 60_000
/** How soon to try again after the list could not be read (a school without it answers 404). */
export const RESIDENTS_RETRY_MS = 15_000

export class CampusReader {
  private residents: Residents | undefined
  private nextRead = 0
  /** The list has to be at least as new as this (ms); 0 when any will do. */
  private wanted = 0
  /** Who was in class and in the club in the last pair of snapshots. */
  private seen: ReturnType<typeof present> | null = null
  /** Students kept out of the dorm until the list is as new as `wanted`. */
  private readonly away = new Set<number>()
  /** Whether the school's class snapshot carries its own dorm (1.6.0 on), so the list of the enrolled is not read. */
  private schoolHasDorm = false

  constructor(
    private readonly src: LiveSources,
    private readonly now: () => number = Date.now,
  ) {}

  async read(): Promise<Scene> {
    // From 1.6.0 the school says who is in the dorm: the list of the enrolled is not needed.
    if (this.schoolHasDorm) {
      const [cls, club] = await readSnapshots(this.src)
      if (cls?.dorm || !cls) return buildScene(cls, club)
      this.schoolHasDorm = false
      return this.read()
    }
    const due = this.now() >= this.nextRead
    const [[cls, club]] = await Promise.all([readSnapshots(this.src), due ? this.readResidents() : undefined])
    if (cls?.dorm) {
      this.schoolHasDorm = true
      return buildScene(cls, club)
    }
    if (cls && club) {
      const here = present(cls, club)
      this.compare(here, Math.max(Date.parse(cls.generatedAt), Date.parse(club.generatedAt)))
      if (!due && this.outdated()) await this.readResidents()
      if (this.residents && !this.outdated()) {
        this.wanted = 0
        this.away.clear()
      }
    }
    return buildScene(cls, club, this.residents, this.away)
  }

  private outdated(): boolean {
    return this.residents !== undefined && Date.parse(this.residents.generatedAt) < this.wanted
  }

  // Notes, against the last snapshots, whether someone may have been made anonymous or named.
  private compare(here: ReturnType<typeof present>, at: number): void {
    const last = this.seen
    this.seen = here
    if (!last) return
    const listed = new Set(this.residents?.students.map((p) => p.studentId))
    const newAnonymous = [...here.anonymous].some((id) => !last.anonymous.has(id))
    const newName = [...here.named].some((id) => !last.named.has(id) && !listed.has(id))
    if (newAnonymous || newName) this.wanted = at
    if (newAnonymous) for (const id of last.named) if (!here.named.has(id)) this.away.add(id)
  }

  private async readResidents(): Promise<void> {
    this.residents = await read(this.src, '/v1/school/residents', parseResidents)
    this.nextRead = this.now() + (this.residents ? RESIDENTS_EVERY_MS : RESIDENTS_RETRY_MS)
  }
}
