import { describe, expect, it } from 'vitest'
import { MATERIALS } from '../src/core/materials.ts'
import { enthalpyFromTemperature, temperatureFromEnthalpy } from '../src/core/enthalpy.ts'
import { MASS_EPS, createGrid, fillRect, idx, specificEnthalpy, totalJoules } from '../src/core/grid.ts'
import { diffuse, stableDt } from '../src/core/heat.ts'
import { Sim, type SimConfig } from '../src/core/sim.ts'
import { BENCH, EXPERIMENTS } from '../src/scenario/experiments.ts'
import { scenarioToSimConfig } from '../src/scenario/scenario.ts'

/**
 * Energy budget checked against the boundary fluxes computed INDEPENDENTLY of
 * the simulator's own ledger (which sums whatever each step added, so it
 * closes by construction). Here the expected energy change is derived from the
 * physical inputs alone: flux x face length x time for the heater, Newton's
 * law of cooling for the ambient exchange, and a textbook calorimetry balance
 * for latent heat. These catch unit slips (W vs kW, per-area vs per-cell) and
 * any latent heat lost or double counted as a cell crosses the melting band.
 */

const DX = 0.01

function config(overrides: Partial<SimConfig>): SimConfig {
  return {
    width: 24,
    height: 16,
    material: MATERIALS['wax']!,
    dx: DX,
    Tambient: 20,
    initialT: 20,
    hAmbient: 0,
    heater: { x0: 0, x1: 0, side: 'bottom', power: 0, on: false },
    flowRate: 0.25,
    preset: 'slab',
    ...overrides,
  }
}

describe('energy budget vs independently integrated boundary fluxes', () => {
  it('heater: stored energy rises by flux x heated length x time, through melting', () => {
    // Full-width bottom heater under a wax slab, no ambient loss. The slab
    // bottom row melts (latent plateau crossed mid-run) but stays far below
    // the T_MAX clamp, so every watt must land in the grid.
    const power = 5000 // W/m^2
    const sim = new Sim(
      config({ heater: { x0: 0, x1: 24, side: 'bottom', power, on: true } }),
    )
    const e0 = totalJoules(sim.grid, DX)
    const t = 1200
    for (let s = 0; s < t / 15; s++) sim.step(15)
    const expected = power * (24 * DX) * t // J per metre of depth
    const gained = totalJoules(sim.grid, DX) - e0
    expect(gained / expected).toBeCloseTo(1, 12)
    expect(sim.heaterJoules / expected).toBeCloseTo(1, 12)
    expect(sim.stats().meltedFraction).toBeGreaterThan(0) // crossed the plateau
    expect(sim.stats().maxT).toBeLessThan(200)
  })

  it('ambient: a high-conductivity block cools by Newton\'s law (lumped body)', () => {
    // Gallium block (k = 33 W/mK, cell Biot number ~ 4e-3) warming from 0 degC
    // toward a 20 degC room: lumped capacitance holds, so
    //   T(t) = Ta + (T0 - Ta) exp(-h P t / (rho c A))
    // with P the exposed perimeter (every face of the block, the floor
    // included, exchanges with ambient) and A its cross-section. It stays
    // below gallium's 29.5 degC solidus, so c is the solid value throughout.
    const ga = MATERIALS['gallium']!
    const hAmb = 12
    const sim = new Sim(
      config({ material: ga, preset: 'block', Tambient: 20, initialT: 0, hAmbient: hAmb }),
    )
    let cells = 0
    let perimeterFaces = 0
    const { width, height } = sim.cfg
    const full = (x: number, y: number): boolean =>
      x >= 0 && x < width && y >= 0 && y < height && sim.grid.mass[idx(sim.grid, x, y)]! > 0
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!full(x, y)) continue
        cells++
        for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          if (!full(x + ox, y + oy)) perimeterFaces++
        }
      }
    }
    expect(cells).toBe(72) // 12 x 6 block
    const A = cells * DX * DX
    const P = perimeterFaces * DX
    const e0 = totalJoules(sim.grid, DX)
    const t = 3600
    for (let s = 0; s < t / 10; s++) sim.step(10)
    const rate = (hAmb * P) / (ga.rho * ga.cSolid * A)
    const Tlumped = 20 + (0 - 20) * Math.exp(-rate * t)
    const gainedLumped = ga.rho * ga.cSolid * A * (Tlumped - 0)
    const gained = totalJoules(sim.grid, DX) - e0
    expect(Math.abs(gained - gainedLumped) / gainedLumped).toBeLessThan(0.01)
    expect(Math.abs(sim.ambientJoules - gainedLumped) / gainedLumped).toBeLessThan(0.01)
    // the block is (nearly) isothermal, as the lumped model assumes
    const st = sim.stats()
    expect(st.maxT - st.minT).toBeLessThan(0.2)
    expect(Math.abs(st.maxT - Tlumped)).toBeLessThan(0.2)
  })

  it('latent heat: hot water on ice settles at the calorimetry temperature', () => {
    // One cell of water at 95 degC against one of ice at -10 degC, insulated.
    // The ice must absorb its full latent heat as it crosses the melting band
    // (partly within single conduction steps); neither losing nor double
    // counting it lands both cells at the textbook balance
    //   c_s (0 - -10) + L + c_l (Tf - 0) = c_l (95 - Tf)
    //   => Tf = (95 c_l - 10 c_s - L) / (2 c_l) = 5.10 degC,
    // up to the model's +-0.5 degC mushy band around 0 degC.
    const ice = MATERIALS['ice']!
    const g = createGrid(2, 1, [ice])
    fillRect(g, ice, 0, 0, 1, 1, 95)
    fillRect(g, ice, 1, 0, 1, 1, -10)
    const e0 = totalJoules(g, DX)
    const dt = stableDt(ice, DX)
    for (let s = 0; s < 4000; s++) diffuse(g, DX, dt)
    const Ta = temperatureFromEnthalpy(ice, specificEnthalpy(g, 0))
    const Tb = temperatureFromEnthalpy(ice, specificEnthalpy(g, 1))
    expect(Math.abs(Ta - Tb)).toBeLessThan(1e-6)
    expect(totalJoules(g, DX)).toBeCloseTo(e0, 6)
    const Tf = (95 * ice.cLiquid - 10 * ice.cSolid - ice.latentHeat) / (2 * ice.cLiquid)
    expect(Tf).toBeCloseTo(5.1, 2)
    const band = ice.Tliquidus - ice.Tsolidus
    expect(Math.abs(Ta - Tf)).toBeLessThan(band)
    // and exactly the model's own equilibrium: the mean of the two enthalpies
    const hMean =
      (enthalpyFromTemperature(ice, 95) + enthalpyFromTemperature(ice, -10)) / 2
    expect(Ta).toBeCloseTo(temperatureFromEnthalpy(ice, hMean), 6)
  })
})

/**
 * The same budget on the experiments of the page, where melt slumps and most
 * cells under the heater are only part full. What must arrive is counted here,
 * column by column: flux x width of every heated column that holds material x
 * time. Steps of 0.1 s are one conduction step long, and the melt moves after
 * it, so the count before each step is the count during it.
 */
describe('the heater delivers what it is set to, on the experiments of the page', () => {
  function run(id: string, seconds: number): { sim: Sim; set: number; over: number } {
    const e = EXPERIMENTS.find((x) => x.id === id)!
    const sim = new Sim(scenarioToSimConfig(e.scenario, BENCH))
    const { x0, x1, power } = sim.cfg.heater
    expect(stableDt(sim.grid.materials, BENCH.dx, sim.cfg.hAmbient)).toBeGreaterThan(0.1)
    const steps = Math.round(seconds / 0.1)
    let columns = 0
    for (let s = 0; s < steps; s++) {
      for (let x = x0; x < x1; x++) {
        let y = 0
        while (y < BENCH.height && sim.grid.mass[idx(sim.grid, x, y)]! <= MASS_EPS) y++
        if (y < BENCH.height) columns++
      }
      sim.step(0.1)
    }
    const joules = power * BENCH.dx * 0.1
    return { sim, set: joules * (x1 - x0) * steps, over: joules * columns }
  }

  it('cheese on toast: flux x length x time, for twenty minutes', () => {
    const toast = EXPERIMENTS.find((x) => x.id === 'toast')!
    const sim = new Sim(scenarioToSimConfig(toast.scenario, BENCH))
    while (sim.simTime < 1200 - 1e-9) sim.step(0.5)
    // 72 columns of 1 mm, and the toast lies under every one of them.
    const set = toast.scenario.powerKw * 1000 * 0.072 * 1200
    expect(sim.heaterJoules / set).toBeCloseTo(1, 9)
  }, 60_000)

  it('butter and ice: flux x length that material covers x time', () => {
    for (const [id, seconds] of [['butter', 600], ['ice', 360]] as const) {
      const { sim, set, over } = run(id, seconds)
      expect(over, id).toBeLessThan(set) // some of the plate is bare
      expect(sim.heaterJoules / over, id).toBeGreaterThan(0.998)
      // What did not arrive is booked, to the last joule, under its reason.
      expect(sim.bareJoules / (set - over), id).toBeCloseTo(1, 9)
      expect((sim.heaterJoules + sim.refusedJoules) / over, id).toBeCloseTo(1, 9)
    }
  }, 60_000)

  it('the 350 degree cap holds, and what it refuses is booked', () => {
    const sim = new Sim(
      config({ heater: { x0: 0, x1: 24, side: 'top', power: 60_000, on: true } }),
    )
    const e0 = totalJoules(sim.grid, DX)
    for (let s = 0; s < 240; s++) sim.step(15)
    const set = 60_000 * 24 * DX * 3600
    expect(sim.stats().maxT).toBeLessThanOrEqual(350 + 1e-9)
    expect(sim.refusedJoules / set).toBeGreaterThan(0.1)
    expect((sim.heaterJoules + sim.refusedJoules) / set).toBeCloseTo(1, 9)
    expect((totalJoules(sim.grid, DX) - e0) / sim.heaterJoules).toBeCloseTo(1, 9)
  })

  it('at the 350 degree cap the air takes no more than Newton says at 350', () => {
    // A level layer that floats alone, under a grill far too strong for it, so
    // h x surface x (350 - air) is the most the air can take. The exchange
    // used to be taken before the cap, at a temperature no cell ever had.
    const seconds = 5
    for (const id of ['wax', 'butter', 'solder']) {
      for (const fill of [1, 0.05, 0.01]) {
        const sim = new Sim(config({
          material: MATERIALS[id]!, hAmbient: 12, initialT: 349.999,
          heater: { x0: 0, x1: 24, side: 'top', power: 60_000, on: true },
        }))
        const { mass, energy } = sim.grid
        const row = Math.floor(mass.lastIndexOf(1) / 24)
        for (let i = 0; i < mass.length; i++) {
          const keep = Math.floor(i / 24) === row ? fill : 0
          mass[i] = mass[i]! * keep
          energy[i] = energy[i]! * keep
        }
        const e0 = totalJoules(sim.grid, DX)
        sim.step(seconds)
        const at = `${id}, fill ${fill}`
        const most = 12 * (2 * 24 + 2 * fill) * DX * seconds * (350 - 20)
        const set = 60_000 * 24 * DX * seconds
        expect(-sim.ambientJoules / most, at).toBeLessThan(1 + 1e-9)
        expect(-sim.ambientJoules / most, at).toBeGreaterThan(0.99)
        expect(sim.refusedJoules / set, at).toBeGreaterThan(0.5)
        expect((sim.heaterJoules + sim.refusedJoules) / set, at).toBeCloseTo(1, 9)
        const found = totalJoules(sim.grid, DX) - e0
        expect((sim.heaterJoules + sim.ambientJoules - found) / set, at).toBeCloseTo(0, 9)
      }
    }
  })

  it('a cell already past the cap gets nothing from the heater and still cools', () => {
    const sim = new Sim(config({
      hAmbient: 12, initialT: 380, heater: { x0: 0, x1: 24, side: 'top', power: 1000, on: true },
    }))
    sim.step(0.01)
    expect(sim.heaterJoules).toBe(0)
    expect(sim.refusedJoules / (1000 * 24 * DX * 0.01)).toBeCloseTo(1, 9)
    expect(sim.ambientJoules).toBeLessThan(0)
  })

  it('the air takes what Newton says from the whole surface, melt or not', () => {
    // h x open surface x (air - T), counted here before every step. A film too
    // thin for a cell of its own used to shield the surface under it: 0.24.
    const sim = new Sim(scenarioToSimConfig(EXPERIMENTS.find((x) => x.id === 'toast')!.scenario, BENCH))
    const { hAmbient, Tambient } = sim.cfg
    const { width, height } = BENCH
    const fill = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= width || y >= height ? 0 : sim.grid.mass[y * width + x]!
    let expected = 0
    for (let s = 0; s < 4800; s++) {
      for (let x = 0; x < width; x++) {
        for (let y = 0; y < height; y++) {
          const m = fill(x, y)
          if (m <= MASS_EPS) continue
          const i = y * width + x
          const faces =
            (fill(x, y - 1) <= MASS_EPS ? 1 : 0) + (fill(x, y + 1) <= MASS_EPS ? 1 : 0) +
            Math.max(0, m - fill(x - 1, y)) + Math.max(0, m - fill(x + 1, y))
          if (faces === 0) continue
          const T = temperatureFromEnthalpy(sim.grid.materials[sim.grid.matIndex[i]!]!, specificEnthalpy(sim.grid, i))
          expected += hAmbient * faces * BENCH.dx * 0.1 * (Tambient - T)
        }
      }
      sim.step(0.1)
    }
    expect(sim.ambientJoules / expected).toBeGreaterThan(0.9)
    expect(sim.ambientJoules / expected).toBeLessThan(1.1)
  }, 60_000)
})
