/**
 * The picture of the bench, drawn as a section drawing: the material is cut
 * open and seen from the side.
 *
 *  - Solid is hatched at 45 degrees, the draughtsman's sign for a cut solid.
 *    Melt has no hatching. So phase can be read without relying on colour.
 *  - The surface of a column is as high as the mass in it. The flow rule lets
 *    nothing hang in the air, so a column is one stack and its fill is its
 *    height; a cell that is a third full is drawn a third as high.
 *  - A strong line marks the melt front (half melted), another the outline and
 *    the border between two materials.
 *
 * Pure: grid in, RGBA pixels out, `scale` pixels to the cell. The bench and the
 * pictures in the README are drawn by this function.
 */
import { liquidFraction } from '../core/enthalpy.ts'
import { MASS_EPS, cellMaterial, specificEnthalpy, type Grid } from '../core/grid.ts'
import { renderField, type FieldOptions, type ViewMode } from './views.ts'

export type RGB = readonly [number, number, number]

export interface SectionOptions {
  scale: number
  view?: ViewMode
  /** Range of the temperature colours, degC. */
  range?: Pick<FieldOptions, 'tMin' | 'tMax'>
  paper?: RGB
  ink?: RGB
  front?: RGB
  out?: Uint8ClampedArray
}

/** Neighbouring columns further apart than this (cells) are drawn as a step. */
const STEP = 7
const HATCH_CELLS = 1.75
const HATCH_ALPHA = 0.34

/**
 * Height of the stack in every column, in cells from the floor. Mass in free
 * fall above the stack (a pour, rubble) is not part of it.
 */
export function surfaceHeights(g: Grid): Float64Array {
  const out = new Float64Array(g.width)
  for (let x = 0; x < g.width; x++) {
    let h = 0
    for (let y = g.height - 1; y >= 0; y--) {
      const m = g.mass[y * g.width + x]!
      h += m > MASS_EPS ? Math.min(1, m) : 0
      if (m < 0.5) break
    }
    out[x] = h
  }
  return out
}

export function renderSection(g: Grid, opts: SectionOptions): Uint8ClampedArray {
  const S = opts.scale
  const W = g.width * S
  const H = g.height * S
  const paper = opts.paper ?? [255, 250, 235]
  const ink = opts.ink ?? [43, 26, 18]
  const front = opts.front ?? [178, 34, 24]
  const out = opts.out ?? new Uint8ClampedArray(W * H * 4)
  const blank = new Uint8ClampedArray([paper[0], paper[1], paper[2], 255])
  new Uint32Array(out.buffer, out.byteOffset, W * H).fill(new Uint32Array(blank.buffer)[0]!)

  const n = g.width * g.height
  const colour = renderField(g, opts.view ?? 'material', opts.range)
  const phi = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    if (g.mass[i]! > MASS_EPS) phi[i] = liquidFraction(cellMaterial(g, i), specificEnthalpy(g, i))
  }
  const stack = surfaceHeights(g)

  // Surface of every pixel column, in pixels from the top.
  const top = new Float64Array(W)
  for (let px = 0; px < W; px++) {
    const u = (px + 0.5) / S - 0.5
    const a = Math.floor(u)
    const f = u - a
    const ha = stack[Math.max(0, a)]!
    const hb = stack[Math.min(g.width - 1, a + 1)]!
    const h = Math.abs(ha - hb) <= STEP ? ha + (hb - ha) * f : f < 0.5 ? ha : hb
    top[px] = H - h * S
  }

  const line = Math.max(1, Math.round(S / 4))
  const period = HATCH_CELLS * S
  const put = (px: number, py: number, r: number, gr: number, b: number, alpha: number): void => {
    const d = (py * W + px) * 4
    out[d] = out[d]! + (r - out[d]!) * alpha
    out[d + 1] = out[d + 1]! + (gr - out[d + 1]!) * alpha
    out[d + 2] = out[d + 2]! + (b - out[d + 2]!) * alpha
  }
  const p = [0, 0, 0, 0]

  for (let px = 0; px < W; px++) {
    const t = top[px]!
    if (t >= H - 0.05) continue
    const u = (px + 0.5) / S - 0.5
    const x0 = Math.floor(u)
    const fx = u - x0
    const near = Math.min(g.width - 1, Math.floor(px / S))
    // The lowest surface within a line's width: above it, a side wall shows.
    let side = t
    for (let k = 1; k <= line; k++) {
      side = Math.max(side, px >= k ? top[px - k]! : t, px + k < W ? top[px + k]! : t)
    }
    if (side - t <= 2 * S) side = t
    // First cell of this column that holds something, for pixels just outside it.
    let first = Math.max(0, Math.floor(t / S))
    while (first < g.height - 1 && g.mass[first * g.width + near]! <= MASS_EPS) first++
    for (let py = Math.max(0, Math.floor(t)); py < H; py++) {
      const v = (py + 0.5) / S - 0.5
      const y0 = Math.floor(v)
      const fy = v - y0
      const row = Math.floor(py / S) * g.width
      const ref = Math.max(first * g.width, row) + near
      if (g.mass[ref]! <= MASS_EPS) continue
      const mat = g.matIndex[ref]!
      // Bilinear over the cells of the same material; for any other cell the
      // reference cell stands in, so nothing bleeds in from outside.
      let r = 0
      let gr = 0
      let b = 0
      for (let c = 0; c < 4; c++) {
        const cx = x0 + (c & 1)
        const cy = y0 + (c >> 1)
        let i = cy * g.width + cx
        const outside = cx < 0 || cy < 0 || cx >= g.width || cy >= g.height
        if (outside || g.mass[i]! <= MASS_EPS || g.matIndex[i] !== mat) i = ref
        const w = (c & 1 ? fx : 1 - fx) * (c >> 1 ? fy : 1 - fy)
        r += w * colour[i * 4]!
        gr += w * colour[i * 4 + 1]!
        b += w * colour[i * 4 + 2]!
        p[c] = phi[i]!
      }
      const p00 = p[0]!
      const p10 = p[1]!
      const p01 = p[2]!
      const p11 = p[3]!
      const melted = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy
      put(px, py, r, gr, b, Math.min(1, py + 1 - t))
      if (melted < 0.5) {
        const d = Math.abs(((px + py) % period) - period / 2)
        // Dark lines on light material, light lines on dark, in either theme.
        const shade = r + gr + b > 330 ? 20 : 235
        if (d < 1) put(px, py, shade, shade, shade, HATCH_ALPHA * (1 - d))
      }
      // Distance to the half-melted line, in pixels: value over slope.
      const gx = (p10 - p00) * (1 - fy) + (p11 - p01) * fy
      const gy = (p01 - p00) * (1 - fx) + (p11 - p10) * fx
      const slope = Math.hypot(gx, gy) / S
      if (slope > 1e-3 / S) {
        const alpha = line * 0.6 + 0.5 - Math.abs(melted - 0.5) / slope
        if (alpha > 0) put(px, py, front[0], front[1], front[2], Math.min(1, alpha))
      }
      const other = (i: number): boolean => g.mass[i]! > MASS_EPS && g.matIndex[i] !== mat
      const border =
        (py >= line && other(Math.floor((py - line) / S) * g.width + near)) ||
        other(row + Math.max(0, Math.floor((px - line) / S))) ||
        other(row + Math.min(g.width - 1, Math.floor((px + line) / S)))
      const edge = py - t < line ? Math.min(1, py + 1 - t) : py < side || border ? 1 : 0
      if (edge > 0) put(px, py, ink[0], ink[1], ink[2], edge)
    }
  }

  // Mass in free fall is a curtain, as dense as the cells are full.
  for (let x = 0; x < g.width; x++) {
    for (let y = 0; y < g.height - Math.ceil(stack[x]!); y++) {
      const i = y * g.width + x
      const m = g.mass[i]!
      // A film creeping over the edge of the stack is not falling.
      if (m <= 0.02 || (m < 0.5 && y >= g.height - Math.ceil(stack[x]!) - 2)) continue
      for (let k = 0; k < S * S; k++) {
        put(x * S + (k % S), y * S + Math.floor(k / S), colour[i * 4]!, colour[i * 4 + 1]!, colour[i * 4 + 2]!, Math.min(1, 0.3 + m))
      }
    }
  }
  return out
}
