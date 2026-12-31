# MeltSim

An interactive, browser-based 2D thermodynamics sandbox that melts, freezes
and boils materials (ice, chocolate, cheese, wax, gallium, solder) via a
unit-tested, dependency-free enthalpy-method core: cells store specific
enthalpy rather than temperature, so the latent-heat plateau and bidirectional
phase change fall out of one conservation law. Covers melting, solidification/
casting (pour into a cold mould) and boiling with mass loss, plus an energy
ledger. Explicitly framed as an *educational* model, not a CFD solver.

## Directory layout

- `src/core/` — the physics: `enthalpy.ts`, `heat.ts`, `boiling.ts`,
  `viscosity.ts`, `flow.ts`, `grid.ts`, `materials.ts`, `sim.ts`.
- `src/render/` — section drawing and field colours; `src/charts/` — heating curve, charts;
  `src/gif/`, `src/png/` — dependency-free encoders (used by both the app and
  the README's own animations); `src/scenario/`, `src/ui/`.
- `tests/` — flat, one file per concern (23 files, 256 tests), e.g.
  `stefan.test.ts` / `stefan_two_phase.test.ts` (analytic Stefan-problem
  benchmarks), `energy_budget.test.ts` (energy change vs independently
  integrated boundary fluxes), `enthalpy.test.ts`, `boiling.test.ts`, `multimaterial.test.ts`.
- `scripts/export-frames.ts`, `docs/`.

## Install

```
npm ci
```
(canonical/CI command; the SessionStart hook uses `npm install` instead so
the container's cached `node_modules` layer is reused)

## Lint / format / typecheck

```
npm run lint        # eslint .
npm run typecheck   # tsc --noEmit
```

## Test

```
npm test            # vitest run — 23 files, 256 tests, ~7s
```
Fastest useful subset — one focused, fast file:
```
npx vitest run tests/stefan.test.ts
```

## Verification gate (source of truth)

The full `npm test` run (256 tests) is the gate and is cheap enough (~7s)
to run in full rather than sampling — there's little reason to use a subset
except for a quick sanity check while iterating. Within it,
`tests/stefan.test.ts` / `tests/stefan_two_phase.test.ts` are the
physics-accuracy anchor: they assert the simulated melt/freeze front,
measured from the Dirichlet wall node (cell 0's centre), against the
closed-form Stefan-problem solution `s(t) = 2*lambda*sqrt(alpha*t)` at
< 1.5% (melt) / < 2% (freeze) — this is what backs the "real, literature-informed
material constants" claim, as opposed to the deliberately simplified,
non-physical flow/viscosity automaton.

## Environment caveats (from audit)

- None specific to this repo — `npm ci` and `npm test` both ran clean, no
  network access needed beyond install, no browser/Playwright dependency.
- `npm audit` reports no vulnerabilities (the earlier devDependency advisories
  were cleared by dependency bumps).

## CI / conventions

- `ci.yml`: single `test` job — `npm ci`, lint, test, typecheck, build, on
  Node 24. Separate `gitleaks` job scans full history for secrets.
- `pages.yml`: on every push to `main`, tests, builds and deploys `dist` to
  https://leo-y-zhang.github.io/MeltSim/ (Vite `base: './'`).
- Record user-visible changes in `CHANGELOG.md` under a new version and bump
  `package.json` to match; past entries record what each release shipped and
  are not rewritten.
- Zero runtime dependencies (`package.json` has no `dependencies` key).
- No coverage floor is enforced.
