# MeltSim: where the heat goes when things melt

**Open it:** [leo-y-zhang.github.io/MeltSim](https://leo-y-zhang.github.io/MeltSim/)

[![CI](https://github.com/Leo-Y-Zhang/MeltSim/actions/workflows/ci.yml/badge.svg)](https://github.com/Leo-Y-Zhang/MeltSim/actions/workflows/ci.yml)

![Cheese on toast, twenty minutes under a grill](docs/media/cheese-on-toast.gif)

Put ice on a hotplate and its temperature stops at 0 °C, although heat keeps
going in. MeltSim shows where that heat goes. It is a two-dimensional
simulation of melting, freezing and boiling that runs in the browser, on a
bench 12 cm wide with cells of 1 mm.

No line of code says "now it melts". A cell stores its **heat**, not its
temperature, and reads the temperature off the heating curve of its material.
Melting, freezing and boiling, with the long pause in between, follow from that
one curve. The page draws the curve beside the bench, with one dot for every
cell, so you can watch the dots queue on the flat step.

The heat side is checked against exact answers: a column that melts from one
side stays within 1.5 % of Stefan's formula, one that freezes within 2 %, and
the joules in and out agree with the joules found in the cells to rounding
error, live on the page. The heater gives the material what it is set to give,
and the air takes what Newton's law says, also while the melt runs and most
surface cells are only part full. The flow of the melt is a simple rule, not fluid
dynamics, and claims nothing about real speed.

## How to read the picture

It is a section drawing. **Hatched is solid, plain is melted**, the red line is
the melt front, and the height of a column is the mass in it. The red bar is the
heater: drag it, or focus it and use the arrow keys.

| | |
|---|---|
| Ice on a hotplate, 0 to 6 min. The water at the plate reaches 100 °C and leaves as steam | ![ice](docs/media/ice.png) |
| Cheese on toast, 0 to 20 min. The toast never melts | ![toast](docs/media/toast.png) |
| Gallium, 0 to 7 min. The far side is within a degree of melting before a fifth has melted | ![gallium](docs/media/gallium.png) |
| Solder poured at 300 °C into cold steel, 6 to 60 s. It sets from the steel inwards | ![solder](docs/media/solder.png) |
| Butter, 0 to 30 min. The top stays cold while the bottom is hot | ![butter](docs/media/butter.png) |

Every one of these sentences is a test: `tests/experiments.test.ts` runs the
experiment and fails if it does not do what the page says.

The same moment as material and as temperature:

![Cheese on toast as material and as temperature](docs/media/views.png)

All pictures are drawn by `npm run export:frames` with the code that the page
runs.

## What is in it

- **Five experiments** to start with, and seven materials, five shapes, heater,
  room and mould to change. Conductivity, melting heat and thickness of the
  melt can be bent to see what each one does.
- **Two materials at once**: heat crosses from cheese to toast, or from solder
  to steel, and no joule is lost on the way.
- **An account of every joule**: heater, air, poured, mould and steam against
  the heat found in the cells, and beside it what the heater sent past the
  material.
- **Save, load and share** an experiment as a file or a link, bent material
  included.
- PNG and animated GIF encoders written for this project, no dependency at run
  time, and no request to any server after the page has loaded.

## Run it

```bash
npm install
npm run dev        # interactive bench at http://localhost:5173
npm test           # the whole test suite (vitest)
npm run lint       # ESLint (typescript-eslint)
npm run typecheck  # strict TypeScript
npm run export:frames  # regenerate docs/media/*.png + *.gif headlessly (Node >= 23.6)
```

Keyboard: `space` run or pause, `R` start again, `V` colour by material or
temperature, `1` to `5` experiments, arrow keys on the heater.

URL parameters (e.g. `/?material=cheese&scene=block&side=bottom&warp=600&autorun`):

| param | values | effect |
|---|---|---|
| `material` | `ice` `chocolate` `cheese` `wax` `gallium` `butter` `solder` | select material (in two-material scenes: the material on top / poured) |
| `scene` | `block` `slab` `mound` `toast` `mould` | initial shape (`mould` = casting: pours the chosen material) |
| `side` | `top` `bottom` `off` | heater placement |
| `power` | `2`–`60` | heater flux, kW/m² |
| `k` `latent` `visc` | `0.25`–`4`, `1`–`4`, `0.1`–`10` | bend the material: factors on conductivity, melting heat, thickness of the melt |
| `warp` | seconds | wind the simulation forward first (in pieces, so the page never freezes; Pause holds it) |
| `autorun` | — | start running, unless the visitor's system asks for less motion |

## The physics (and its simplifications)

**Enthalpy method.** Each cell tracks specific enthalpy `h` (J/kg) instead of
temperature, with `h = 0` at the solidus:

```
solid   (T <= Ts):        h = c_s (T - Ts)
mushy   (Ts < T < Tl):    h = phi * L        with  T = Ts + phi (Tl - Ts)
liquid  (T >= Tl):        h = L + c_l (T - Tl)
```

The liquid fraction `phi = h / L` inside the mushy zone gives the latent-heat
plateau for free: energy pours in while temperature barely moves. `L` is all
the heat the band takes, so for a wide band it includes the warming: cheese has
90 kJ/kg, about 30 to soften the fat and 59 to warm it by 20 °C. A test holds
every material to that.

**Scale.** The page uses cells of 1 mm. A grill of 7 kW/m² on cheese means a
gradient of 20 °C per millimetre; cells of 1 cm, as in version 1, would need
200 °C across a single cell. The 7 is a real grill's number: infrared cooking of
meat is studied at 3.7 to 8.5 kW/m² ([Kor and Icier 2016](https://doi.org/10.1016/j.infrared.2016.11.002)).

**Conduction.** Explicit finite-volume FTCS: each face exchanges
`q = k Δt (T_j − T_i) / (ρ Δx²)`, scaled by face contact (partial cells conduct
less, empty faces not at all). Pairwise antisymmetric exchange makes energy
conservation exact to floating point — asserted by tests. The solver
sub-steps at the classic stability bound `Δt ≤ ρ c Δx² / 4k` with a 0.9 safety
factor. `c` is the smallest heat capacity a cell can have: solid, liquid, or
`L / (Tl − Ts)` inside the melting band. `k` is the largest face conductance a cell can see: its own
conductivity, a mixed-face harmonic mean, or `h_amb Δx` for a face exposed to
ambient (which governs once the cell Biot number `h_amb Δx / k` exceeds 1).

**Heater & ambient.** Every heated column gets flux × width × time, wherever its
surface has moved to. A cell filled to `m` takes the share `m` of what reaches
it and the cell behind it gets the rest, down to the first full cell; a film
thinner than one cell takes it all. The surface exchanges heat with the air by
the same shares, with a convective coefficient of 12 W/(m² K), and both are
solved together at the temperature the cell ends with, so a thin film settles
where heat in equals heat out. No cell goes past 350 °C. What a cell at that
limit refuses, and what the heater sends where no material lies, is booked and
shown beside the account. Up to 1.0.2 both flows were scaled by the fill of the
surface cell; on the bench of today that would give the cheese 43 % of the
grill's heat in twenty minutes.

**Boiling.** The enthalpy method has no upper bound on liquid enthalpy, so a
second transition caps it. For materials with a boiling point, any specific
enthalpy above `hBoil = L + c_l (Tboil − Tl)` vaporises mass at the latent heat
of vaporisation: `dm = m (h − hBoil) / L_vap`, the remaining mass is pinned at
the boiling point, and the departing vapour carries its enthalpy away. Applied
every conduction sub-step (so a transiently superheated cell cannot conduct
heat it should have spent on vaporisation), it makes water plateau at 100 °C and
boil dry under a hotplate. The pure `vaporiseCell` conserves energy by
construction (`energy_before == energy_after + vented`), tested to float
precision. Only water carries `Tboil` in the shipped presets.

**Solidification (pour & mould).** Melting's mirror image needs no new phase
logic — the enthalpy map is symmetric — only two mechanisms. A **pour source**
injects fresh material of a chosen temperature into the top of each source
column over time (carrying its enthalpy into the ledger). A **mould** is a
U-shaped shell of rigid, high-melt wall cells clamped to a fixed temperature
each step (a Dirichlet reservoir); the walls rest on the floor so the flow
automaton never leaves them unsupported. Pour hot solder into a cold steel
mould and it freezes from the walls inward. The clamp is an external heat
exchange, so it is booked separately (see the ledger) and the *internal* budget
still closes.

**Energy ledger.** Every joule crossing the domain boundary is accumulated:
`heaterJoules`, `ambientJoules`, `pouredJoules`, `wallJoules` (the mould
reservoir) and `ventedJoules` (boiling). The invariant

```
totalJoules(now) == totalJoules(reset)
                    + heater + ambient + poured + wall − vented
```

holds to float precision and is asserted across the boiling, pour and casting
tests — and surfaced live in the bench's energy-budget HUD.

**Flow.** A mass-conserving cellular automaton, *not* CFD: gravity drops any
unsupported mass (solids fall as rubble); cells blocked from falling creep
sideways toward lower fill at a rate set by liquid fraction (30 % percolation
threshold) and an Arrhenius-style viscosity `μ(T) = μ₀ e^(−β(T−Tl))`. Every
transfer moves the matching enthalpy with the mass, so melt carries its heat
as it flows. The automaton moves once for every 0.1 simulated seconds on the
page (every 2 s with cells of 1 cm), whatever the speed slider and the frame
rate. A device too slow for the chosen speed gets a slower clock, and the page
says so.

**Two materials.** Each cell carries a material index and stays strictly
single-material. Conduction across a mixed face uses the **harmonic mean**
`2 k_i k_j / (k_i + k_j)` of the two conductivities — the exact
series-resistance value for two half-cells, though it ignores any contact
resistance (a simplification). Because cell state stores fill-weighted
*specific* enthalpy (J/kg), the same face heat `q` updates the two sides as
`+q/(ρ_i Δx²)` and `−q/(ρ_j Δx²)`; the conserved quantity across densities is
therefore **joules** (`totalJoules` sums `E ρ Δx²`), which the tests assert to
float precision. The explicit stability bound is taken as the *minimum* over
every material on the grid. Flow obeys a **same-material-only rule**: mass
moves between cells of one material or into empty cells (which adopt the
mover's index); a cell of another material is a rigid wall and a floor. There
is deliberately no mixing, wetting or displacement between materials — melt
flows *over* the toast, never into it. The toast preset itself is honest
bookkeeping, not new physics: toast is simply a material whose melting band
(400–410 °C) sits above the 350 °C heater clamp, so it conducts and warms but
cannot enter its softening band at all, in any scene, even under a max-power
grill aimed straight at it. Steel mould walls (1450–1460 °C) are rigid for the
same reason.

**Known simplifications** (all deliberate): 2D; constant density (no
expansion/contraction, so ice ≈ water density here); single conductivity per
material; the mushy zone of ice is an artificial ±0.5 °C band (pure substances
melt at a point, which a fixed grid cannot represent); "melting cheese" is
really fat softening — its latent heat is an *effective* value; no surface
tension, no browning, no water drying out of the food, so a cheese surface gets
hotter than it would in a kitchen; the air takes heat by convection only; boiling is modelled as a pure enthalpy cap with mass
loss, not bubble or nucleation dynamics.

**Validation.** The conduction + phase-change core is benchmarked against
the closed-form solution of the one-phase Stefan problem (a wall held at
60 degC melting a 1D column initially at the solidus). The test solves the
transcendental equation for the front constant (lambda = 0.553 at Ste = 0.75)
and checks the simulated melt front against s(t) = 2 lambda sqrt(alpha t):
observed error is 0.1% at t = 500 s, 0.6% at 1000 s and 0.5% at 2000 s on
1 mm cells, asserted at < 1.5% (tests/stefan.test.ts). The front is measured
from the wall node, the centre of the pinned cell 0; the larger errors quoted
by earlier versions of this README (2.8% falling to 1.9%) came from measuring
from that cell's outer edge, a half-cell (0.5 mm) offset, not from the mushy
band.

The freezing direction gets its own **two-phase Stefan benchmark**
(tests/stefan_two_phase.test.ts): a superheated liquid against a sub-freezing
wall, so *both* phases are thermally active. The front constant solves the
two-Stefan-number transcendental equation
`St_s/(e^{l^2}erf l) − St_l (c_s/c_l) nu/(e^{(l nu)^2}erfc(l nu)) = l sqrt(pi)`;
the simulated freeze front lands within 2% of analytic (observed 1.2% at
t = 400 s, 0.5% at 800 s and 0.1% at 1500 s, lambda = 0.239), measured from
the wall node as in the melt benchmark; the earlier 6.1% / 2.6% figures were
the same half-cell measurement offset.

## Architecture

```
src/core/       pure, DOM-free, unit-tested physics
  materials.ts  seven presets + substrates + withOverrides (approx. constants)
  enthalpy.ts   h <-> T mapping, liquid fraction, boil threshold
  grid.ts       struct-of-arrays grid (mass, enthalpy, per-cell material)
  heat.ts       explicit conduction (harmonic-mean mixed faces) + stability
  boiling.ts    pure per-cell vaporisation cap (mass loss, conserved)
  viscosity.ts  mu(T) and flow mobility
  flow.ts       gravity + lateral-creep automaton (same-material rule)
  sim.ts        orchestrator: heater, ambient, pour source, mould walls,
                boiling, sub-stepping, the energy ledger and stats
src/render/     pure rasterisers: section.ts (the section drawing) on top of
                renderer.ts and views.ts (colour of a cell)
src/charts/     heating curve, melted-over-time line, energy flows
src/scenario/   the five experiments; scenario <-> URL/JSON + SimConfig
src/png/        dependency-free PNG encoder (DEFLATE is injected)
src/gif/        dependency-free animated GIF89a encoder (own LZW + palette)
src/ui/         page, styles, typeface and the wiring between them
scripts/        headless exporter of the pictures (node scripts/export-frames.ts)
tests/          vitest tests over everything except the wiring of the page
```

Design rule: everything that computes is pure and tested; the browser layer
only wires sliders to a `Sim` and blits pixels. The README screenshots are
rendered by the same `renderSection` the app uses.

## Safety & privacy

Runs entirely in your browser, whether from the
[live build](https://leo-y-zhang.github.io/MeltSim/) (static files on GitHub
Pages) or the local Vite dev server. No network calls after the page loads, no
analytics, no external assets; the typeface comes with the page. Runtime dependencies: **zero**
(TypeScript/Vite/Vitest are dev-only).

## Roadmap

- Flow by lubrication theory instead of a rule, checked against Huppert's
  solution for a spreading puddle.
- Buoyant convection within the melt.
- Pseudo-3D height-shaded view.

Done:

- ~~Two-material scenes (cheese on toast: substrate that never melts)~~ — 0.2.0.
- ~~Solidification scenarios (pour hot material into a cold mould)~~ — 1.0.0.
- ~~Boiling cutoff with mass loss above the boiling point~~ — 1.0.0.
- ~~Two-phase Stefan benchmark (superheated liquid AND cold wall)~~ — 1.0.0.

## License

Proprietary, source-available. Copyright (c) 2026 Leo Y. Zhang. All rights
reserved. You may read the source and run it locally to evaluate it; no other
rights are granted. See [LICENSE](LICENSE) for the full terms.

The typeface National Park (`src/ui/fonts/`) is not part of that: it is under
the SIL Open Font License 1.1, see [OFL.txt](src/ui/fonts/OFL.txt).
