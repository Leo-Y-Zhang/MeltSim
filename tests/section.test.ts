import { describe, expect, it } from 'vitest'
import { axisTop, heatingCurve } from '../src/charts/curve.ts'
import { createGrid, fillRect } from '../src/core/grid.ts'
import { MATERIALS } from '../src/core/materials.ts'
import { renderSection, surfaceHeights } from '../src/render/section.ts'

const wax = MATERIALS['wax']!
const toast = MATERIALS['toast']!
const PAPER = [255, 255, 255] as const
const INK = [0, 0, 0] as const
const FRONT = [255, 0, 0] as const
const S = 8

function draw(g: ReturnType<typeof createGrid>): (x: number, y: number) => number[] {
  const buf = renderSection(g, { scale: S, paper: PAPER, ink: INK, front: FRONT })
  return (x, y) => [...buf.slice((y * g.width * S + x) * 4, (y * g.width * S + x) * 4 + 3)]
}
const isFront = (c: number[]): boolean => c[0]! > 200 && c[1]! < 60 && c[2]! < 60
const dark = (c: number[]): boolean => c[0]! + c[1]! + c[2]! < 60

describe('surfaceHeights', () => {
  it('is the mass in the stack, and leaves out what is still falling', () => {
    const g = createGrid(3, 10, [wax])
    fillRect(g, wax, 0, 7, 3, 3, 20)
    g.mass[6 * 3] = 0.4 // a part-filled cell on top of column 0
    g.energy[6 * 3] = 0
    g.mass[2 * 3 + 1] = 1 // a drop in the air above column 1
    expect([...surfaceHeights(g)].map((h) => +h.toFixed(6))).toEqual([3.4, 3, 3])
  })
})

describe('renderSection', () => {
  it('draws a surface as high as the mass, not as high as the cells it touches', () => {
    const g = createGrid(6, 4, [wax])
    fillRect(g, wax, 0, 2, 6, 2, 100)
    for (let x = 0; x < 6; x++) {
      g.mass[1 * 6 + x] = 0.25
      g.energy[1 * 6 + x] = 0.25 * g.energy[2 * 6 + x]!
    }
    const at = draw(g)
    expect(at(24, 13)).toEqual([...PAPER]) // 2.25 cells high: the surface is at y = 14
    expect(dark(at(24, 14))).toBe(true)
  })

  it('hatches solid and leaves melt plain', () => {
    const shades = (T: number): number => {
      const g = createGrid(6, 6, [wax])
      fillRect(g, wax, 0, 0, 6, 6, T)
      const at = draw(g)
      const seen = new Set<string>()
      for (let x = 10; x < 38; x++) seen.add(at(x, 24).join())
      return seen.size
    }
    expect(shades(wax.Tsolidus - 10)).toBeGreaterThan(1)
    expect(shades(wax.Tliquidus + 10)).toBe(1)
  })

  it('hatches light on dark material, so the sign is never lost', () => {
    const g = createGrid(6, 6, [MATERIALS['chocolate']!])
    fillRect(g, MATERIALS['chocolate']!, 0, 0, 6, 6, 10)
    const at = draw(g)
    const sums = Array.from({ length: 28 }, (_, i) => at(10 + i, 24).reduce((a, c) => a + c, 0))
    const plain = MATERIALS['chocolate']!.solidColor.reduce((a, c) => a + c, 0)
    expect(Math.max(...sums)).toBeGreaterThan(plain + 60)
  })

  it('puts the melt front where half is melted', () => {
    const g = createGrid(6, 6, [wax])
    fillRect(g, wax, 0, 0, 6, 3, wax.Tliquidus + 5)
    fillRect(g, wax, 0, 3, 6, 3, wax.Tsolidus - 5)
    const at = draw(g)
    const rows = Array.from({ length: 48 }, (_, y) => y).filter((y) => isFront(at(24, y)))
    expect(rows.length).toBeGreaterThan(0)
    // Cell centres at y = 20 (liquid) and 28 (solid): half way is 24.
    expect(Math.abs(rows.reduce((a, y) => a + y + 0.5, 0) / rows.length - 24)).toBeLessThan(1)
  })

  it('draws no melt front between melt and a material that is merely solid', () => {
    const g = createGrid(6, 6, [wax, toast])
    fillRect(g, wax, 0, 0, 6, 3, wax.Tliquidus + 5)
    fillRect(g, toast, 0, 3, 6, 3, 20)
    const at = draw(g)
    for (let y = 0; y < 48; y++) expect(isFront(at(24, y)), `row ${y}`).toBe(false)
    expect(dark(at(24, 24))).toBe(true) // but a border
  })

  it('survives an empty grid and one that is full to the brim', () => {
    const g = createGrid(4, 4, [wax])
    expect(draw(g)(5, 5)).toEqual([...PAPER])
    fillRect(g, wax, 0, 0, 4, 4, 20)
    expect(draw(g)(16, 16)).not.toEqual([...PAPER])
  })
})

describe('heating curve', () => {
  it('has a step as wide as the melting heat', () => {
    const ice = MATERIALS['ice']!
    const c = heatingCurve(ice, -20, 100)
    expect(c.map((p) => p.T)).toEqual([-20, -0.5, 0.5, 100])
    expect(c[2]!.h - c[1]!.h).toBe(ice.latentHeat)
  })

  it('has an axis that always shows the liquid branch and the hottest cell', () => {
    for (const m of Object.values(MATERIALS).filter((x) => !x.substrate)) {
      for (const hot of [-10, m.Tliquidus, m.Tboil ?? 349]) {
        expect(axisTop(m, hot)).toBeGreaterThan(Math.max(hot, m.Tliquidus))
      }
    }
  })
})
