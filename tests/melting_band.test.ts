import { describe, expect, it } from 'vitest'
import { selectableMaterials } from '../src/core/materials.ts'

// The melting heat is spread over the band [Ts, Tl] and the heat that merely
// warms the material is folded into it. So a band that takes less heat per
// degree than the plain solid is not a slow melt but a shortcut: the
// temperature would climb faster while melting than before it.
describe('melting takes more heat per degree than warming', () => {
  for (const m of selectableMaterials()) {
    it(m.id, () => {
      const perDegree = m.latentHeat / (m.Tliquidus - m.Tsolidus)
      expect(perDegree).toBeGreaterThan(1.2 * Math.max(m.cSolid, m.cLiquid))
    })
  }
})
