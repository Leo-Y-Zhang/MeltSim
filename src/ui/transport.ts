/**
 * Whether the bench runs, stands still, or winds forward to the moment a link
 * asks for. Winding is running too: Pause holds it, and nothing moves by itself
 * for a visitor who asked for less motion.
 */
export class Transport {
  running: boolean
  /** Simulated seconds still to be wound forward. */
  toWind: number
  /** What `running` becomes when the winding is done. */
  private readonly after: boolean

  constructor(link: { warp?: number; autorun?: boolean } | undefined, lessMotion: boolean) {
    this.toWind = link?.warp ?? 0
    this.after = link === undefined || link.autorun === true
    this.running = !lessMotion && (this.after || this.toWind > 0)
  }

  get winding(): boolean {
    return this.running && this.toWind > 0
  }

  /** Winding got `seconds` further. */
  wound(seconds: number): void {
    this.toWind -= seconds
    if (this.toWind > 1e-6) return
    this.toWind = 0
    this.running = this.after
  }
}
