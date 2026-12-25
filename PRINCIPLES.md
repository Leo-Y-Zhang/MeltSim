# Principles
Checked: 2026-12-25

One page for the next person who changes this code, and for anyone asked to explain it.

## Product principles
- It shows how things melt, freeze and boil: heat goes in, and for a long time the temperature hardly rises. It is for
  learning, not for designing anything.
- The heat side is compared with answers known from a formula. The flowing side is a simple rule for how melt creeps, and
  it makes no claim about real speed.
- Material numbers are rounded. They are not reference data, and "melting" cheese is really fat that softens.
- It runs in the browser and calls nobody after the page has loaded.
- Left out on purpose: three dimensions, growth and shrinking, bubbles, browning, mixing of two materials.

## Design principles
- A cell stores heat, not temperature. Melting, freezing and the long pause in between come out of one curve, with no
  special case, `src/core/enthalpy.ts`.
- What leaves one cell enters its neighbour, counted in joules, so two materials of different density still add up,
  `diffuse` in `src/core/heat.ts`.
- The time step is cut into pieces small enough for the worst material and the strongest cooling in the scene,
  `stableDt` in `src/core/heat.ts`.
- Every joule over the edge is booked under its own name: heater, air, poured, mould, vapour, `src/core/sim.ts`.
- The core knows no page. The bench, the charts and the pictures in the README run the same code,
  `scripts/export-frames.ts`.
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
| Heat is lost or made where two materials of different density touch | The joules of a mixed closed box must stay the same | `tests/multimaterial.test.ts::conserves joules (not raw fill-weighted enthalpy) on a mixed insulated grid` |
| The time step is too long for one material or for strong cooling, and cells get hotter than anything around them | The step looks at the melting band and at the air as well. A cold block in a warm room may never get warmer than the room | `tests/sim.test.ts::keeps the discrete maximum principle with a strong ambient exchange`, `tests/heat.test.ts::evens out a nearly uniform block of every material inside its melting band` |
| Boiling takes away water and forgets the heat that leaves with it | Heat in minus heat out must equal the heat that is stored | `tests/boiling.test.ts::closes the energy ledger to float precision (in - out == stored delta)` |
| How far a puddle spreads depends on the speed slider and on the screen, as it did when each picture moved the melt at least once | The melt moves once for every 2 simulated seconds, and time that is left over is kept for the next move. The same hour in steps of 1/60 s, 0.5 s and 2 s must cover the same floor. The old rule turned the test red: 24, 24 and 18 cells | `tests/sim.test.ts::spreads the melt equally far in the same hour, however it is cut into steps` |
| The reading "molten" counts the toast or the mould as well, and liquid cheese on toast shows 47 % | It counts the chosen material alone. Counting everything turned both tests red | `tests/sim.test.ts::reads 100 % molten when all the cheese is liquid, whatever it lies on`, `tests/source_mould.test.ts::the mould does not count` |
| Steps longer than 120 simulated seconds move the melt less than they should, because one step makes at most 60 moves, so that the page does not freeze. The slider at its end gets there only on a screen below 33 pictures a second; a shared link can ask for more speed | Nothing. The heat is still right | OPEN: hold the speed at what the page can show, and say so beside the slider |
| The melting heat of cheese or chocolate is typed wrongly and the scene looks as good as before | Only ice is compared with a known value. Cheese with twice its melting heat, or chocolate with half, left all tests green | OPEN: name a source beside each number, and test the number against it |
