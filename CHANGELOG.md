# Changelog

## 2.0.0

The page is built anew around one picture: the heating curve, with every cell
as a dot on it. All files in `docs/media/` are new.

### Changed

- **Scale**: the bench is 12 cm wide with cells of 1 mm (it was 1.2 m with
  cells of 1 cm). Melting now takes minutes, as in a kitchen, and the heater no
  longer sits at its 350 °C limit. A link saved with version 1 still opens, at
  the new scale.
- **Picture**: a section drawing. Solid is hatched, melt is plain, the surface
  is as high as the mass below it, and a red line marks the melt front. The
  orange tint on hot melt is gone: temperature has its own colouring.
- **Five experiments** that start by themselves, each with a sentence that
  `tests/experiments.test.ts` checks.
- **Heater**: a slider as wide as the heated part, for mouse, touch and keys.
- **Speed**: the simulation gets a fixed share of each picture. A slow device
  gets a slower clock, shown beside the slider, and `warp=86400` in a link no
  longer freezes the page.
- **Energy account**: the page adds up the flows and compares them with the heat
  in the cells. Before, it printed a fixed sentence.

### Fixed

- **Cheese**: 30 kJ/kg for a band 20 °C wide was less than plain warming takes,
  so cheese got hotter faster while melting than before it. It is 90 kJ/kg now,
  and `tests/melting_band.test.ts` holds every material to it.
- **Heater and air**: both reached only the filled part of the surface cell, and
  the rest was lost without a trace. With cells of 1 mm most surface cells are
  part full while cheese melts, and 43 % of the grill's heat would arrive in
  twenty minutes. Now every heated column gets flux x width x time, the air acts on
  the whole surface, and the page names what went to bare plate or was refused
  at 350 °C. The numbers of all scenes change with it. The grill is set to
  7 kW/m² (it was 12), a value from published work on infrared cooking.
- **Cells at the 350 °C limit**: the air takes what it takes at 350 °C. It was
  worked out at the temperature the cell would have had without the limit.
- **Links**: `scene=mould` alone pours the chosen material again. Pause holds a
  link that winds forward. A link no longer moves by itself for a visitor who
  asked for less motion. The three "Bend the material" sliders are part of the
  link and of the file.
- Two tests on part-filled cells could not fail; they now compare exact colours.

### Earlier in this version (25 December)

### Fixed

- **Flow**: the melt moves once for every 2 simulated seconds. It used to move
  at least once per picture, so a slow speed or a fast screen made a puddle
  spread further in the same simulated time: wax on a hotplate for one hour
  covered 48 floor cells in steps of 1/60 s and 30 in steps of 2 s. Now it is
  30 in both. On the bench at the usual speed (126 times) the melt creeps and
  falls about half as fast as before; the heat is not touched.
- **Molten reading**: it counts the chosen material alone. The toast and the
  mould used to count as well, so cheese on toast that was all liquid read
  47.8 %. It now reads 100 %.
- **Stability bound**: `stableDt` now also counts the heat capacity a cell has
  inside its melting band, `L / (Tl - Ts)`. For cheese that is 1500 J/(kg K),
  less than either specific heat, so a full-length step was too long there: a
  block within 0.1 °C of 55 °C turned into a lasting checkerboard from 29 to
  78 °C. On the bench it shows at the top speed with the conductivity slider at 2,
  once the cheese has slumped. Every other preset keeps its old step.
- **Isotherms**: where the two hot corners of a block are top right and bottom
  left, the contour is now drawn around the right pair of corners. The overlay
  also sat half a cell up and to the left of the image.
- **Scenarios**: loading one resets the tuned constants to those it carries.

## 1.0.2 — 2026-10-23

Layout only. No change to the physics or to any exported scene.

### Fixed

- **Phones**: the five masthead readouts could not wrap, and because grid items
  default to `min-width: auto` they widened the whole page past the screen, so
  the controls rail ran off the right edge. Below 900px the readouts now wrap
  and every bench area can shrink; below 520px the masthead and padding tighten.

## 1.0.1 — 2026-10-06

Corrections and verification since 1.0.0. No new physics; every exported scene
is unchanged.

### Fixed

- **Stability bound**: `stableDt` now includes the ambient exchange on exposed
  faces, bounding with `max(k_worst, h_amb Δx)`. Once the cell Biot number
  `h_amb Δx / k` exceeded 1, the conduction-only bound let exposed cells
  overshoot ambient (butter at k ×0.25 in a 25 °C room reached ~32 °C; a
  lower-conductivity material diverged). Below Biot 1 the result is
  bit-identical.
- **Stefan benchmarks** now measure the front from the wall node (the centre of
  the pinned cell 0) instead of that cell's outer edge. The half-cell offset
  was most of the error 1.0.0 attributed to the mushy band: the melt front is
  within 0.1–0.6% of analytic and the freeze front within 0.1–1.2%, so the
  assertions tighten from 5% / 8% to 1.5% / 2%. The 1.0.0 entry below records
  the figures as they were measured then.
- **Isotherms**: a marching-squares corner lying exactly on the contour level
  no longer makes the block report three crossings and drop its segment.

### Verification

- Energy-budget tests that derive the expected change from the physical inputs
  alone rather than from the simulator's own accumulators: heater flux through
  a melting slab (exact to 1e-12), Newton cooling of a lumped gallium block
  (within 1%), and hot water on ice settling at the calorimetry temperature.
- 227 vitest tests in 20 files (was 219).

### Project

- Published with GitHub Pages at
  [leo-y-zhang.github.io/MeltSim](https://leo-y-zhang.github.io/MeltSim/),
  built and tested on every push to `main`.
- Security policy pointing at GitHub's private vulnerability reporting.
- Dev-only dependency bumps (nanoid, @vitest/mocker, brace-expansion);
  `npm audit` is clean. Runtime dependencies are still zero.

## 1.0.0 — 2026-07-08

A bidirectional thermodynamics sandbox: the one-way melting demo now melts,
freezes and boils, with instruments to watch it happen. All new physics stays
pure and unit-tested; runtime dependencies stay at zero.

### Physics

- **Boiling / evaporation** (`src/core/boiling.ts`): a per-cell enthalpy cap
  vaporises mass at the latent heat of vaporisation once a cell passes its
  boiling point, so a liquid plateaus at boiling and loses mass instead of
  superheating. Water gains `Tboil = 100 °C`, `latentVapor = 2.256 MJ/kg`;
  materials without a boiling point never boil. The pure `vaporiseCell` is
  tested to conserve energy exactly.
- **Solidification**: a pour **source** (`SourceConfig` — inject material of a
  chosen temperature over time) and a cold **mould** (`MouldConfig` + `mould`
  preset — a U-shaped Dirichlet reservoir of rigid wall cells held at `Twall`).
  Pour hot solder/wax into a cold mould and watch it set from the walls inward.
- **Energy ledger**: the sim tracks every joule crossing its boundary —
  `heaterJoules`, `ambientJoules`, `pouredJoules`, `wallJoules`, `ventedJoules`
  — and the invariant `totalJoules(now) == totalJoules(reset) + heater +
  ambient + poured + wall − vented` is asserted to float precision.
- **Two-phase Stefan benchmark**: a freezing half-space (superheated liquid +
  cold wall) validated against the analytic two-Stefan-number solution; the
  simulated freeze front lands within 8% of analytic (observed 6.1% → 2.6% as
  the front outgrows the mushy band), alongside the existing one-phase melt
  benchmark.
- **New materials**: gallium (melts at ~30 °C), butter, tin-lead solder
  (castable), and a rigid steel mould-wall material. A pure `withOverrides`
  backs a live material editor.

### Interface & tooling

- **Field views** (`src/render/views.ts`): material / temperature / phase /
  energy false-colour renders plus marching-squares **isotherm** contours, all
  pure and golden-tested.
- **Instruments**: live temperature-vs-time and molten-%-vs-time charts
  (`src/charts`), an energy-budget HUD, a casting scene with pour/mould
  controls, a material-tuning panel, and scenario **save / load / copy-link**
  (`src/scenario`, tolerant URL + JSON round-trip).
- New headless demos: `solder-cast`, `water-boil`, `gallium-melt`, and a
  four-view comparison strip.
- **ESLint** (flat config, typescript-eslint) added to the CI gate.
- 219 vitest tests (was 102); still zero runtime dependencies.

## 0.2.0 — 2026-07-07

Two-material scenes and an animated README demo.

- Grid cells now carry a material index (`Uint8Array`) over a per-grid
  material list; cells stay strictly single-material.
- New `toast` substrate preset (bread-like: light, insulating, melting band
  at 200–210 °C so it stays solid in every shipped scene).
- Conduction across mixed-material faces uses the harmonic mean of the two
  conductivities; face heat updates each side by its own density, so the
  conserved quantity across materials is joules — exposed by the new
  `totalJoules(grid, dx)` helper and asserted (to float precision) by the
  conservation tests. Single-material behaviour is unchanged.
- `stableDt` accepts a material list and returns the minimum bound over all
  materials present (legacy single-material call form still works).
- Flow obeys a same-material-only rule: mass moves between like cells or into
  empty cells (which adopt the source material); other materials act as rigid
  walls and floors. No mixing or displacement, ever — tested.
- New `toast` scene preset (substrate slab + block on top) in the sim, the
  bench UI and the URL parameters; `SimConfig` gains an optional `substrate`
  field. The material selector picks the top material only.
- Renderer colours every cell by its own material.
- New dependency-free animated GIF89a encoder (`src/gif`): own LZW with
  growing code sizes and dictionary reset, uniform-quantized global palette
  (exact when <= 256 colours), NETSCAPE2.0 looping. Verified by an
  independent parser + LZW decoder in the tests.
- Headless exporter now also writes `docs/media/cheese-on-toast.png` and the
  looping `docs/media/cheese-on-toast.gif` embedded at the top of the README.
- 102 vitest tests (was 59); still zero runtime dependencies.

### Breaking (internal API)

- `diffuse`, `flowStep` and `renderToRGBA` read each cell's material from the
  grid instead of taking a single `Material` argument; `createGrid` and
  `fillRect` take the material palette / material. The browser bench and
  exporter are updated; external behaviour of existing scenes is unchanged.

## 0.1.0 — 2026-07-06

Initial release.

- Enthalpy-method phase-change core (solid / mushy / liquid) with four
  material presets (ice, chocolate, cheese, wax).
- Explicit finite-volume conduction with exact pairwise energy conservation
  and automatic stable sub-stepping.
- Mass- and energy-conserving slumping automaton: gravity for unsupported
  mass, viscosity-gated lateral creep with a percolation threshold.
- Interactive browser bench: heater aiming, scenes, material/power/ambient/
  time-warp controls, probe readout, PNG snapshot, URL-parameter demo states.
- Pure RGBA renderer shared by the browser and the headless exporter;
  dependency-free PNG encoder; three exported demo scenes.
- 59 vitest unit tests (including a one-phase Stefan-problem benchmark:
  simulated melt front within 5% of the analytic solution, observed ~2-3%);
  strict TypeScript; zero runtime dependencies.
