import { describe, expect, it } from 'vitest'
import { cellStates } from '../src/charts/curve.ts'
import { cellMaterial } from '../src/core/grid.ts'
import { temperatureFromEnthalpy } from '../src/core/enthalpy.ts'
import { Sim, type SimStats } from '../src/core/sim.ts'
import { BENCH, EXPERIMENTS, ownWatch } from '../src/scenario/experiments.ts'
import { scenarioFromQuery, scenarioToQuery, scenarioToSimConfig } from '../src/scenario/scenario.ts'

// The page says in plain words what each experiment shows. Here it has to.
function start(id: string): Sim {
  const e = EXPERIMENTS.find((x) => x.id === id)!
  return new Sim(scenarioToSimConfig(e.scenario, BENCH))
}
function runTo(sim: Sim, seconds: number, dt = 0.5): SimStats {
  while (sim.simTime < seconds - 1e-9) sim.step(dt)
  return sim.stats()
}
/** Mean temperature of the middle third of the bench, rows [y0, y1) from the top. */
function rowsMean(sim: Sim, y0: number, y1: number): number {
  const cells = cellStates(sim.grid, sim.cfg.material).filter((c) => {
    const y = Math.floor(c.i / BENCH.width)
    const x = c.i % BENCH.width
    return y >= y0 && y < y1 && x >= BENCH.width / 3 && x < (2 * BENCH.width) / 3
  })
  return cells.reduce((a, c) => a + c.T, 0) / cells.length
}

describe('the experiments keep the promises printed under them', () => {
  it('cheese on toast: hot on top, cold below, and the toast stays solid', () => {
    const sim = start('toast')
    const s = runTo(sim, 180)
    expect(s.meltedFraction).toBeGreaterThan(0.05)
    const bottomRow = BENCH.height - Math.round(BENCH.height * 0.2) - 1
    expect(rowsMean(sim, bottomRow, bottomRow + 1)).toBeLessThan(25)
    expect(s.maxT).toBeGreaterThan(100)
    const done = runTo(sim, 1200)
    expect(done.meltedFraction).toBeGreaterThan(0.4)
    const toast = sim.substrate!
    expect(cellStates(sim.grid, toast).every((c) => c.phi === 0)).toBe(true)
  }, 60_000)

  it('ice: many cells wait at 0 degrees, and water leaves only as steam at 100', () => {
    const sim = start('ice')
    const m0 = sim.stats().totalMass
    const s = runTo(sim, 200)
    const waiting = cellStates(sim.grid, sim.cfg.material).filter((c) => Math.abs(c.T) <= 0.5)
    expect(waiting.length).toBeGreaterThan(30)
    expect(s.maxT).toBeGreaterThan(99)
    expect(s.maxT).toBeLessThanOrEqual(100 + 1e-9)
    expect(s.totalMass).toBeLessThan(m0)
    expect(sim.ventedJoules).toBeGreaterThan(0)
  }, 60_000)

  it('gallium: the far side is within a degree of melting before a fifth has melted', () => {
    const sim = start('gallium')
    let s = sim.stats()
    while (s.minT < 29 && sim.simTime < 200) s = runTo(sim, sim.simTime + 5)
    expect(s.minT).toBeGreaterThanOrEqual(29)
    expect(s.meltedFraction).toBeGreaterThan(0)
    expect(s.meltedFraction).toBeLessThan(0.2)
  }, 60_000)

  it('solder: set at the steel, still liquid in the middle', () => {
    const sim = start('solder')
    let checked = false
    for (let t = 5; t <= 60 && !checked; t += 5) {
      runTo(sim, t, 0.05)
      const cells = cellStates(sim.grid, sim.cfg.material)
      const floorRow = BENCH.height - Math.round(BENCH.height * 0.1) - 1
      const at = (x: number, y: number): number =>
        cells.find((c) => c.i === y * BENCH.width + x)?.phi ?? -1
      if (at(60, floorRow - 12) < 0) continue
      checked = true
      expect(at(60, floorRow)).toBeLessThan(0.5)
      expect(at(60, floorRow - 12)).toBeGreaterThan(0.9)
    }
    expect(checked).toBe(true)
  }, 60_000)

  it('butter: the top is still cold when the bottom is hot', () => {
    const sim = start('butter')
    const s = runTo(sim, 240)
    expect(s.meltedFraction).toBeGreaterThan(0.1)
    expect(s.maxT).toBeGreaterThan(80)
    const topRow = BENCH.height - Math.round(BENCH.height * 0.4) + 3
    expect(rowsMean(sim, topRow, topRow + 3)).toBeLessThan(30)
  }, 60_000)

  it('no cell comes near the 350 degree cap at any moment, not even a thin film', () => {
    for (const e of EXPERIMENTS) {
      const sim = new Sim(scenarioToSimConfig(e.scenario, BENCH))
      let hottest = -Infinity
      while (sim.simTime < 60) hottest = Math.max(hottest, runTo(sim, sim.simTime + 0.25, 0.25).maxT)
      // Solder is poured at 300.
      expect(hottest, e.id).toBeLessThanOrEqual(e.id === 'solder' ? 300 : 200)
      expect(sim.refusedJoules / (sim.heaterJoules + 1), e.id).toBeLessThan(0.01)
    }
  }, 60_000)

  it('names no control that the scene hides', () => {
    const base = EXPERIMENTS[0]!.scenario
    expect(ownWatch(base)).toMatch(/drag the red heater/i)
    expect(ownWatch({ ...base, heaterSide: 'off' })).not.toMatch(/drag/i)
    expect(ownWatch({ ...base, preset: 'mould' })).not.toMatch(/heater/i)
  })

  it('each one survives the trip through a shared link', () => {
    for (const e of EXPERIMENTS) {
      expect(scenarioFromQuery(scenarioToQuery(e.scenario)), e.id).toEqual(e.scenario)
    }
  })

  it('a cell reads its temperature from the curve of its own material', () => {
    const sim = start('toast')
    runTo(sim, 60)
    for (const m of sim.grid.materials) {
      for (const c of cellStates(sim.grid, m)) {
        expect(cellMaterial(sim.grid, c.i)).toBe(m)
        expect(c.T).toBe(temperatureFromEnthalpy(m, c.h))
      }
    }
  })
})
