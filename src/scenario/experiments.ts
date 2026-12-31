/**
 * The ready-made experiments on the page. Each one makes a promise in plain
 * words (`watch`); tests/experiments.test.ts runs it and holds it to that.
 */
import type { Scenario } from './scenario.ts'

/** The bench on the page: 120 x 72 cells of 1 mm, so a scene 12 cm wide. */
export const BENCH = { width: 120, height: 72, dx: 0.001 } as const

export interface Experiment {
  id: string
  title: string
  /** What to look for, one or two sentences. */
  watch: string
  scenario: Scenario
}

/** The line under a scene of the visitor's own. It names only what is on the page. */
export function ownWatch(s: Scenario): string {
  if (s.preset === 'mould') return 'Your own experiment: melt poured into a mould, setting from the walls inwards.'
  if (s.heaterSide === 'off') return 'Your own experiment, with the air of the room alone.'
  return 'Your own experiment. Drag the red heater, or the bench itself, to aim the heat.'
}

const speed = (times: number): number => Math.log10(times)

export const EXPERIMENTS: readonly Experiment[] = [
  {
    id: 'ice',
    title: 'Ice on a hotplate',
    watch:
      'The dots queue on the flat step at 0 °C: heat keeps going in, but it goes into melting. Water at the plate reaches 100 °C and leaves as steam.',
    scenario: {
      materialId: 'ice', preset: 'block', heaterSide: 'bottom', powerKw: 40,
      ambient: 22, spanPct: 60, centerPct: 50, speedExp: speed(20),
    },
  },
  {
    id: 'toast',
    title: 'Cheese on toast',
    watch:
      'The grill heats only the surface. The rest waits for heat to creep down through the cheese, and the toast never melts at all.',
    // 7 kW/m2 lies inside the 3.7 to 8.5 kW/m2 at which infrared cooking of
    // meat is studied: Kor and Icier, Infrared Physics & Technology 79 (2016)
    // 242-251, doi:10.1016/j.infrared.2016.11.002.
    scenario: {
      materialId: 'cheese', preset: 'toast', heaterSide: 'top', powerKw: 7,
      ambient: 22, spanPct: 60, centerPct: 50, speedExp: speed(60),
    },
  },
  {
    id: 'gallium',
    title: 'Gallium on a warm plate',
    watch:
      'A metal that melts at 30 °C, in your hand. It passes heat on so fast that the far side is within a degree of melting before a fifth of the block has melted.',
    scenario: {
      materialId: 'gallium', preset: 'block', heaterSide: 'bottom', powerKw: 30,
      ambient: 22, spanPct: 50, centerPct: 50, speedExp: speed(20),
    },
  },
  {
    id: 'solder',
    title: 'Solder in a cold mould',
    watch:
      'Melting run backwards. Solder is poured at 300 °C and sets from the steel inwards, so the middle stays liquid longest.',
    scenario: {
      materialId: 'solder', preset: 'mould', heaterSide: 'off', powerKw: 12,
      ambient: 22, spanPct: 60, centerPct: 50, speedExp: speed(5),
      source: { materialId: 'solder', T: 300, massRate: 3, x0Pct: 12, x1Pct: 88 },
      mould: { Twall: 20 },
    },
  },
  {
    id: 'butter',
    title: 'Butter in a pan',
    watch:
      'It melts from below and sits on its own puddle. Butter is a poor conductor, so the top is still cold when the bottom is hot.',
    scenario: {
      materialId: 'butter', preset: 'block', heaterSide: 'bottom', powerKw: 4,
      ambient: 22, spanPct: 100, centerPct: 50, speedExp: speed(100),
    },
  },
]
