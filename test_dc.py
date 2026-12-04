"""DC Circuits & Components study guide: hand-calculated answers, the electrical answer checker,
every generator, the Learn tabs, the formula page and the API.

    py test_dc.py

1. Hand-calculated  fixed givens for every kind of problem, against answers worked out by hand.
2. Checker          prefixes, units, the 1 % tolerance, slips, signs.
3. Generators       200 seeds per kind: valid givens after a JSON round trip, a positive finite answer
                    that grades as right, no formula in the question or hint, worked steps present.
4. Learn + formulas each worked example solves to its hand answer; the formula page has every formula
                    the class needs, unique ids, and links only to sections that exist or are planned;
                    geometry content has no "_" or "^(" (study.js turns those into sub/superscripts).
5. API              end to end through Flask's test client.
"""
import json
import math
import random
import sys

import app as server
from chapters import BY_ID
from core.elec import Elec

sys.stdout.reconfigure(encoding="utf-8")
DC = BY_ID["dc-circuits"]
DC_PROBLEMS = sys.modules["study_dc_circuits"]
GEO = BY_ID["geometry-ch2"]
N = 200
# Sections planned for later phases (formula-page links to them show "coming soon" until they exist).
PLANNED = set()
failures, passed = [], [0]


def check(ok, msg):
    if ok:
        passed[0] += 1
    else:
        failures.append(msg)


def section(title):
    print(f"\n== {title}")


def no_formula(text, where):
    """Same rule as test_problems.py: question screens never show an equation."""
    check(not any(ch in text for ch in "=×÷*/^√²"), f"{where}: shows a formula during the question: {text!r}")


# ------------------------------------------------------------ 1. hand-calculated

HAND = [
    # (type, givens, shown answer, value)  — each value worked out by hand
    ("ohm", {"find": "I", "v": 12, "r": 4700}, "2.55 mA", 12 / 4700),                 # 12 ÷ 4700 = 2.553 mA
    ("ohm", {"find": "R", "v": 12, "i": 0.004}, "3.00 kΩ", 3000),                      # 12 ÷ 0.004
    ("ohm", {"find": "V", "i": 0.025, "r": 220}, "5.50 V", 5.5),                       # 0.025 × 220
    ("power", {"pair": "VI", "v": 12, "i": 0.025}, "300 mW", 0.3),                     # 12 × 0.025
    ("power", {"pair": "IR", "i": 0.02, "r": 100}, "40.0 mW", 0.04),                   # 0.02² × 100
    ("power", {"pair": "VR", "v": 12, "r": 1000}, "144 mW", 0.144),                    # 144 ÷ 1000
    ("series", {"ask": "RT", "v": 13, "rs": [1000, 2200, 3300]}, "6.50 kΩ", 6500),     # 1000 + 2200 + 3300
    ("series", {"ask": "I", "v": 13, "rs": [1000, 2200, 3300]}, "2.00 mA", 0.002),     # 13 ÷ 6500
    ("parallel", {"rs": [1000, 1000]}, "500 Ω", 500),                                  # equal pair: half
    ("parallel", {"rs": [1000, 2000, 2000]}, "500 Ω", 500),                            # 1/(1m + 0.5m + 0.5m)
    ("parallel", {"rs": [100, 220]}, "68.8 Ω", 68.75),                                 # 22000 ÷ 320
    ("vdiv", {"vin": 12, "r1": 1000, "r2": 2000}, "8.00 V", 8),                        # 12 × 2/3
    ("vdiv", {"vin": 24, "r1": 33000, "r2": 5600}, "3.48 V", 24 * 5600 / 38600),       # 3.482 V
    ("idiv", {"it": 0.015, "r1": 8200, "r2": 12000}, "8.91 mA", 0.015 * 12000 / 20200),  # 8.911 mA
    ("idiv", {"it": 0.03, "r1": 1000, "r2": 2000}, "20.0 mA", 0.02),                   # 30 mA × 2/3
    # Wheatstone bridge: R1 over R2 on the left, R3 over R4 on the right, output V_A − V_B
    ("bridge_rx", {"find": "r4", "r1": 1000, "r2": 2200, "r3": 4700}, "10.3 kΩ", 10340),           # 4.7k × 2.2k ÷ 1k
    ("bridge_rx", {"find": "r1", "r2": 1000, "r3": 4700, "r4": 2200}, "2.14 kΩ", 1000 * 4700 / 2200),  # 2136 Ω
    ("bridge_rx", {"find": "r3", "r1": 1000, "r2": 1000, "r4": 1500}, "1.50 kΩ", 1500),          # equal left leg
    ("bridge_out", {"vs": 10, "r1": 1000, "r2": 1000, "r3": 1000, "r4": 1200}, "-455 mV",
     10 * (0.5 - 1200 / 2200)),                                                                   # 5 − 5.4545 V
    ("bridge_out", {"vs": 12, "r1": 2000, "r2": 1000, "r3": 1000, "r4": 1000}, "-2.00 V", -2),    # 4 V − 6 V
    ("bridge_out", {"vs": 12, "r1": 1000, "r2": 2000, "r3": 1000, "r4": 1000}, "2.00 V", 2),      # 8 V − 6 V
    # Loaded divider: 12 V, R1 1k, bleeder 2k, load 2k → R_B || R_L = 1k, V_out 6 V (8 V unloaded)
    ("loaded_vout", {"vs": 12, "r1": 1000, "rb": 2000, "rl": 2000}, "6.00 V", 6),
    ("loaded_vout", {"vs": 24, "r1": 4700, "rb": 10000, "rl": 47000}, "15.3 V",
     24 * (470000 / 57) / (4700 + 470000 / 57)),                                                   # 10k || 47k = 8.246k → 15.29 V
    ("loaded_i", {"vs": 12, "r1": 1000, "rb": 2000, "rl": 2000, "ask": "ib"}, "3.00 mA", 0.003),  # 6 V ÷ 2k
    ("loaded_i", {"vs": 12, "r1": 1000, "rb": 2000, "rl": 2000, "ask": "it"}, "6.00 mA", 0.006),  # 3 + 3 mA
    ("loaded_i", {"vs": 12, "r1": 1000, "rb": 2000, "rl": 6000, "ask": "il"}, "1.20 mA", 0.0012), # 2k || 6k = 1.5k → 7.2 V ÷ 6k
    ("loaded_drop", {"vs": 12, "r1": 1000, "rb": 2000, "rl": 2000}, "2.00 V", 2),                 # 8 V − 6 V
    # Thevenin: 24 V, R1 4k, R2 12k, R3 1k, load 2k → V_th 18 V, R_th 4k || 12k + 1k = 4 kΩ, I_L 3 mA
    ("thev_v", {"vs": 24, "r1": 4000, "r2": 12000, "r3": 1000, "rl": 2000}, "18.0 V", 18),
    ("thev_r", {"vs": 24, "r1": 4000, "r2": 12000, "r3": 1000, "rl": 2000}, "4.00 kΩ", 4000),
    ("thev_il", {"vs": 24, "r1": 4000, "r2": 12000, "r3": 1000, "rl": 2000}, "3.00 mA", 0.003),
    ("thev_v", {"vs": 12, "r1": 1000, "r2": 1000, "r3": 470, "rl": 1000}, "6.00 V", 6),
    ("thev_r", {"vs": 12, "r1": 1000, "r2": 1000, "r3": 470, "rl": 1000}, "970 Ω", 970),            # 500 + 470
    ("thev_il", {"vs": 12, "r1": 1000, "r2": 1000, "r3": 470, "rl": 1000}, "3.05 mA", 6 / 1970),    # 6 ÷ 1970 Ω
    # Potentiometers
    ("pot_div", {"vs": 12, "r": 10000, "frac": 0.3}, "3.60 V", 3.6),                              # 30 % of 12 V
    ("pot_div", {"vs": 5, "r": 1000, "frac": 0.75}, "3.75 V", 3.75),
    ("pot_rheo", {"vs": 12, "rs": 470, "r": 1000, "frac": 0.5}, "12.4 mA", 12 / 970),             # 470 + 500 Ω
    ("pot_range", {"vs": 12, "rs": 470, "r": 1000, "ask": "max"}, "25.5 mA", 12 / 470),           # 12 ÷ 470
    ("pot_range", {"vs": 12, "rs": 470, "r": 1000, "ask": "min"}, "8.16 mA", 12 / 1470),          # 12 ÷ 1470
    # LEDs: red 2.0 V, green 2.2 V, blue and white 3.2 V
    ("led_r", {"vs": 9, "color": "red", "if": 0.02}, "350 Ω", 350),                                # 7 V ÷ 20 mA
    ("led_r", {"vs": 5, "color": "blue", "if": 0.015}, "120 Ω", 120),                              # 1.8 V ÷ 15 mA
    ("led_i", {"vs": 12, "color": "green", "r": 470}, "20.9 mA", 9.8 / 470),                       # 9.8 V ÷ 470 Ω
    ("led_p", {"vs": 12, "color": "white", "if": 0.02}, "176 mW", 0.176),                          # 8.8 V × 20 mA
    # Fuses
    ("fuse_i", {"vs": 12, "r1": 24, "r2": 48}, "750 mA", 0.75),                                    # 0.5 + 0.25 A
    ("fuse_fault", {"vs": 12, "r1": 10, "r2": 14, "rating": 1}, "1.20 A", 1.2),                    # 12 ÷ 10 once R2 shorts
    ("fuse_size", {"vs": 12, "r1": 24, "r2": 48}, "1.00 A", 1),                                    # 1.25 × 0.75 = 0.9375 → 1 A
    ("fuse_size", {"vs": 12, "r1": 10, "r2": 30}, "2.00 A", 2),                                    # 1.6 A × 1.25 = 2.0 → 2 A
    # RC: τ = R × C; charging V(1 − e^(−t/τ)); discharging V e^(−t/τ)
    ("rc_tau", {"r": 10000, "c": 100e-6}, "1.00 s", 1),
    ("rc_tau", {"r": 4700, "c": 220e-6}, "1.03 s", 4700 * 220e-6),                                 # 1.034 s
    ("rc_charge", {"r": 10000, "c": 100e-6, "vs": 12, "n": 1}, "7.59 V", 12 * (1 - math.exp(-1))),  # 63.2 % of 12 V
    ("rc_charge", {"r": 10000, "c": 100e-6, "vs": 12, "n": 2}, "10.4 V", 12 * (1 - math.exp(-2))),  # 86.5 %
    ("rc_discharge", {"r": 10000, "c": 100e-6, "vs": 12, "n": 0.5}, "7.28 V", 12 * math.exp(-0.5)),
    ("rc_full", {"r": 1000, "c": 470e-6}, "2.35 s", 2.35),                                         # 5 × 0.47 s
    # Transducers: Pt100 α 0.00385; strain gauge R0 (1 + GF ε)
    ("rtd_r", {"r0": 100, "t": 100}, "139 Ω", 138.5),                                             # 100 × 1.385
    ("rtd_r", {"r0": 1000, "t": 25}, "1.10 kΩ", 1096.25),
    ("rtd_t", {"r0": 100, "r": 119.25}, "50.0 °C", 50),                                           # 0.1925 ÷ 0.00385
    ("rtd_t", {"r0": 100, "r": 80.75}, "-50.0 °C", -50),
    ("sg_dr", {"r0": 120, "gf": 2.0, "ue": 500}, "120 mΩ", 0.12),                                 # 120 × 2 × 500 µ
    ("sg_out", {"r0": 120, "gf": 2.0, "ue": 1000, "vs": 10}, "-5.00 mV", 10 * (0.5 - 120.24 / 240.24)),   # −4.995 mV
    ("sg_out", {"r0": 350, "gf": 2.0, "ue": -500, "vs": 5}, "1.25 mV", 5 * (0.5 - 349.65 / 699.65)),     # +1.2506 mV
    # Color code and jumpers
    ("cc_4band", {"bands": ["yellow", "violet", "red", "gold"]}, "4.70 kΩ", 4700),               # 47 × 100
    ("cc_4band", {"bands": ["brown", "black", "orange", "silver"]}, "10.0 kΩ", 10000),           # 10 × 1000
    ("cc_4band", {"bands": ["green", "blue", "gold", "gold"]}, "5.60 Ω", 5.6),                   # 56 × 0.1
    ("cc_5band", {"bands": ["orange", "orange", "white", "brown", "brown"]}, "3.39 kΩ", 3390),   # 339 × 10
    ("cc_tol", {"bands": ["red", "red", "brown", "gold"]}, "231 Ω", 231),                        # 220 + 5 %
    ("jumper_i", {"vs": 12, "rs": [1000, 2000, 3000], "j": 2}, "3.00 mA", 0.003),                # 12 ÷ (1k + 3k)
]


def hand_tests():
    section("1. HAND-CALCULATED ANSWERS")
    for tid, params, shown, value in HAND:
        t = DC.by_type[tid]
        check(t.valid(params), f"{tid} {params}: fails valid()")
        a = t.solve(params).answer
        check(abs(a.value - value) <= 1e-9 * abs(value), f"{tid} {params}: {a.value}, hand answer {value}")
        check(a.shown() == shown, f"{tid} {params}: shown {a.shown()!r}, expected {shown!r}")
        check(a.check(shown)["status"] == "correct", f"{tid} {params}: its own {shown!r} doesn't grade as right")
    print(f"  {len(HAND)} problems match the hand answers")


# ------------------------------------------------------------------ 2. checker

def checker_tests():
    section("2. CHECKER")
    cases = 0

    def expect(ans, raw, want, needle=None):
        nonlocal cases
        cases += 1
        got = ans.check(raw)
        ok = got["status"] == want and (needle is None or needle.lower() in (got["message"] or "").lower())
        check(ok, f"{raw!r} -> {got['status']} ({got['message']}), expected {want}" + (f" with {needle!r}" if needle else ""))

    r = Elec(4700, "resistance")
    for raw in ("4.7k", "4700", "4.7 kΩ", "4.7 kohm", "4.7 kilohms", "4,700", "4.7e3", "4.7 x 10^3", "4.70 kΩ", "4.7K"):
        expect(r, raw, "correct")
    expect(r, "4.7", "incorrect", "power of 10")
    expect(r, "4.7 mA", "incorrect", "wrong kind of unit")
    expect(r, "47k", "incorrect", "power of 10")
    expect(r, "four point seven", "unparsed")
    expect(r, "", "unparsed")
    expect(r, "-4.7k", "incorrect", "positive")

    i = Elec(12 / 4700, "current")                    # 2.553 mA
    for raw in ("2.55 mA", "2.55m", "2.553 mA", "0.00255", "2550 uA", "2550 µA", "2.53 mA", "2.57 mA"):
        expect(i, raw, "correct")
    expect(i, "2.5 mA", "incorrect", "close")
    expect(i, "2.55", "incorrect", "power of 10")
    expect(i, "2.55 mV", "incorrect", "wrong kind of unit")
    expect(i, "3 mA", "incorrect")

    big = Elec(4.7e6, "resistance")
    expect(big, "4.7 Mohm", "correct")
    expect(big, "4.7 mohm", "incorrect", "prefix case")

    signed = Elec(-0.25, "voltage", signed=True)
    expect(signed, "-0.25", "correct")
    expect(signed, "-250 mV", "correct")
    expect(signed, "0.25", "incorrect", "wrong sign")

    slip = Elec(8, "voltage", slips=[(4, "That's the drop across R1.")])
    expect(slip, "4 V", "incorrect", "drop across R1")

    zero = Elec(0, "voltage", signed=True)
    expect(zero, "0", "correct")
    expect(zero, "0 V", "correct")
    expect(zero, "0.1", "incorrect")

    check(Elec(0.5, "current").shown() == "500 mA", "500 mA")
    check(Elec(24, "voltage").shown() == "24.0 V", "24.0 V")
    check(Elec(3600, "power").shown() == "3.60 kW", "3.60 kW")
    check(Elec(68.75, "resistance").unrounded() == "68.75 Ω", "unrounded 68.75 Ω")
    check(Elec(500, "resistance").unrounded() is None, "no unrounded for an exact 500 Ω")
    print(f"  {cases} checker cases")


# --------------------------------------------------------------- 3. generators

def generator_tests():
    section(f"3. GENERATORS ({N} seeds per kind)")
    for t in DC.types:
        rng = random.Random(f"dc:{t.id}")
        seen = {}                                     # quantity -> (smallest, largest) answer
        for k in range(N):
            p = json.loads(json.dumps(t.generate(rng)))
            where = f"{t.id} seed {k} {p}"
            check(t.valid(p), f"{where}: fails valid() after JSON")
            v = t.view(p)
            no_formula(v["text"], where + " text")
            no_formula(v.get("hint") or "", where + " hint")
            sol = t.solve(p)
            a = sol.answer
            check(isinstance(a, Elec) and (a.value > 0 or (a.signed and a.value != 0)), f"{where}: answer {a.value}")
            check(a.check(a.shown().replace("-", "−"))["status"] == "correct", f"{where}: {a.shown()} with a typed minus sign")
            check(a.check(a.shown())["status"] == "correct", f"{where}: {a.shown()} doesn't grade as right")
            check(len(sol.steps) >= 2 and a.shown() in sol.steps[-1], f"{where}: last step should state the answer")
            lo, hi = seen.get(a.quantity, (a.value, a.value))
            seen[a.quantity] = (min(lo, a.value), max(hi, a.value))
        print(f"  {t.id:9} " + " · ".join(f"{q} {Elec(lo, q).shown()} to {Elec(hi, q).shown()}" for q, (lo, hi) in seen.items()))
    # bad givens are refused, not crashed on
    for t, bad in ((DC.by_type["ohm"], {"find": "I", "v": True, "r": 100}), (DC.by_type["ohm"], {"find": "X"}),
                   (DC.by_type["series"], {"ask": "RT", "v": 12, "rs": [1000]}),
                   (DC.by_type["parallel"], {"rs": [1000, -5]}), (DC.by_type["vdiv"], {"vin": 12, "r1": "1k", "r2": 1000}),
                   (DC.by_type["idiv"], {"it": float("nan"), "r1": 1, "r2": 1})):
        check(not t.valid(bad), f"{t.id}: accepted bad givens {bad}")


# ------------------------------------------------------- 4. learn + formula page

NEEDED = {"ohm", "power", "series", "parallel", "vdiv", "idiv", "bridge", "thevenin", "rc", "led"}


def learn_tests():
    section("4. LEARN TABS AND THE FORMULA PAGE")
    d = DC.detail()
    s1 = next(s for s in d["sections"] if s["id"] == "1")
    ex = s1["learn"]["example"]
    check(ex["answer"] == "8.00 V", f"Basics worked example: {ex['answer']}")
    check(ex["steps"][-1] == "V_out = 8.00 V", f"worked example's last step {ex['steps'][-1]!r}")
    ex2 = next(s for s in d["sections"] if s["id"] == "2")["learn"]["example"]
    check(ex2["answer"] == "-455 mV", f"bridge worked example: {ex2['answer']} (hand: 10 × (1/2 − 1.2/2.2) = −0.4545 V)")
    ex4 = next(s for s in d["sections"] if s["id"] == "4")["learn"]["example"]
    check(ex4["answer"] == "3.00 mA", f"Thevenin worked example: {ex4['answer']} (hand: 18 V ÷ (4k + 2k))")
    ex5 = next(s for s in d["sections"] if s["id"] == "5")["learn"]["example"]
    check(ex5["answer"] == "12.4 mA", f"pot worked example: {ex5['answer']} (hand: 12 V ÷ 970 Ω)")
    ex6 = next(s for s in d["sections"] if s["id"] == "6")["learn"]["example"]
    check(ex6["answer"] == "350 Ω", f"LED worked example: {ex6['answer']} (hand: (9 − 2) ÷ 0.02)")
    # the study guide's LED colors match the bench's
    import re as _re
    js = open("static/circuit/js/components/led.js", encoding="utf-8").read()
    bench_vf = dict((k, float(v)) for k, v in _re.findall(r"(\w+): (\d\.\d)", js.split("export const VF = {")[1].split("}")[0]))
    from importlib import import_module
    check(bench_vf == DC_PROBLEMS.LED_VF, f"LED forward voltages differ: bench {bench_vf}, study {DC_PROBLEMS.LED_VF}")
    ex7 = next(s for s in d["sections"] if s["id"] == "7")["learn"]["example"]
    check(ex7["answer"] == "1.20 A" and "blows" in ex7["notes"][0], f"fuse worked example: {ex7['answer']} {ex7['notes']}")
    ex8 = next(s for s in d["sections"] if s["id"] == "8")["learn"]["example"]
    check(ex8["answer"] == "7.59 V", f"RC worked example: {ex8['answer']} (hand: 12 × (1 − e^−1) = 7.585 V)")
    ex9 = next(s for s in d["sections"] if s["id"] == "9")["learn"]["example"]
    check(ex9["answer"] == "-5.00 mV", f"strain gauge worked example: {ex9['answer']} (hand: 10 × (½ − 120.24 ÷ 240.24))")
    ex10 = next(s for s in d["sections"] if s["id"] == "10")["learn"]["example"]
    check(ex10["answer"] == "4.70 kΩ", f"color code worked example: {ex10['answer']}")
    # the study guide's color code matches the bench's
    cc_js = open("static/circuit/js/core/colorcode.js", encoding="utf-8").read()
    check("'black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'gray', 'white'" in cc_js
          and tuple(DC_PROBLEMS.CC) == ("black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "gray", "white"),
          "color code digits differ between the bench and the study guide")
    ex3 = next(s for s in d["sections"] if s["id"] == "3")["learn"]["example"]
    check(ex3["answer"] == "6.00 V", f"loaded divider worked example: {ex3['answer']} (hand: 2k || 2k = 1k → 12 × 1k ÷ 2k)")
    check(all(s.get("learn") for s in d["sections"]), "every DC section has a Learn tab")
    check(all(s["formulas"] for s in d["sections"]), "every section has a formula card")
    for s in d["sections"]:
        for k, p in enumerate(s["learn"]["explain"]):
            check(len(p) > 40, f"section {s['id']} explanation {k} is too short")
        check(s["learn"].get("bench", {}).get("href", "").startswith("/tools/circuit/bench"), f"section {s['id']}: bench link")

    ids = [g["id"] for f in d["formula_page"] for g in f["items"]]
    check(NEEDED <= set(ids), f"formula page is missing {NEEDED - set(ids)}")
    have = {s["id"] for s in d["sections"]}
    for f in d["formula_page"]:
        for g in f["items"]:
            check(g.get("section") in have | PLANNED, f"formula {g['id']} links to unknown section {g.get('section')}")
            check(g["formula"].strip() and g["name"].strip(), f"formula {g['id']} needs a name and a formula")

    # study.js turns "_x" and "^(...)" into sub/superscripts; geometry must not be affected
    raw = open("content/study/geometry-ch2/chapter.json", encoding="utf-8").read()
    check("_" not in raw.replace('"textbook"', "") and "^(" not in raw, "geometry chapter.json has _ or ^(")
    rng = random.Random(5)
    for t in GEO.types:
        for _ in range(20):
            p = t.generate(rng)
            v, sol = t.view(p), t.solve(p)
            blob = " ".join([v["text"], v.get("hint") or "", *sol.steps, *sol.notes, sol.answer.shown()])
            check("_" not in blob and "^(" not in blob, f"geometry {t.id} output has _ or ^(: {blob[:120]}")
    print(f"  {len(ids)} formulas on the page; Learn tabs and links checked")


# ----------------------------------------------------------------------- 5. API

def api_tests():
    section("5. API")
    c = server.app.test_client()
    chapters = c.get("/api/chapters").get_json()
    check(any(x["id"] == "dc-circuits" for x in chapters), "dc-circuits missing from /api/chapters")
    d = c.get("/api/chapters/dc-circuits").get_json()
    check(d["formula_page"] and d["sections"][0]["learn"]["example"]["answer"] == "8.00 V", "detail: formula page and Learn")
    geo = c.get("/api/chapters/geometry-ch2").get_json()
    check("formula_page" not in geo and all("learn" not in s for s in geo["sections"]), "geometry stays as it was")

    for t in DC.types:
        q = c.post("/api/study/problem", json={"chapter": "dc-circuits", "section": t.section, "type": t.id}).get_json()["question"]
        check(q["type"] == t.id and q["answer"]["kind"] == "number" and "value" not in json.dumps(q["answer"]), f"{t.id}: problem shape")
        body = {"chapter": "dc-circuits", "type": q["type"], "params": q["params"]}
        rev = c.post("/api/study/reveal", json=body).get_json()
        check(rev["status"] == "revealed" and rev["steps"], f"{t.id}: reveal")
        got = c.post("/api/study/check", json={**body, "answer": rev["answer"]}).get_json()
        check(got["status"] == "correct", f"{t.id}: its own answer {rev['answer']!r} graded {got['status']}")
        check(c.post("/api/study/check", json={**body, "answer": "zzz"}).get_json()["status"] == "unparsed", f"{t.id}: junk")
    bad = {"chapter": "dc-circuits", "type": "ohm", "params": {"find": "I", "v": 12, "r": 0}, "answer": "1"}
    check(c.post("/api/study/check", json=bad).status_code == 400, "zero resistance -> 400")
    qz = c.post("/api/study/quiz", json={"chapter": "dc-circuits", "sections": ["1"], "count": 6}).get_json()
    check(len(qz["questions"]) == 6, "quiz of 6")
    print("  routes, shapes, grading and refusals")


def report():
    section("RESULT")
    if failures:
        print(f"  {len(failures)} FAILURE(S) of {passed[0] + len(failures)} checks:")
        for f in failures[:60]:
            print("   - " + f)
        sys.exit(1)
    print(f"  All {passed[0]} checks passed.")


if __name__ == "__main__":
    hand_tests()
    checker_tests()
    generator_tests()
    learn_tests()
    api_tests()
    report()
