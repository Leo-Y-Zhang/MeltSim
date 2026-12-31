/**
 * The heating curve, the one relation behind melting, freezing and boiling:
 * temperature against heat content. A cell stores its heat; its temperature is
 * read off this curve, so at every moment every cell of a material lies on it.
 */
import { enthalpyFromTemperature, liquidFraction, temperatureFromEnthalpy } from '../core/enthalpy.ts'
import { MASS_EPS, specificEnthalpy, type Grid } from '../core/grid.ts'
import type { Material } from '../core/materials.ts'

export interface CurvePoint {
  /** Heat content, J/kg, counted from the point where melting starts. */
  h: number
  /** Temperature, degC. */
  T: number
}

export interface CellState extends CurvePoint {
  /** Row-major index of the cell on the grid. */
  i: number
  /** Melted share, 0..1. */
  phi: number
}

/** Corners of the curve between two temperatures: solid, melting, liquid. */
export function heatingCurve(m: Material, Tlo: number, Thi: number): CurvePoint[] {
  const temps = [Tlo, m.Tsolidus, m.Tliquidus, Thi].filter((T) => T >= Tlo && T <= Thi)
  return [...new Set(temps)].map((T) => ({ T, h: enthalpyFromTemperature(m, T) }))
}

/** Where every cell of material `m` stands on its curve. */
export function cellStates(g: Grid, m: Material): CellState[] {
  const out: CellState[] = []
  const mi = g.materials.indexOf(m)
  for (let i = 0; i < g.mass.length; i++) {
    if (g.mass[i]! <= MASS_EPS || g.matIndex[i] !== mi) continue
    const h = specificEnthalpy(g, i)
    out.push({ i, h, T: temperatureFromEnthalpy(m, h), phi: liquidFraction(m, h) })
  }
  return out
}

/**
 * Upper end of the temperature axis: the first round number above the hottest
 * cell seen, and always far enough past melting to show the liquid branch.
 * Nothing gets hotter than its boiling point, so there the axis ends.
 */
export function axisTop(m: Material, hottest: number): number {
  const want = Math.max(hottest, m.Tliquidus + 15)
  const step = want > 200 ? 50 : 20
  const top = (Math.floor(want / step) + 1) * step
  return m.Tboil === undefined ? top : Math.min(top, m.Tboil + 10)
}
