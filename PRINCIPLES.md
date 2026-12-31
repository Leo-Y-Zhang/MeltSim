# Principles
Checked: 2026-12-31

One page for the next person who changes this code, and for anyone asked to explain it.

## Product principles
- It shows how things melt, freeze and boil: heat goes in, and for a long time the temperature hardly rises. It is for
  learning, not for designing anything.
- The heat side is compared with answers known from a formula. The flowing side is a simple rule for how melt creeps, and
  it makes no claim about real speed.
- Material numbers are rounded. They are not reference data, and "melting" cheese is really fat that softens.
- One picture carries the idea: the heating curve, with every cell as a dot on it. What the page says about an
  experiment, a test checks.
- It runs in the browser and calls nobody after the page has loaded.
- Left out on purpose: three dimensions, growth and shrinking, bubbles, browning, mixing of two materials.

## Design principles
- A cell stores heat, not temperature. Melting, freezing and the long pause in between come out of one curve, with no
  special case, `src/core/enthalpy.ts`.
- What leaves one cell enters its neighbour, counted in joules, so two materials of different density still add up,
  `diffuse` in `src/core/heat.ts`.
- The time step is cut into pieces small enough for the worst material and the strongest cooling in the scene,
  `stableDt` in `src/core/heat.ts`.
- Every joule over the edge is booked under its own name: heater, air, poured, mould, vapour, `src/core/sim.ts`. So is
  what the heater was set to give and nothing took: bare plate, and cells at the 350 degree limit.
- Heat goes through the whole surface of a column, however thin the melt on it is, for the heater and for the air alike,
  `share` in `src/core/sim.ts`.
- The core knows no page. The bench, the charts and the pictures in the README run the same code,
  `scripts/export-frames.ts`.
- Solid is hatched and melt is plain, so nobody needs to tell colours apart, `src/render/section.ts`.
- The melt moves by simulated time, never by the number of calls, `step` in `src/core/sim.ts`.
- Numbers from a shared link are pulled into a lawful range, and an unknown material falls back to the default,
  `src/scenario/scenario.ts`.

## Threat model
Worth protecting: the claim that the heat is right. A wrong simulation melts just as prettily, so nobody would report
it. There is no attacker to speak of: no account, no upload, no data of a visitor. Left out on purpose: how fast real
melt flows, and a scene typed into the code by hand.

| What could go wrong | What stops it | Proof |
| :-- | :-- | :-- |
| Heat moves a little too fast or too slowly, so the melt line is in the wrong place and the picture still looks fine | A column that melts from one side against the exact formula within 1.5 %, and one that freezes within 2 % | `tests/stefan.test.ts::tracks the analytic front position within 1.5% after the early transient`, `tests/stefan_two_phase.test.ts::tracks the analytic freeze front within 2% after the early transient` |
| The heater gives 2 % too much and books the same 2 % too much, so the energy display still adds up | The heat that must go in is worked out outside the simulator, for the heater, for cooling in air and for hot water on ice | `tests/energy_budget.test.ts::heater: stored energy rises by flux x heated length x time, through melting`, `tests/energy_budget.test.ts::ambient: a high-conductivity block cools by Newton` |
| Melt runs, most surface cells are only part full, and the heater or the air reaches only their filled part, as up to 1.0.2. The account still adds up | Heat that must go in is counted outside the simulator on the experiments of the page: flux x length x time, and Newton's law over the open surface. What does not arrive is booked and shown. The old code turned the first three and the last of these tests red: 43 % of the grill's heat reached the cheese, and the air took 57 % of its due | `tests/energy_budget.test.ts::cheese on toast: flux x length x time, for twenty minutes`, `tests/energy_budget.test.ts::butter and ice: flux x length that material covers x time`, `tests/energy_budget.test.ts::the 350 degree cap holds, and what it refuses is booked`, `tests/energy_budget.test.ts::at the 350 degree cap the air takes no more than Newton says at 350`, `tests/energy_budget.test.ts::the air takes what Newton says from the whole surface, melt or not` |
| Heat is lost or made where two materials of different density touch | The joules of a mixed closed box must stay the same | `tests/multimaterial.test.ts::conserves joules (not raw fill-weighted enthalpy) on a mixed insulated grid` |
| The time step is too long for one material or for strong cooling, and cells get hotter than anything around them | The step looks at the melting band and at the air as well. A cold block in a warm room may never get warmer than the room | `tests/sim.test.ts::keeps the discrete maximum principle with a strong ambient exchange`, `tests/heat.test.ts::evens out a nearly uniform block of every material inside its melting band` |
| Boiling takes away water and forgets the heat that leaves with it | Heat in minus heat out must equal the heat that is stored | `tests/boiling.test.ts::closes the energy ledger to float precision (in - out == stored delta)` |
| How far a puddle spreads depends on the speed slider and on the screen, as it did when each picture moved the melt at least once | The melt moves once for every fixed stretch of simulated time (0.1 s on the page, 2 s by default), and time that is left over is kept for the next move. The same hour in steps of 1/60 s, 0.5 s and 2 s must cover the same floor. The old rule turned the test red: 24, 24 and 18 cells | `tests/sim.test.ts::spreads the melt equally far in the same hour, however it is cut into steps` |
| The reading "molten" counts the toast or the mould as well, and liquid cheese on toast shows 47 % | It counts the chosen material alone. Counting everything turned both tests red | `tests/sim.test.ts::reads 100 % molten when all the cheese is liquid, whatever it lies on`, `tests/source_mould.test.ts::the mould does not count` |
| A fast speed or a slow device asks for more than one picture can hold, and the page freezes or the melt lags behind the heat | The page steps in pieces of 5 simulated seconds at most and stops when its share of the picture is used up. The clock slows down and the page says so | By hand on 2026-12-31: `?material=gallium&warp=86400&speed=6` kept 29 ms a picture. OPEN: a test in a browser |
| The melting heat of a material is typed wrongly and the scene looks as good as before | Melting must take at least 1.2 times the heat per degree that warming takes. Cheese failed this until version 2: 1500 against 3300 J/(kg K) | `tests/melting_band.test.ts`. OPEN: name a source beside each number, and test the number against it |
| The page promises what the simulation does not show, or names a control that the scene hides | Each experiment is run and held to its sentence, and the text of a visitor's own scene is chosen by what is on the page | `tests/experiments.test.ts` |
| A link opens something other than what was shared: a mould into which nothing is poured, or a bent material without the bend | A mould always has a pour, and the three factors travel in the link and in the file | `tests/scenario.test.ts::a link with scene=mould alone pours the chosen material, hot and liquid`, `tests/scenario.test.ts::through a link and through a file` |
| A link moves the picture for a visitor who asked for less motion, or winds forward and cannot be stopped | One small class decides whether the bench runs, stands or winds. Pause holds all three | `tests/transport.test.ts` |
