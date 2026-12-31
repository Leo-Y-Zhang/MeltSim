/**
 * Pure rasteriser: grid state -> RGBA pixel buffer (one pixel per cell).
 * Shared by the browser canvas (via ImageData) and the headless PNG export,
 * so screenshots in the README are produced by exactly the code the demo
 * runs. Each cell is coloured by ITS OWN material (looked up through the
 * grid's per-cell material index), so multi-material scenes such as cheese
 * on toast render both palettes at once. The colour says how far a cell has
 * melted and nothing else: its fill is drawn as height (section.ts) and its
 * temperature has a view of its own (views.ts).
 */
import { liquidFraction } from '../core/enthalpy.ts'
import { MASS_EPS, cellMaterial, specificEnthalpy, type Grid } from '../core/grid.ts'

export const BG_COLOR: readonly [number, number, number] = [18, 20, 26]

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Render the grid into an RGBA buffer (allocated unless `out` is given). */
export function renderToRGBA(g: Grid, out?: Uint8ClampedArray): Uint8ClampedArray {
  const n = g.width * g.height
  const buf = out ?? new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) {
    const mass = g.mass[i]!
    let r = BG_COLOR[0]
    let gr = BG_COLOR[1]
    let b = BG_COLOR[2]
    if (mass > MASS_EPS) {
      const m = cellMaterial(g, i)
      const h = specificEnthalpy(g, i)
      const phi = liquidFraction(m, h)
      r = lerp(m.solidColor[0], m.meltColor[0], phi)
      gr = lerp(m.solidColor[1], m.meltColor[1], phi)
      b = lerp(m.solidColor[2], m.meltColor[2], phi)
    }
    buf[i * 4] = Math.round(r)
    buf[i * 4 + 1] = Math.round(gr)
    buf[i * 4 + 2] = Math.round(b)
    buf[i * 4 + 3] = 255
  }
  return buf
}
