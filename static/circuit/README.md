# Circuit Bench

A DC circuit builder and multimeter safety trainer that runs entirely in the browser.

- `/` (the site's front page) and `/tools/circuit/bench` are the editor and meter. Its top bar links to the Guide (`/guide`) and Learning Resources (`/resources`, formerly Old assignments at `/old`, which redirects); a `#/...` hash from the old home page forwards to `/resources`.
- `/tools/circuit` is the about page.
- `/tools/circuit/debug` is the solver debug page (paste circuit JSON, see every value).

## Using the bench

**Practice** (top bar) is for the final: every resistance is given; find each resistor's voltage and current. Pick **Series-parallel** (five shapes, fresh values each time), **Loaded divider (bleeder)** (laid out like Floyd Fig. 6-28; the book's own numbers come first, then new ones), **Wheatstone bridge**, or **the circuit on the board**. The card lists each resistor with V and I boxes, then R_T and I_T, then the voltage to ground at each lettered point (V_A, V_B, and V_out = V_A − V_B for the bridge). **Letter a point** labels junction dots A, B, … so a circuit you drew asks for them too. The table follows the board: add a branch and it gets rows.

- **Check** marks each box (right within 1.5 %, "close" within 5 %, wrong units and prefix slips called out; on a bridge, a box reached by subtracting V_A and V_B also allows for those two rounded to 3 figures, so 2.65 − 2.71 = −0.06 V counts for −63.8 mV, sign included) and gives a words-only hint for the box you click, from the reduction (in series: same current; across the same two points: same voltage).
- **Check my work** tests your numbers against each other, not against the answers: Ohm's law on each part, the currents in and out at each point, and the drops around each loop. It allows for answers rounded to 3 figures, including in-between values rounded on paper, so right working never shows up as a mismatch.
- **Show answers** puts the answer under each box. While practising, the meter, Show values, part details, tool panels and tooltips are covered; **Let me measure** uncovers them.
- **Step by step** (the card's second tab) asks one thing at a time in the book's order, with the parts it's about lit up on the board: combine from the far end (Fig. 6-28: R_a = R3 ∥ RL2, R_b = R2 + R_a, R_c = RL1 ∥ R_b, R_T = R1 + R_c), I_T, then back out (a series group hands its current on, so ask each part's voltage; a parallel group hands its voltage on, so ask each branch's current), naming a group's voltage as V_A or V_B when it runs from that point to ground. A bridge with a load goes by Thevenin: load out, V_A and V_B, V_th, supply shorted, R1 ∥ R2 and R3 ∥ R4, R_th, the load's current and voltage, V_A and V_B with it back, then each arm. **Hint** is words only; the formula with the numbers shows after Check or **Show me**. Each answered step fills its boxes in the table. Steps follow the board, so edits start them over (`js/core/guided.js`, tests in `tests/circuit/guided.test.mjs`).
- **Mock final**: the top of the Practice menu links to the mock final in Chapter 6 Final Prep (`/resources#/ch6`, `static/ch6/`), where you pick the number of questions, a time limit and the topics. The bench's own three-circuit mock final was removed; a practice saved in the middle of one comes back as ordinary practice.
- **Weak spots**: every Check, and every guided step counts toward a kind of skill ("Bleeder: load currents", "Bridge: Thevenin (V_th and R_th)", "Series-parallel: parallel branch currents"). The Practice menu lists the five most missed, each with **Practice this** (a new circuit of that kind, step by step). Saved in this browser; **Clear weak spots** resets the list. Tests: `tests/circuit/mock.test.mjs`.
- **Shape** buttons change the dealt circuit: the divider gets **+ Add a tap** / **− Remove a tap** (a new tap goes just above the bleeder, with values in its range) and a **Load on A/B/…** switch per tap; the bridge asks "Add a load resistor across the middle?" before it's dealt, and its card can add or take out that load. With a load across A–B the card adds the Thevenin rows V_th (load out, V_A − V_B) and R_th (load out, supply shorted). Roles (bleeder, load) are worked out from the board, so they stay right after edits and undo. Anything else, such as an extra branch, is drawn with the normal tools; the table follows.
- The reducer (`js/core/reduce.js`) combines from the far end like the book (Fig. 6-28: R3 ∥ RL2, + R2, ∥ RL1, + R1), then works back out to every V and I. A bridge with a load across the middle isn't series-parallel; the table still works (answers come from the solver) and says to use Thevenin. Tests: `tests/circuit/reduce.test.mjs`, `tests/circuit/practice.test.mjs`.

**Calculator** (the calculator icon in the top bar, next to Practice) opens a floating calculator. It's hidden until you press the icon, and hidden again on every page load; the icon or its × closes it. Drag its header to move it; the bench remembers where.

- **Number pad:** while it's open, number-pad keys type into it from anywhere on the page, with Num Lock on or off (keys are read by physical key, `event.code`, so Num Lock off still gives digits and the point). The exception is a text box with the cursor in it, such as a Practice answer box: there the number pad types into the box as usual. Number-pad Enter is =.
- **Rest of the keyboard,** once it has focus (click it, or use the number pad): digits, `.` `+` `-` `*` `/` `^` `(` `)`, Enter or `=`, Backspace, Esc or Delete to clear, `E` for EE, `Q` for x², `R` for 1/x, `@` for √ (the last three are Windows Calculator's keys), `A` for Ans. While it has focus the bench's own shortcuts (R, W, Delete, Esc) are paused; click the board to get them back.
- **How it works:** you type a whole expression, like a TI-30XS, and = works it out with the order of operations. Missing `)` are closed for you, `2(3)` multiplies, and an operator right after an answer carries on from it (`Ans×`). Keys: x², √, 1/x, EE (`4.7 EE 3` is 4,700; `E3` alone is 1,000), ( ), Ans, ⌫, C, and a number pad laid out like a real one.
- **Results:** 10 significant figures with commas, E notation below 0.001 and from 10 billion up (`5.56E−4`). Errors are in words ("Can't divide by zero.") and leave your entry so you can fix it with ⌫.
- **Choices I made:** no engineering prefixes (k, m, µ) in or out, so converting prefixes stays your job, as on a real calculator; no e^x or trig (DC circuits don't need them); nothing is saved except the panel's position. Logic: `js/core/calc.js` (tests in `tests/circuit/calc.test.mjs`); the panel and key routing: `js/views/calculator.js`.

1. Pick a part on the left, then click the board to place it. Press R to rotate before or after placing.
2. Drag from one pin to another to wire them. Dropping a wire on another wire tees into it; clicking empty board adds a corner.
   Dropping a part onto a wire joins it: with both pins on the wire it's spliced in series (the wire between its pins goes away), with one pin it's teed in, and a pin dropped on another pin is linked to it. Only pins with no wire of their own are joined, so moving a wired part never adds connections. Circuit check flags a part that only looks connected, with a **Connect it** button (`js/core/splice.js`, tests in `tests/circuit/splice.test.mjs`).
3. Click a part to set its value. Type `4.7k`, `4k7`, `220` or `1M`, or pick a standard E12/E24 value.
   To copy a part, select it and press Ctrl+C (or **Copy** in its settings), then Ctrl+V (or the **Paste** tool at the end of the parts list) and click the board; R rotates the copy first, Esc cancels. Ctrl+X cuts. The copy keeps its values; a Req block brings everything inside it. Names stay unique across every level (a pasted Req block's inner resistors are renamed too), cut and paste gives a part its own name back, and the load mark stays with the original. Wires and junctions aren't copied, and inside a Req block only resistors and blocks paste. With page text selected, Ctrl+C copies the text as usual (`js/core/clipboard.js`, tests in `tests/circuit/clipboard.test.mjs`).
4. Drag the red and black probes from the meter panel onto pins or wires. Click the dial and jacks to set the meter up.
5. To measure current, select a wire, press **Cut wire**, and put the probes on the two cut ends.

The circuit autosaves in the browser. **Share** copies a link that holds the whole circuit. A link ending in `#ex=divider` (or another example's name) opens that example, asking first if it would replace a circuit; the study guide's "Open this … on the bench" buttons use these.

**Show formulas** (top bar) adds the formula behind the reading under the meter, with this circuit's numbers, colored R blue, I green, V red:

- volts across a resistor: V = I × R, plus P = V × I
- volts across a supply: its terminal voltage, V_set − I × r_internal
- volts between any two other points: V_red − V_black, each measured from ground
- current through a cut wire: I = V ÷ R for a resistor in series with the meter
- ohms: R = V ÷ I, from the meter's own test source

**Tool panels** sit under the meter and appear when the circuit has something they explain. They're built in `js/views/tools.js` from pure analysis modules:

- **Total resistance** (`js/core/reduce.js`, the same reducer Practice uses): a collapsed card at the top of the panels whenever the board has a DC supply; **Show R_T** expands it. It gives R_T (what the supply sees), then each combine step from the far end (R_a = R3 + R4, R_b = R2 ∥ R_a, R_T = R1 + R_b), then I_T. Each step number lights that step's parts on the board (a part inside a Req block lights the block); **Light the steps on the board** starts at step 1, **Next step** moves on, **Done** clears it. With **Show formulas** each step adds its arithmetic (two in parallel as product over sum, three or more as 1 ÷ (1 ÷ R + …)) and I_T = V_S ÷ R_T, with the supply's internal resistance r added when it has one. With **Let me guess first** R_T is a guess first; the steps and the I_T guess appear once it's checked or shown. Choices I made: a part that carries no current (shorted, or hanging off one end) is named and left out; a circuit that isn't series-parallel, or has parts other than resistors and one voltage supply, says why instead; a Req block whose Req hasn't been checked yet blocks the card, since the steps would give it away; covered while practising, like every panel. Tests: `tests/circuit/totals.test.mjs`.

- **Wheatstone bridge** (`js/core/bridge.js`): found from the wiring (a supply with two legs, each one part from the top rail to a midpoint and one from the midpoint to the bottom rail), so a hand-drawn bridge works too. Roles go in reading order: the leg whose top part has the lower id is the left leg (R1 over R2, midpoint A). It shows the ratios R1 ÷ R2 and R3 ÷ R4, Balanced or Not balanced (ratios within 0.001 %, tight enough for a strain gauge), the open-circuit output V_A − V_B = V_s × (R2 ÷ (R1 + R2) − R4 ÷ (R3 + R4)) using the supply's actual terminal voltage, a note when something across A–B loads it, and any one resistor solved for balance with a button that sets it. Tests: `tests/circuit/bridge.test.mjs`.

- **Loaded divider** (`js/core/divider.js`): needs a resistor marked as the load (inspector: **This is the load**, stored as `params.load`, one per circuit; the schematic tags it LOAD). When the load sits across the bottom of a divider (supply + → one resistor → the load, with an optional bleeder across it → supply −) it shows V_out with no load and with the load, I_B, I_L and I_T, how far the load pulls V_out down, and V_out for no load, 10 × R_B, R_B and R_B ÷ 10. The no-load and what-if values come from extra solves with the load removed or changed, so a battery's internal resistance is always included. A load anywhere else just gets its V, I and P. Tests: `tests/circuit/divider.test.mjs`.

- **Thevenin equivalent** (`js/core/thevenin.js`): a collapsed card under the meter whenever the board has a source; **Open** expands it. Terminals are the load's two ends (A is the higher-voltage end) or the two probe points (red is A). Steps: remove the load if it spans A–B; V_th from a solve without it; zero the sources (a voltage source keeps its internal resistance as a short, a current source opens); R_th from a 1 A test current pushed into A, the same method Req blocks use; then the equivalent drawn small, with I_L and V_L for the load and a check against the full circuit. Each step number shows that step on the board: the load is faded and the sources are drawn shorted or open (display-only flags `thGhost` / `thShort`, never saved). Any click on the board returns to editing. It refuses circuits with nonlinear parts (components whose definition sets `nonlinear: true`), and warns when a supply is in current limit. Tests: `tests/circuit/thevenin.test.mjs` (two supplies, a current source, a battery's internal resistance, a bridge seen from its midpoints).

- **Potentiometer** (`js/components/pot.js`, `js/core/pots.js`): a three-pin part, a–w is `pos × R` and w–b is `(1 − pos) × R`, each at least 0.01 Ω (the wiper's contact resistance at the very end, which also keeps the matrix from dividing by zero). Drag the wiper arrow (`data-hit="wiper"`) or use the inspector's slider. It warns when any piece of track carries more than √(P ÷ R). The panel works out from the wiring whether it's a voltage divider (all three pins on different nodes: V_wb, and the unloaded V_ab × R_wb ÷ R) or a rheostat (one end and the wiper; the other end open or tied to the wiper). A pot needs only two of its pins wired before the "isn't connected" warning stops (`minPins: 2`). Tests: `tests/circuit/pot.test.mjs`.

- **LED** (`js/components/led.js`, `js/core/ledcalc.js`): anode a, cathode k. Off it's 1 GΩ; on it's its forward voltage V_f in series with 0.1 Ω, so it drops about V_f whatever the current, the way the textbook treats it (the 0.1 Ω changes nothing in 3 figures with a normal series resistor, and keeps a dead short across an ideal supply solvable). The solver starts it off and flips it on or off until the state matches the voltages (the same re-solve loop the supply's current limit uses). It glows on the board, brighter with more current, warns over its rated current (20 mA), and **burns out** over its absolute maximum (30 mA) or past its 5 V reverse rating. The panel shows its state and a series-resistor calculator (next E12 value up, the current and power with it, a power rating with 2× headroom) with a button to set the resistor wired in series with it. Thevenin refuses circuits with LEDs (`nonlinear: true`). Tests: `tests/circuit/led.test.mjs`.
- **Fuse** (`js/components/fuse.js`): intact it's 0.1 V ÷ rating (0.1 Ω for 1 A); blown it's 1 GΩ, so a voltmeter across it reads the full voltage, the way you'd find a blown fuse. It blows when |I| passes its rating (latched in `params.blown`, flashed on the board, **Replace** clears it). The Fuses panel gives each one a verdict: SAFE, NEAR RATING over 80 %, or BLOWN, in the meter fuse check's colors; the meter's own fuses stay separate. When two fuses are over at once, the one furthest over its rating blows first and the circuit is solved again. Tests: `tests/circuit/fuse.test.mjs`.
- **Capacitor** (`js/components/capacitor.js`, `js/core/rc.js`): open at DC (no stamp when `ctx.omega` is 0, and no DC path for the floating-node check). AC plugs in at its stamp: the admittance jωC is already written there for `omega > 0`; `paths()` will need to report a connection for AC too. The RC panel runs Thevenin at the capacitor's pins (with the capacitor as the removed load) to get the voltage it charges toward and the resistance it charges through, then τ = R_th × C, the curves v = V(1 − e^(−t/τ)) and V₀e^(−t/τ), a 1 τ–5 τ table and the voltage at a typed time. The discharge assumes the supply is switched off (a short), through the same R_th. Tests: `tests/circuit/rc.test.mjs`.
- **Transducers** (`js/components/transducers.js`): an RTD, R = R0(1 + αT) with a Pt100's R0 = 100 Ω and α = 0.00385, and a strain gauge, R = R0(1 + GF·ε) with 120 Ω and GF 2. The input (`params.T` in °C, `params.ue` in µε) has a slider in the inspector. Both define `resistance()`, so the bridge finder treats them as arms (never "settable": the sensor is the thing being measured). The Transducer panel shows the input, R or ΔR (5 figures, since a gauge's change is tiny) and, in a bridge, its output with the quarter-bridge estimate V × GF × ε ÷ 4. Tests: `tests/circuit/transducers.test.mjs`.
- **Jumper** (`js/components/jumper.js`): 0 Ω, its pins become one node like a closed switch. The solver adds a "jumpered out" warning when a jumper is what joins both ends of a part (it compares the netlist with and without the jumper); plain wires are left alone so existing circuits keep their messages. Across a supply it's called a short. Tests: `tests/circuit/jumper.test.mjs`.
- **Wire colors**: a wire's optional `color` (red, black, blue, yellow, green, orange, white; none means auto). With **Wire colors** on (the button under the board), auto wires are red on a supply's + node, black on − and ground, and ink otherwise. Picking a color in a wire's settings turns colors on.
- **Resistor color code** (`js/core/colorcode.js`): decode 3-, 4- or 5-band codes (value, tolerance, in-spec range) and encode a value to 4 and 5 bands, saying when 4 bands have to round it. The card can set the selected resistor to the decoded value. Tests: `tests/circuit/jumper.test.mjs`.
- **3-figure rounding**: `formatEng` rounds an exact half up (4465 Ω → 4.47 kΩ), matching the study guide; it nudges by 10⁻¹² before rounding because 4.465 is 4.46499… in binary.
- **Burning out and blowing** (`js/core/trips.js`): a part's `trip(result, params)` reports when it's past a limit. After every change the bench solves (with the meter in, if the probes are placed), latches the worst trip into the part's params, re-solves and repeats, then says what happened. It's part of the same undo step as the change that caused it.

**Let me guess first** (top bar, off by default, remembered) hides each panel answer behind a box with Check and Show me. A guess is right within 1 %; a wrong one gets a words-only hint (wrong sign, a power of 10 off, close, or the panel's own hint). The answer stays revealed until its value changes, so editing the circuit asks for a new guess. Req blocks keep their own check, which is always on. With **Show formulas** on, each revealed answer also shows its formula with the numbers.

Values come from the solve with the meter in the circuit, so they agree with the display. Nothing shows for a setup mistake (the warnings cover those) or for a part inside a Req block whose Req isn't checked yet. Each formula links to the DC Circuits study guide's formula page (`/guide#/study/dc-circuits/formulas/<id>`). The logic is `js/core/explain.js`, tested in `tests/circuit/explain.test.mjs`.

**Req blocks** (the **Req block** tool) are for working series-parallel circuits by hand. A block sits on the board like one resistor (dashed outline, labelled `Req = ?`). Double-click it, or press **Open**, to open a window with its own small board between ports A and B; build any mix of resistors and further Req blocks in there. Close it and the block is one resistor in series again.

- The student types the Req they calculated and presses **Check** (1% tolerance). A wrong answer gets a hint in words only, never the formula. **Show me** reveals it instead.
- Until Req checks out, every part inside shows `I ?  V ?`. After it checks out, each part shows its current (green) and voltage (red), and the window lists the KCL lines at A and B and the KVL line for each path from A to B, each ticked when it balances.
- Change anything inside and the block locks again, so the student can predict the new Req.
- The meter's probes work inside a block. **Show inside on board** draws the block's inside in a bubble above it on the main board.
- Colors across the bench: resistance blue, current green, voltage red. A resistor or block shows its name and resistance above it, and its current (with a direction arrow) over its voltage drop ΔV below it, so labels stay about as wide as the part. When another resistor sits right below (parallel rows), current and drop share one line instead. On the main board those show while **Show values** is on; inside a block they always show.
- Labels never overlap. A part's text comes in blocks (the name and value; the current and drop). A block that would cover another label, another part or a connection dot moves to the nearest clear spot, right beside its part if there's room, otherwise further out with a thin leader line and arrow pointing back at its part (also when it lands nearer another part than its own). Parts already on the board keep their labels where they were; the part added later is the one whose labels move (`js/views/labels.js`, sizes estimated from the fonts, tests in `tests/circuit/labels.test.mjs`).

Under the hood, `buildNetlist()` flattens each block before solving: inner parts become `Req1/R2`, and two hidden wires join `Req1.a` and `Req1.b` to the inner ports. `js/core/blocks.js` works out Req (a 1 A test source between A and B), grades guesses and builds the KCL/KVL lines; `tests/circuit/blocks.test.mjs` checks them against the hand calculation.

**Teacher demo** (Examples menu, or `/tools/circuit/bench#demo`) loads one board and walks through eleven setups: voltage done right, reversed leads, current through a cut wire, an ammeter across a supply, the red lead left in mA, the wrong current jack, a resistor over its power rating, ohms on a live circuit, in-circuit ohms, and lifting a leg. The steps live in `js/demo.js`; `tests/circuit/demo.test.mjs` checks that each step's on-screen text matches what the engine actually shows.

It's plain ES modules, with no build step and no dependencies. The model and solver code never touches the DOM, so it runs under Node.

## Run the tests

From the repo root:

```
node --test
```

Tests live in `tests/circuit/`, outside `static/`, so they aren't served.

## How it fits together

```
js/core/complex.js     tiny complex-number class (DC uses im = 0; AC will use the rest)
js/core/units.js       parse "4.7k" / "4k7" / "100m"; format "4.70 kΩ"
js/core/netlist.js     circuit model, union-find node building, save/load
js/core/mna.js         the MNA matrix, stamp helpers, Gaussian elimination with partial pivoting
js/core/solver.js      solve(circuit, { freq }) → node voltages, part currents and power, issues
js/core/share.js       circuit ↔ compressed URL hash
js/core/blocks.js      Req blocks: scopes, Req, guess grading, KCL/KVL lines
js/core/explain.js     "Show formulas": the formula behind a meter reading, with the circuit's numbers
js/core/bridge.js      Wheatstone bridge: find it from the wiring, balance, unknown resistor, output
js/core/divider.js     the load resistor and the loaded divider with a bleeder
js/core/thevenin.js    Thevenin's theorem step by step: V_th, R_th, the equivalent and the load current
js/core/pots.js        how a potentiometer is wired: voltage divider or rheostat
js/core/ledcalc.js     LED series resistor: R, the next standard value, current and power
js/core/trips.js       parts that burn out or blow: find the worst, latch it, re-solve
js/core/rc.js          RC charging: R and V from Thevenin at the capacitor, τ, the curves
js/core/colorcode.js   resistor color code: decode and encode
js/core/reduce.js      series-parallel reduction from the far end, then back out to every V and I
js/core/practice.js    Practice: the table, marking, words-only hints, "Check my work" (Ohm, KCL, KVL)
js/core/guided.js      Practice step by step: the steps in the book's order (reduce, or Thevenin for a loaded bridge)
js/core/practice-circuits.js  the circuits Practice deals: series-parallel shapes, the bleeder (any number of taps), the bridge
js/views/practice.js   the Practice card and the chooser
js/views/tools.js      tool panels under the meter, and the "Let me guess first" answer rows
js/core/calc.js        the calculator: what each key does, evaluating the expression, showing the result
js/views/calculator.js the calculator panel, and routing number-pad keys to it
js/components/*.js     one file per part type
js/components/registry.js   the list of part types
js/meter/meter-model.js     puts the meter into the circuit as real parts and reads it
js/meter/fuse.js            SAFE / OVER SPEC / SURVIVABLE ≤30 s / FUSE BLOWS
js/meter/mismatch.js        setup mistakes: lead in the wrong jack, ammeter across a part, ohms on a live circuit…
js/views/symbols.js         part geometry, symbols, wire routing, color bands
js/views/schematic.js       renders the board, finds what's under a point
js/views/labels.js          keeps labels clear of each other and of parts (leader lines)
js/views/meter-face.js      draws the meter
js/app.js                   editor state, panels, undo, autosave
js/demo.js                  the teacher demo circuit and its steps
meters/fluke-87v.json       meter profile
```

The meter is a circuit element. With both probes placed, it's added to the netlist based on the red lead's jack and the dial: 10 MΩ for volts, a test source for ohms, or fuse plus shunt for the current jacks, whatever the dial says. Then the circuit is re-solved. A blown fuse stays blown until you press **Replace fuse**.

The circuit is plain JSON: `components` (id, type, params) and `wires` (two terminal names such as `"R1.a"`). Wires and closed switches are ideal. The pins they join become one node, and the current in each wire is worked out from the parts around it. A wire with `"cut": true` leaves two open ends.

`solve()` never returns `NaN` or `Infinity`. Anything it can't answer comes back as an issue `{ level, code, message }`, where `level` is `error`, `warning` or `info`.

## Add a component

1. Create `js/components/yourpart.js` exporting a definition. The comment at the top of `registry.js` lists every field. The minimum is `type`, `prefix`, `pins`, `defaults`, `stamp(A, rhs, ctx)` and `pinCurrents(ctx)`.
2. Import it in `registry.js` and add it to the list.

Use the helpers in `mna.js` (`stampAdmittance`, `stampCurrent`, `stampVoltage`) inside `stamp`. For AC parts, read `ctx.omega` and stamp complex admittances. You never need to edit the solver.

## Add a meter

Copy `meters/fluke-87v.json` and edit it: jacks, fuse ratings, shunt resistances, input impedance, the ohms test source, and the dial positions with their display ranges. Each range lists `max`, `decimals`, `unit` and `scale`; the meter auto-ranges to the lowest one that fits. Values marked `"verify": true` came from memory and should be checked against the manual. The editor currently loads the 87V profile by path in `js/app.js`.
