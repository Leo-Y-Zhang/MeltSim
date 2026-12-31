/**
 * Browser wiring for the MeltSim bench. Deliberately a thin layer: the physics
 * lives in src/core, the picture in src/render, the heating curve in src/charts
 * and the experiments in src/scenario, each with its own tests. This file maps
 * controls onto a Sim and paints what those modules return.
 */
import { axisTop, cellStates, heatingCurve, type CellState } from '../charts/curve.ts'
import { TimeSeries, energyFlows, seriesToPolyline } from '../charts/charts.ts'
import { liquidFraction, temperatureFromEnthalpy } from '../core/enthalpy.ts'
import { MASS_EPS, cellMaterial, specificEnthalpy, totalJoules } from '../core/grid.ts'
import { stableDt } from '../core/heat.ts'
import { MATERIALS, selectableMaterials, withOverrides, type Material } from '../core/materials.ts'
import { Sim, type ScenePreset, type SimStats } from '../core/sim.ts'
import { renderSection, type RGB } from '../render/section.ts'
import { TEMP_RAMP, type ViewMode } from '../render/views.ts'
import { BENCH, EXPERIMENTS } from '../scenario/experiments.ts'
import {
  scenarioFromJSON,
  scenarioFromQuery,
  scenarioToJSON,
  scenarioToQuery,
  scenarioToSimConfig,
  type Scenario,
} from '../scenario/scenario.ts'

/** Pixels drawn per cell. */
const SCALE = 8
/** Milliseconds of each picture that the simulation may use. */
const BUDGET_MS = 11
/** The ledger is written for a piece this deep, metres. */
const DEPTH = 0.1
const DEFAULT_POUR = { T: 300, massRate: 3, x0Pct: 12, x1Pct: 88 }

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id)
  if (!el) throw new Error(`missing element #${id}`)
  return el as T
}

const stage = $<HTMLCanvasElement>('stage')
const stageCtx = stage.getContext('2d')!
const stagePixels = stageCtx.createImageData(BENCH.width * SCALE, BENCH.height * SCALE)
const curve = $<HTMLCanvasElement>('curve')
const curveCtx = curve.getContext('2d')!

// ---------- state ----------

let scenario: Scenario = structuredClone(EXPERIMENTS[0]!.scenario)
const bend = { k: 1, latent: 1, visc: 1 }
let view: ViewMode = 'material'
let running = !matchMedia('(prefers-reduced-motion: reduce)').matches
let sim = new Sim(scenarioToSimConfig(scenario, BENCH))
let joulesAtStart = 0
let hottestSeen = -Infinity
/** Simulated seconds still to be wound forward (from a link's `warp`). */
let toWind = 0
let probe: { x: number; y: number } | undefined
const meltSeries = new TimeSeries(400)
let nextSample = 0

const casting = (): boolean => scenario.preset === 'mould'
const experiment = (): (typeof EXPERIMENTS)[number] | undefined => {
  const q = scenarioToQuery(scenario)
  return EXPERIMENTS.find((e) => scenarioToQuery(e.scenario) === q)
}

function rebuild(): void {
  const cfg = scenarioToSimConfig(scenario, BENCH)
  const m = cfg.material
  if (bend.k !== 1 || bend.latent !== 1 || bend.visc !== 1) {
    cfg.material = withOverrides(m, {
      k: m.k * bend.k,
      latentHeat: m.latentHeat * bend.latent,
      mu0: m.mu0 * bend.visc,
      muMin: m.muMin * bend.visc,
    })
    if (cfg.source) cfg.source.material = cfg.material
  }
  if (casting()) {
    cfg.heater.on = false
    cfg.initialT = scenario.ambient
  }
  sim = new Sim(cfg)
  joulesAtStart = totalJoules(sim.grid, BENCH.dx)
  hottestSeen = -Infinity
  toWind = 0
  nextSample = 0
  meltSeries.clear()
}

/** Hand the live controls to the running simulation, without starting again. */
function syncLive(): void {
  const cfg = scenarioToSimConfig(scenario, BENCH)
  Object.assign(sim.cfg.heater, cfg.heater, { on: cfg.heater.on && !casting() })
  sim.cfg.Tambient = scenario.ambient
  if (sim.cfg.source && scenario.source) sim.cfg.source.T = scenario.source.T
  if (sim.cfg.mould && scenario.mould) sim.cfg.mould.Twall = scenario.mould.Twall
}

// ---------- painting ----------

const colour = { paper: [255, 248, 226] as RGB, ink: [43, 26, 18] as RGB, hot: [179, 38, 30] as RGB }
const css = (c: RGB, alpha = 1): string => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`
function readTheme(): void {
  const style = getComputedStyle(document.documentElement)
  for (const key of ['paper', 'ink', 'hot'] as const) {
    const n = parseInt(style.getPropertyValue(`--${key}`).trim().slice(1), 16)
    colour[key] = [n >> 16, (n >> 8) & 255, n & 255]
  }
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readTheme)
readTheme()

function axisRange(m: Material): { lo: number; hi: number } {
  const lo = Math.floor(Math.min(scenario.ambient, m.Tsolidus - 5, scenario.mould?.Twall ?? 999) / 10) * 10
  return { lo, hi: axisTop(m, hottestSeen) }
}

function drawStage(range: { lo: number; hi: number }): void {
  renderSection(sim.grid, {
    scale: SCALE,
    view,
    range: { tMin: range.lo, tMax: range.hi },
    paper: colour.paper,
    ink: colour.ink,
    front: colour.hot,
    out: stagePixels.data,
  })
  stageCtx.putImageData(stagePixels, 0, 0)
  if (probe) ring(stageCtx, (probe.x + 0.5) * SCALE, (probe.y + 0.5) * SCALE, 12)
}

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  for (const [w, c] of [[7, css(colour.paper)], [3, css(colour.ink)]] as const) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.lineWidth = w
    ctx.strokeStyle = c
    ctx.stroke()
  }
}

/** Every cell of the material as a dot on its heating curve. */
function drawCurve(states: CellState[], range: { lo: number; hi: number }): void {
  const ratio = Math.min(2, devicePixelRatio || 1)
  const w = curve.clientWidth
  const h = Math.round(w * 0.75)
  if (curve.width !== Math.round(w * ratio) || curve.height !== Math.round(h * ratio)) {
    curve.width = Math.round(w * ratio)
    curve.height = Math.round(h * ratio)
  }
  const ctx = curveCtx
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.fillStyle = css(colour.paper)
  ctx.fillRect(0, 0, w, h)
  const m = sim.cfg.material
  const pts = heatingCurve(m, range.lo, range.hi)
  const [left, right, topY, bottom] = [62, 16, 18, 46]
  const h0 = pts[0]!.h
  const h1 = pts[pts.length - 1]!.h
  const X = (q: number): number => left + ((q - h0) / (h1 - h0)) * (w - left - right)
  const Y = (T: number): number => h - bottom - ((T - range.lo) / (range.hi - range.lo)) * (h - bottom - topY)
  ctx.font = '16px "National Park", sans-serif'

  // The stretch where it melts, set off by two upright lines.
  const melting = [X(0), X(m.latentHeat)] as const
  ctx.fillStyle = css(colour.hot, 0.1)
  ctx.fillRect(melting[0], topY, melting[1] - melting[0], h - bottom - topY)

  if (view === 'temperature') {
    for (let y = topY; y < h - bottom; y++) {
      const t = 1 - (y - topY) / (h - bottom - topY)
      const s = t * (TEMP_RAMP.length - 1)
      const a = TEMP_RAMP[Math.min(TEMP_RAMP.length - 2, Math.floor(s))]!
      const b = TEMP_RAMP[Math.min(TEMP_RAMP.length - 1, Math.floor(s) + 1)]!
      const f = s - Math.floor(s)
      ctx.fillStyle = css([0, 1, 2].map((c) => a[c]! + (b[c]! - a[c]!) * f) as unknown as RGB)
      ctx.fillRect(left - 14, y, 14, 1.5)
    }
  }

  // Axes. Temperatures that matter get the labels: melting, boiling, the ends.
  ctx.fillStyle = css(colour.ink)
  ctx.strokeStyle = css(colour.ink)
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(left, topY)
  ctx.lineTo(left, h - bottom)
  ctx.lineTo(w - right, h - bottom)
  ctx.stroke()
  ctx.textAlign = 'right'
  const used: number[] = []
  const mid = (m.Tsolidus + m.Tliquidus) / 2
  for (const T of [mid, ...(m.Tboil === undefined ? [] : [m.Tboil]), range.lo, range.hi]) {
    const y = Y(T)
    if (used.some((v) => Math.abs(y - v) < 18)) continue
    used.push(y)
    ctx.fillText(`${Math.round(T)} °C`, left - (view === 'temperature' ? 18 : 8), y + 5)
  }
  ctx.textAlign = 'center'
  const words = [['solid', (X(h0) + melting[0]) / 2], ['melting', (melting[0] + melting[1]) / 2], ['liquid', (melting[1] + X(h1)) / 2]] as const
  const room = [melting[0] - left, melting[1] - melting[0], w - right - melting[1]]
  words.forEach(([word, x], i) => {
    if (room[i]! > ctx.measureText(word).width) ctx.fillText(word, x, h - bottom + 19)
  })
  ctx.fillText('heat in each gram →', (left + w - right) / 2, h - 8)

  // Dots first, line on top, so the line stays readable on the crowded step.
  ctx.fillStyle = css(colour.ink, 0.42)
  for (const s of states) {
    const a = Math.sin(s.i * 12.9898) * 43758.5453
    const b = Math.sin(s.i * 78.233) * 12543.123
    ctx.fillRect(X(s.h) + (a - Math.floor(a) - 0.5) * 7 - 1, Y(s.T) + (b - Math.floor(b) - 0.5) * 24 - 1, 2.2, 2.2)
  }
  ctx.strokeStyle = css(colour.hot)
  ctx.lineWidth = 2.5
  ctx.beginPath()
  pts.forEach((p, i) => (i ? ctx.lineTo(X(p.h), Y(p.T)) : ctx.moveTo(X(p.h), Y(p.T))))
  if (m.Tboil !== undefined && range.hi >= m.Tboil) {
    // Past the boiling point heat makes steam and the curve is flat again.
    ctx.lineTo(X(h1), Y(range.hi))
  }
  ctx.stroke()
  const at = probe && states.find((s) => s.i === probe!.y * BENCH.width + probe!.x)
  if (at) ring(ctx, X(at.h), Y(at.T), 8)
}

// ---------- readouts ----------

const degrees = (T: number): string => `${T.toFixed(0).replace('-0', '0').replace('-', '\u2212')} °C`
function clock(seconds: number): string {
  const s = Math.floor(seconds)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`
}

function updateReadouts(st: SimStats, states: CellState[]): void {
  $('ro-clock').textContent = clock(st.simTime)
  $('ro-melt').textContent = `${(st.meltedFraction * 100).toFixed(0)}%`
  let lo = Infinity
  let hi = -Infinity
  for (const s of states) {
    if (s.T < lo) lo = s.T
    if (s.T > hi) hi = s.T
  }
  $('ro-tmin').textContent = states.length ? degrees(lo) : 'none left'
  $('ro-tmax').textContent = states.length ? degrees(hi) : 'none left'
  if (!probe) return
  const i = probe.y * BENCH.width + probe.x
  if (sim.grid.mass[i]! <= MASS_EPS) {
    $('ro-probe').textContent = 'air'
    return
  }
  const m = cellMaterial(sim.grid, i)
  const q = specificEnthalpy(sim.grid, i)
  $('ro-probe').textContent =
    `${m.label}, ${degrees(temperatureFromEnthalpy(m, q))}, ${(liquidFraction(m, q) * 100).toFixed(0)}% melted`
}

const FLOW_NAMES: Record<string, string> = {
  Heater: 'From the heater', Poured: 'Poured in', Ambient: 'air', Wall: 'mould', Vented: 'Left as steam',
}
const kJ = (joulesPerMetre: number): string =>
  `${((joulesPerMetre * DEPTH) / 1000).toFixed(2).replace('-', '\u2212')} kJ`

function updateLedger(): void {
  const flows = energyFlows(sim)
  $('ledger-rows').replaceChildren(
    ...flows.map((f) => {
      const row = document.createElement('tr')
      const name = document.createElement('th')
      name.scope = 'row'
      const known = FLOW_NAMES[f.label] ?? f.label
      const way = f.kind === 'in' ? 'From' : 'Lost to'
      name.textContent = f.label === 'Ambient' || f.label === 'Wall' ? `${way} the ${known}` : known
      const value = document.createElement('td')
      value.textContent = kJ(f.kind === 'in' ? f.joules : -f.joules)
      row.append(name, value)
      return row
    }),
  )
  const booked = flows.reduce((a, f) => a + (f.kind === 'in' ? f.joules : -f.joules), 0)
  const found = totalJoules(sim.grid, BENCH.dx) - joulesAtStart
  $('ledger-sum').textContent = kJ(booked)
  $('ledger-is').textContent = kJ(found)
  const turnover = flows.reduce((a, f) => a + f.joules, 0)
  const off = turnover > 0 ? Math.abs(booked - found) / turnover : 0
  $('ledger-check').textContent =
    `Heat gained since the start, for a piece 10 cm deep. The two sums ${gap(off)}.`
}
/** How far the two sums are apart, as a share of all the heat that moved. */
function gap(off: number): string {
  if (off < 1e-9) return 'agree to within one part in a billion'
  return `differ by ${(off * 100).toPrecision(2)}%`
}

function updateMeltChart(st: SimStats): void {
  if (st.simTime >= nextSample) {
    meltSeries.push(st.simTime, st.meltedFraction * 100)
    nextSample = st.simTime + Math.max(0.5, 10 ** scenario.speedExp / 10)
  }
  $('chart-melt').setAttribute(
    'points',
    seriesToPolyline(meltSeries.points(), { w: 100, h: 40 }, { vMin: 0, vMax: 100 }),
  )
  $('chart-span').textContent = `0 to 100%, ${clock(st.simTime)}`
}

// ---------- main loop ----------

let last = performance.now()
let tick = 0
let shownSpeed = 0

/**
 * Advance by `seconds`, in pieces, until the time for this picture is used up.
 * Returns what was done: a slow device gets a slower clock, never a frozen page.
 */
function advance(seconds: number): number {
  const until = performance.now() + BUDGET_MS
  // Short enough that no move of the melt is skipped (a step makes at most 60).
  const piece = Math.min(5, 8 * stableDt(sim.grid.materials, BENCH.dx, sim.cfg.hAmbient))
  let done = 0
  while (done < seconds - 1e-9 && performance.now() < until) {
    const dt = Math.min(piece, seconds - done)
    sim.step(dt)
    done += dt
  }
  return done
}

function frame(now: number): void {
  const real = Math.min(0.05, Math.max(0, (now - last) / 1000))
  last = now
  const asked = 10 ** scenario.speedExp
  if (toWind > 0) toWind = Math.max(0, toWind - advance(toWind))
  else if (running && real > 0) {
    const got = advance(asked * real) / real
    shownSpeed = shownSpeed === 0 ? got : shownSpeed * 0.95 + got * 0.05
  }
  const st = sim.stats()
  const states = cellStates(sim.grid, sim.cfg.material)
  for (const s of states) if (s.T > hottestSeen) hottestSeen = s.T
  const range = axisRange(sim.cfg.material)
  drawStage(range)
  drawCurve(states, range)
  if (tick++ % 6 === 0) {
    updateReadouts(st, states)
    updateLedger()
    updateMeltChart(st)
    const slow = running && shownSpeed > 0 && shownSpeed < asked * 0.85
    $('out-speed').textContent = toWind > 0
      ? 'winding forward'
      : slow
        ? `${Math.round(shownSpeed)}×, all this device can do`
        : `${Math.round(asked)}×`
  }
  requestAnimationFrame(frame)
}

// ---------- controls ----------

const refreshers: (() => void)[] = []
function refreshAll(): void {
  for (const f of refreshers) f()
}

function wireSeg(id: string, current: () => string, onPick: (v: string) => void): void {
  const seg = $(id)
  refreshers.push(() => {
    for (const b of seg.querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.dataset['v'] === current()))
    }
  })
  seg.addEventListener('click', (e) => {
    const v = (e.target as HTMLElement).closest('button')?.dataset['v']
    if (v === undefined) return
    onPick(v)
    refreshAll()
  })
}
function fillSeg(id: string, items: readonly { id: string; label: string }[]): void {
  $(id).replaceChildren(
    ...items.map((m) => {
      const b = document.createElement('button')
      b.dataset['v'] = m.id
      b.textContent = m.label
      return b
    }),
  )
}

function choose(next: Scenario): void {
  scenario = structuredClone(next)
  Object.assign(bend, { k: 1, latent: 1, visc: 1 })
  rebuild()
  refreshAll()
}

fillSeg('seg-experiment', EXPERIMENTS.map((e) => ({ id: e.id, label: e.title })))
wireSeg('seg-experiment', () => experiment()?.id ?? '', (id) => {
  choose(EXPERIMENTS.find((e) => e.id === id)!.scenario)
  setRunning(true)
})
fillSeg('seg-material', selectableMaterials())
wireSeg('seg-material', () => scenario.materialId, (id) => {
  scenario.materialId = id
  if (scenario.source) {
    // Hot enough to be liquid, whatever is poured.
    scenario.source.materialId = id
    scenario.source.T = Math.min(340, Math.ceil(MATERIALS[id]!.Tliquidus / 5) * 5 + 60)
  }
  rebuild()
})
wireSeg('seg-scene', () => scenario.preset, (v) => {
  scenario.preset = v as ScenePreset
  if (casting()) {
    scenario.source ??= { ...DEFAULT_POUR, materialId: scenario.materialId }
    scenario.source.T = Math.min(340, Math.ceil(MATERIALS[scenario.materialId]!.Tliquidus / 5) * 5 + 60)
    scenario.mould ??= { Twall: 20 }
  } else {
    delete scenario.source
    delete scenario.mould
  }
  rebuild()
})
wireSeg('seg-view', () => view, (v) => (view = v as ViewMode))
wireSeg('seg-side', () => scenario.heaterSide, (v) => {
  scenario.heaterSide = v as Scenario['heaterSide']
  syncLive()
})

/** A slider with its value in words beside it. `commit` runs on release. */
function wireSlider(id: string, get: () => number, set: (v: number) => void, words: (v: number) => string, commit?: () => void): void {
  const input = $<HTMLInputElement>(`in-${id}`)
  const show = (): void => {
    const text = words(get())
    $(`out-${id}`).textContent = text
    input.setAttribute('aria-valuetext', text)
  }
  refreshers.push(() => {
    input.value = String(get())
    show()
  })
  input.addEventListener('input', () => {
    set(Number(input.value))
    syncLive()
    show()
    refreshBurner()
  })
  input.addEventListener('change', () => {
    commit?.()
    refreshAll()
  })
}
const times = (v: number): string => `× ${v.toFixed(v < 1 ? 2 : 1)}`
wireSlider('speed', () => scenario.speedExp, (v) => { scenario.speedExp = v; shownSpeed = 0 }, (v) => `${Math.round(10 ** v)}×`)
wireSlider('power', () => scenario.powerKw, (v) => (scenario.powerKw = v), (v) => `${v} kW/m²`)
wireSlider('span', () => scenario.spanPct, (v) => (scenario.spanPct = v), (v) => `${((v * BENCH.width * BENCH.dx)).toFixed(1)} cm`)
wireSlider('ambient', () => scenario.ambient, (v) => (scenario.ambient = v), degrees)
wireSlider('pour-temp', () => scenario.source?.T ?? DEFAULT_POUR.T, (v) => { if (scenario.source) scenario.source.T = v }, degrees)
wireSlider('mould-temp', () => scenario.mould?.Twall ?? 20, (v) => { if (scenario.mould) scenario.mould.Twall = v }, degrees)
wireSlider('k', () => bend.k, (v) => (bend.k = v), times, rebuild)
wireSlider('latent', () => bend.latent, (v) => (bend.latent = v), times, rebuild)
wireSlider('visc', () => bend.visc, (v) => (bend.visc = v), times, rebuild)

// The heater itself: a slider whose thumb is as wide as the heated part.
const burners = { top: $<HTMLInputElement>('burner-top'), bottom: $<HTMLInputElement>('burner-bottom') }
function moveBurner(centre: number): void {
  const half = scenario.spanPct / 2
  scenario.centerPct = Math.round(Math.min(100 - half, Math.max(half, centre)))
  syncLive()
  refreshBurner()
}
function refreshBurner(): void {
  const half = scenario.spanPct / 2
  for (const side of ['top', 'bottom'] as const) {
    const el = burners[side]
    el.hidden = casting() || scenario.heaterSide !== side
    el.min = String(half)
    el.max = String(100 - half)
    el.value = String(scenario.centerPct)
    el.style.setProperty('--span', `${scenario.spanPct}%`)
    el.setAttribute('aria-valuetext', `${((scenario.centerPct / 100) * 12).toFixed(1)} cm from the left`)
  }
}
for (const el of Object.values(burners)) el.addEventListener('input', () => moveBurner(Number(el.value)))

refreshers.push(refreshBurner, () => {
  $('nozzle').hidden = !casting()
  $('ctl-pour').hidden = !casting()
  $('ctl-heater').hidden = casting()
  document.querySelector('.stage')!.classList.toggle('is-pour', casting())
  const name = MATERIALS[scenario.materialId]!.label.toLowerCase()
  $('curve-material').textContent = name === 'ice' ? 'ice and water' : name
  $('watch').textContent = experiment()?.watch
    ?? 'Your own experiment. Drag the red heater, or the bench itself, to aim the heat.'
})

const btnRun = $<HTMLButtonElement>('btn-run')
function setRunning(run: boolean): void {
  running = run
  btnRun.textContent = run ? 'Pause' : 'Run'
}
btnRun.addEventListener('click', () => setRunning(!running))
$('btn-reset').addEventListener('click', rebuild)

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const on = e.target as HTMLElement
  // Space on a button or a summary already means something.
  if (e.code === 'Space' && !on.closest('button, summary, a')) {
    e.preventDefault()
    setRunning(!running)
  } else if (e.key === 'r' || e.key === 'R') rebuild()
  else if (e.key === 'v' || e.key === 'V') {
    view = view === 'material' ? 'temperature' : 'material'
    refreshAll()
  } else if (/^[1-9]$/.test(e.key) && EXPERIMENTS[Number(e.key) - 1]) {
    choose(EXPERIMENTS[Number(e.key) - 1]!.scenario)
    setRunning(true)
  }
})

// ---------- pointer: aim the heater, read a spot ----------

let aiming = false
function cellAt(e: PointerEvent): { x: number; y: number } {
  const r = stage.getBoundingClientRect()
  const at = (v: number, size: number, n: number): number =>
    Math.max(0, Math.min(n - 1, Math.floor((v / size) * n)))
  return { x: at(e.clientX - r.left, r.width, BENCH.width), y: at(e.clientY - r.top, r.height, BENCH.height) }
}
stage.addEventListener('pointerdown', (e) => {
  probe = cellAt(e)
  if (casting() || scenario.heaterSide === 'off') return
  aiming = true
  stage.setPointerCapture(e.pointerId)
  moveBurner(((probe.x + 0.5) / BENCH.width) * 100)
})
stage.addEventListener('pointermove', (e) => {
  probe = cellAt(e)
  if (aiming) moveBurner(((probe.x + 0.5) / BENCH.width) * 100)
})
const stopAiming = (): void => {
  if (aiming) refreshAll()
  aiming = false
}
stage.addEventListener('pointerup', stopAiming)
stage.addEventListener('pointercancel', stopAiming)
stage.addEventListener('pointerleave', (e) => {
  // A finger leaves by lifting: keep its spot, so that it can be read.
  if (e.pointerType === 'mouse') {
    probe = undefined
    $('ro-probe').textContent = 'point at the material'
  }
})

// ---------- save, load, share ----------

function download(blob: Blob, name: string): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
let sayTimer = 0
function say(text: string): void {
  $('scenario-msg').textContent = text
  clearTimeout(sayTimer)
  sayTimer = window.setTimeout(() => ($('scenario-msg').textContent = ''), 4000)
}
$('btn-link').addEventListener('click', async () => {
  const url = `${location.origin}${location.pathname}?${scenarioToQuery(scenario)}&autorun=1`
  try {
    await navigator.clipboard.writeText(url)
    say('Link copied.')
  } catch {
    history.replaceState(null, '', url)
    say('The link is in the address bar.')
  }
})
$('btn-save').addEventListener('click', () =>
  download(new Blob([scenarioToJSON(scenario)], { type: 'application/json' }), 'meltsim-scenario.json'))
$('btn-snap').addEventListener('click', () =>
  stage.toBlob((blob) => { if (blob) download(blob, 'meltsim.png') }))
const fileInput = $<HTMLInputElement>('file-scenario')
$('btn-load').addEventListener('click', () => fileInput.click())
fileInput.addEventListener('change', async () => {
  const file = fileInput.files?.[0]
  if (!file) return
  try {
    choose(scenarioFromJSON(await file.text()))
    say(`Loaded ${file.name}.`)
  } catch {
    say('That file is not a MeltSim scenario.')
  }
  fileInput.value = ''
})

// ---------- start ----------

if (location.search) {
  const { warp, autorun, ...rest } = scenarioFromQuery(location.search)
  choose(rest)
  toWind = warp ?? 0
  running = autorun === true
} else choose(scenario)
if (innerWidth <= 900) document.querySelector('details')!.open = false
setRunning(running)
requestAnimationFrame(frame)
