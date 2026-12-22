import { describe, expect, it } from 'vitest'
import { MATERIALS } from '../src/core/materials.ts'
import { enthalpyFromTemperature } from '../src/core/enthalpy.ts'
import { createGrid } from '../src/core/grid.ts'
import { isotherms, type IsoSegment } from '../src/render/views.ts'

const wax = MATERIALS['wax']!

/**
 * A single 2x2 block whose four corner temperatures are set explicitly, so the
 * marching-squares saddle branch (all four edges crossing) can be pinned down.
 * Corner args are clockwise from the top-left: TL, TR, BR, BL.
 */
function saddleGrid(tl: number, tr: number, br: number, bl: number): ReturnType<typeof createGrid> {
  const g = createGrid(2, 2, [wax])
  const set = (x: number, y: number, T: number): void => {
    const i = y * 2 + x
    g.mass[i] = 1
    g.energy[i] = enthalpyFromTemperature(wax, T)
  }
  set(0, 0, tl)
  set(1, 0, tr)
  set(1, 1, br)
  set(0, 1, bl)
  return g
}

describe('isotherms saddle resolution (four-crossing block)', () => {
  it('never separates the block centre from a corner on its own side of the level', () => {
    // The centre is the mean of the corners, 15. Whichever diagonal is hot, a
    // straight line from the centre to a corner must cross the drawn contour
    // exactly when the level lies between their two temperatures.
    const side = (s: IsoSegment, x: number, y: number): number =>
      Math.sign((s.x1 - s.x0) * (y - s.y0) - (s.y1 - s.y0) * (x - s.x0))
    const cases: [number, number, number, number][] = [
      [20, 10, 20, 10],
      [10, 20, 10, 20],
    ]
    for (const corners of cases) {
      for (const level of [13, 17]) {
        const segs = isotherms(saddleGrid(...corners), [level])
        expect(segs).toHaveLength(2)
        const at = [[0, 0], [1, 0], [1, 1], [0, 1]] as const
        corners.forEach((T, c) => {
          const cut = segs.some((s) => side(s, 0.5, 0.5) !== side(s, at[c]![0], at[c]![1]))
          expect({ corners, level, T, cut }).toEqual({ corners, level, T, cut: T >= level !== 15 >= level })
        })
      }
    }
  })

  it('centre >= level pairs top-right and bottom-left (isolating the low corners)', () => {
    // TL=BR=100, TR=BL=10 -> block-centre average 55 >= 50
    const segs = isotherms(saddleGrid(100, 10, 100, 10), [50])
    expect(segs).toHaveLength(2)
    // segment 0: top edge (y=0) to right edge (x=1)
    expect(segs[0]!.y0).toBe(0)
    expect(segs[0]!.x1).toBe(1)
    // segment 1: bottom edge (y=1) to left edge (x=0)
    expect(segs[1]!.y0).toBe(1)
    expect(segs[1]!.x1).toBe(0)
  })

  it('centre < level pairs the other diagonal (top-left and right-bottom)', () => {
    // TL=BR=90, TR=BL=0 -> block-centre average 45 < 50
    const segs = isotherms(saddleGrid(90, 0, 90, 0), [50])
    expect(segs).toHaveLength(2)
    // segment 0: top edge (y=0) to left edge (x=0)
    expect(segs[0]!.y0).toBe(0)
    expect(segs[0]!.x1).toBe(0)
    // segment 1: right edge (x=1) to bottom edge (y=1)
    expect(segs[1]!.x0).toBe(1)
    expect(segs[1]!.y1).toBe(1)
  })

  it('a non-saddle block (two crossings) yields a single segment', () => {
    // hot top row, cold bottom row -> one horizontal crossing, no saddle
    const segs = isotherms(saddleGrid(100, 100, 0, 0), [50])
    expect(segs).toHaveLength(1)
  })
})

/**
 * A corner temperature landing exactly ON the requested level is reachable, not
 * hypothetical: enthalpyFromTemperature/temperatureFromEnthalpy round-trip
 * exactly for whole degrees in the solid branch (20 -> -54600 J/kg -> 20 for
 * wax), and the boiling cap pins a cell at exactly its boiling point. The
 * contour through such a block must not disappear.
 */
describe('isotherms with a corner exactly on the level', () => {
  // TL sits exactly on the level, BL below it, TR and BR above: the contour
  // runs from the TL corner down to the middle of the bottom edge.
  const level = 20

  it('emits the crossing segment when a corner equals the level exactly', () => {
    const segs = isotherms(saddleGrid(20, 40, 40, 0), [level])
    expect(segs).toHaveLength(1)
    const s = segs[0]!
    // one endpoint is the top-left corner, the other the bottom-edge midpoint
    const ends = [
      [s.x0, s.y0],
      [s.x1, s.y1],
    ].sort((a, b) => a[1]! - b[1]!)
    expect(ends[0]).toEqual([0, 0])
    expect(ends[1]).toEqual([0.5, 1])
  })

  it('is not sensitive to an infinitesimal nudge of that corner', () => {
    // Perturbing the corner off the level either way already produced one
    // segment; sitting exactly on it must not be the odd case out.
    expect(isotherms(saddleGrid(20 - 1e-3, 40, 40, 0), [level])).toHaveLength(1)
    expect(isotherms(saddleGrid(20 + 1e-3, 40, 40, 0), [level])).toHaveLength(1)
  })
})
