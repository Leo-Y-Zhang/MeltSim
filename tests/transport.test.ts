import { describe, expect, it } from 'vitest'
import { Transport } from '../src/ui/transport.ts'

describe('run, pause and wind forward', () => {
  it('starts by itself, unless the visitor asked for less motion', () => {
    expect(new Transport(undefined, false).running).toBe(true)
    expect(new Transport(undefined, true).running).toBe(false)
  })

  it('a link runs with autorun and stands still without', () => {
    expect(new Transport({ autorun: true }, false).running).toBe(true)
    expect(new Transport({}, false).running).toBe(false)
  })

  it('no link moves anything for a visitor who asked for less motion', () => {
    for (const link of [{ autorun: true }, { warp: 600 }, { warp: 600, autorun: true }]) {
      expect(new Transport(link, true).running).toBe(false)
    }
  })

  it('pause holds the winding, run goes on with it', () => {
    const t = new Transport({ warp: 600, autorun: true }, false)
    expect(t.winding).toBe(true)
    t.wound(100)
    t.running = false
    expect(t.winding).toBe(false)
    expect(t.toWind).toBe(500)
    t.running = true
    expect(t.winding).toBe(true)
  })

  it('after winding it runs on with autorun and stops without', () => {
    for (const autorun of [true, false]) {
      const t = new Transport({ warp: 5, autorun }, false)
      t.wound(5 - 1e-10) // sums of steps miss by a rounding error
      expect(t.toWind).toBe(0)
      expect(t.winding).toBe(false)
      expect(t.running).toBe(autorun)
    }
  })
})
