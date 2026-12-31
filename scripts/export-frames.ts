/**
 * Headless demo export: runs the experiments of the page and writes PNG
 * frame strips and the animation to docs/media/. Run with: node scripts/export-frames.ts
 * (Node 23.6+ executes TypeScript directly via type stripping.)
 */
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { Sim } from '../src/core/sim.ts'
import { renderSection } from '../src/render/section.ts'
import type { ViewMode } from '../src/render/views.ts'
import { BENCH, EXPERIMENTS } from '../src/scenario/experiments.ts'
import { scenarioToSimConfig } from '../src/scenario/scenario.ts'
import { encodePng } from '../src/png/png.ts'
import { encodeGif } from '../src/gif/gif.ts'

const SCALE = 5
const GAP = 10
const W = BENCH.width * SCALE
const H = BENCH.height * SCALE

/** Simulated seconds at which each experiment is drawn. */
const CAPTURE: Record<string, number[]> = {
  ice: [0, 60, 180, 360],
  toast: [0, 120, 480, 1200],
  gallium: [0, 100, 250, 450],
  solder: [6, 18, 30, 60],
  butter: [0, 300, 900, 1800],
}

/** Lay frames out horizontally with a white gap between them. */
function strip(frames: Uint8ClampedArray[], fw: number, fh: number): {
  buf: Uint8ClampedArray
  width: number
  height: number
} {
  const width = frames.length * fw + (frames.length - 1) * GAP
  const buf = new Uint8ClampedArray(width * fh * 4)
  buf.fill(255)
  frames.forEach((f, fi) => {
    const x0 = fi * (fw + GAP)
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const di = (y * width + x0 + x) * 4
        const si = (y * fw + x) * 4
        buf[di] = f[si]!
        buf[di + 1] = f[si + 1]!
        buf[di + 2] = f[si + 2]!
      }
    }
  })
  return { buf, width, height: fh }
}

mkdirSync('docs/media', { recursive: true })
const deflate = (d: Uint8Array): Uint8Array => new Uint8Array(deflateSync(d))
const start = (id: string): Sim =>
  new Sim(scenarioToSimConfig(EXPERIMENTS.find((e) => e.id === id)!.scenario, BENCH))
function runTo(sim: Sim, seconds: number, stride: number): void {
  while (sim.simTime < seconds - 1e-9) sim.step(stride)
}
const draw = (sim: Sim, view: ViewMode = 'material'): Uint8ClampedArray =>
  renderSection(sim.grid, { scale: SCALE, view, range: { tMin: 0, tMax: 200 } })
function save(name: string, frames: Uint8ClampedArray[]): void {
  const { buf, width, height } = strip(frames, W, H)
  writeFileSync(`docs/media/${name}.png`, encodePng(width, height, buf, deflate))
  console.log(`wrote docs/media/${name}.png (${width}x${height})`)
}

for (const e of EXPERIMENTS) {
  const sim = start(e.id)
  const frames = CAPTURE[e.id]!.map((t) => {
    runTo(sim, t, e.id === 'solder' ? 0.05 : 0.5)
    const s = sim.stats()
    console.log(`${e.id} t=${sim.simTime.toFixed(0)}s melted=${(s.meltedFraction * 100).toFixed(1)}%`)
    return draw(sim)
  })
  save(e.id, frames)
}

// The same moment in both colourings of the page.
{
  const sim = start('toast')
  runTo(sim, 480, 0.5)
  save('views', [draw(sim), draw(sim, 'temperature')])
}

// The animation at the top of the README: twenty minutes under the grill.
{
  const sim = start('toast')
  const frames: Uint8ClampedArray[] = []
  for (let f = 0; f <= 30; f++) {
    runTo(sim, f * 40, 0.5)
    frames.push(draw(sim))
  }
  const gif = encodeGif(W, H, frames, { delayCs: 10 })
  writeFileSync('docs/media/cheese-on-toast.gif', gif)
  console.log(`wrote docs/media/cheese-on-toast.gif (${W}x${H}, ${(gif.length / 1024).toFixed(0)} KiB)`)
}
