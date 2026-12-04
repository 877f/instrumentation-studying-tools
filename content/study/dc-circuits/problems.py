"""DC Circuits & Components: every kind of problem, as a generator plus a solver.

Givens are plain numbers in base units (volts, amps, ohms) so the browser can send them back;
valid() range-checks every one. Answers are core.elec.Elec: shown to 3 significant figures with an
SI prefix, accepted within 1 %. Question text and hints never contain a formula (no =, ×, ÷, /, ^);
the worked steps, shown after Check, do.

Sections are numbered in the order the topics were added to the site:
  1  Basics: Ohm's law, power, series and parallel, voltage and current dividers
  2  Wheatstone bridge: the unknown resistor at balance, the output when unbalanced
  3  Loads and bleeders: the loaded divider's output, its three currents, the load's effect
  4  Thevenin's theorem: V_th, R_th and the load current for a divider-plus-series-resistor circuit
  5  Potentiometers: the wiper voltage as a divider, the current as a rheostat, a rheostat's range
  6  LEDs: the series resistor, the current with a given resistor, the resistor's power
  7  Fuses: the current through a fuse, the fault current when part of the load shorts, fuse sizing
  8  Capacitors and RC: τ = RC, charging and discharging voltages, the time to charge fully
  9  Transducers: an RTD's resistance and temperature, a strain gauge's ΔR, a quarter bridge's output
  10 Jumpers, wire colors and the color code: reading bands, tolerance, a jumper across a resistor
"""
import math

from core.elec import Elec, eng, eng3
from core.fmt import fmt_num
from core.study import Solution, Type, keys

E12 = (1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2)
SUPPLIES = (5, 6, 9, 12, 15, 18, 24, 30, 48)
NICE_MA = (1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100)


# --------------------------------------------------------------- helpers

def resistor(rng, lo=100, hi=100e3):
    """A standard E12 value between lo and hi ohms."""
    choices = [m * 10 ** d for d in range(0, 7) for m in E12 if lo <= m * 10 ** d <= hi]
    return round(rng.choice(choices), 6)


def num(p, key, lo, hi):
    """A given from the browser: a real number (not a bool) in [lo, hi]. ValueError otherwise."""
    v = p[key]
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or not (lo <= v <= hi):
        raise ValueError(key)
    return float(v)


def R(x):
    return eng(x, "Ω")


def V(x):
    return eng(x, "V")


def A(x):
    return eng(x, "A")


def W(x):
    return eng(x, "W")


def mid(x, unit):
    """An in-between value in the worked steps: 4 significant figures."""
    return eng(x, unit, 4)


def par(rs):
    return 1 / sum(1 / r for r in rs)


def names(n):
    return [f"R{i + 1}" for i in range(n)]


def listed(rs):
    """'R1 (1 kΩ), R2 (2.2 kΩ) and R3 (470 Ω)'"""
    parts = [f"{n} ({R(r)})" for n, r in zip(names(len(rs)), rs)]
    return ", ".join(parts[:-1]) + " and " + parts[-1]


# ====================================================================== 1. Basics

# --- Ohm's law: find I, R or V -----------------------------------------------

def ohm_gen(rng):
    find = rng.choice(("I", "R", "V"))
    if find == "I":
        return {"find": "I", "v": rng.choice(SUPPLIES), "r": resistor(rng, 100, 47e3)}
    if find == "R":
        return {"find": "R", "v": rng.choice(SUPPLIES), "i": rng.choice(NICE_MA) / 1000}
    # at most 50 mA × 1 kΩ = 50 V, a bench-sized answer
    return {"find": "V", "i": rng.choice([x for x in NICE_MA if x <= 50]) / 1000, "r": resistor(rng, 47, 1e3)}


def ohm_valid(p):
    f = p["find"]
    if f == "I":
        keys(p, "find", "v", "r")
        num(p, "v", 0.1, 1000), num(p, "r", 1, 1e7)
    elif f == "R":
        keys(p, "find", "v", "i")
        num(p, "v", 0.1, 1000), num(p, "i", 1e-6, 10)
    elif f == "V":
        keys(p, "find", "i", "r")
        num(p, "i", 1e-6, 10), num(p, "r", 1, 1e7)
    else:
        return False
    return True


def ohm_view(p):
    f = p["find"]
    if f == "I":
        return {"text": f"A {V(p['v'])} supply is connected across a {R(p['r'])} resistor. How much current flows?",
                "hint": "Ohm's law, solved for the current."}
    if f == "R":
        return {"text": f"A resistor has {V(p['v'])} across it and {A(p['i'])} flowing through it. What is its resistance?",
                "hint": "Ohm's law, solved for the resistance."}
    return {"text": f"{A(p['i'])} flows through a {R(p['r'])} resistor. What is the voltage across it?",
            "hint": "Ohm's law gives the voltage straight away."}


def ohm_solve(p):
    f = p["find"]
    if f == "I":
        i = p["v"] / p["r"]
        return Solution(Elec(i, "current", slips=[(p["r"] / p["v"], "That's R ÷ V. Current is voltage divided by resistance.")]),
                        ["Ohm's law for current: I = V ÷ R", f"I = {V(p['v'])} ÷ {R(p['r'])}", f"I = {eng3(i, 'A')}"])
    if f == "R":
        r = p["v"] / p["i"]
        return Solution(Elec(r, "resistance", slips=[(p["v"] * p["i"], "That's V × I, which is power. Resistance is V ÷ I.")]),
                        ["Ohm's law for resistance: R = V ÷ I", f"R = {V(p['v'])} ÷ {A(p['i'])}", f"R = {eng3(r, 'Ω')}"])
    v = p["i"] * p["r"]
    return Solution(Elec(v, "voltage"), ["Ohm's law: V = I × R", f"V = {A(p['i'])} × {R(p['r'])}", f"V = {eng3(v, 'V')}"])


# --- power from any two of V, I and R ------------------------------------------

def power_gen(rng):
    pair = rng.choice(("VI", "IR", "VR"))
    if pair == "VI":
        return {"pair": "VI", "v": rng.choice(SUPPLIES), "i": rng.choice(NICE_MA) / 1000}
    if pair == "IR":
        return {"pair": "IR", "i": rng.choice(NICE_MA) / 1000, "r": resistor(rng, 10, 2.2e3)}
    return {"pair": "VR", "v": rng.choice(SUPPLIES), "r": resistor(rng, 100, 22e3)}


def power_valid(p):
    pair = p["pair"]
    if pair not in ("VI", "IR", "VR"):
        return False
    keys(p, "pair", *pair.lower())
    if "v" in p:
        num(p, "v", 0.1, 1000)
    if "i" in p:
        num(p, "i", 1e-6, 10)
    if "r" in p:
        num(p, "r", 1, 1e7)
    return True


def power_view(p):
    pair = p["pair"]
    if pair == "VI":
        text = f"A resistor has {V(p['v'])} across it and {A(p['i'])} through it. How much power does it dissipate?"
    elif pair == "IR":
        text = f"{A(p['i'])} flows through a {R(p['r'])} resistor. How much power does it dissipate?"
    else:
        text = f"A {R(p['r'])} resistor has {V(p['v'])} across it. How much power does it dissipate?"
    return {"text": text, "hint": "Pick the power formula that uses exactly the two values you were given."}


def power_solve(p):
    pair = p["pair"]
    if pair == "VI":
        w = p["v"] * p["i"]
        steps = ["P = V × I", f"P = {V(p['v'])} × {A(p['i'])}"]
        slips = []
    elif pair == "IR":
        w = p["i"] ** 2 * p["r"]
        steps = ["With I and R: P = I² × R", f"P = ({A(p['i'])})² × {R(p['r'])}"]
        slips = [(p["i"] * p["r"], "That's I × R, which is the voltage. Power with I and R squares the current.")]
    else:
        w = p["v"] ** 2 / p["r"]
        steps = ["With V and R: P = V² ÷ R", f"P = ({V(p['v'])})² ÷ {R(p['r'])}"]
        slips = [(p["v"] / p["r"], "That's V ÷ R, which is the current. Power with V and R squares the voltage.")]
    return Solution(Elec(w, "power", slips=slips), steps + [f"P = {eng3(w, 'W')}"])


# --- series circuit: total resistance or current --------------------------------

def series_gen(rng):
    n = rng.choice((2, 3, 3, 4))
    return {"ask": rng.choice(("RT", "I")), "v": rng.choice(SUPPLIES), "rs": [resistor(rng, 100, 22e3) for _ in range(n)]}


def rs_ok(p, lo=2, hi=4):
    rs = p["rs"]
    if not (isinstance(rs, list) and lo <= len(rs) <= hi):
        raise ValueError("rs")
    for k in range(len(rs)):
        num({"r": rs[k]}, "r", 1, 1e7)
    return True


def series_valid(p):
    keys(p, "ask", "v", "rs")
    num(p, "v", 0.1, 1000)
    return p["ask"] in ("RT", "I") and rs_ok(p)


def series_view(p):
    what = "the total resistance" if p["ask"] == "RT" else "the current"
    text = f"{listed(p['rs'])} are in series across a {V(p['v'])} supply. Find {what}."
    hint = ("In series there's only one path, so the resistances simply add up." if p["ask"] == "RT"
            else "Find the total resistance first. Then Ohm's law with the supply voltage.")
    return {"text": text, "hint": hint}


def series_solve(p):
    rs = p["rs"]
    rt = sum(rs)
    steps = [f"In series: R_T = {' + '.join(names(len(rs)))}", f"R_T = {' + '.join(R(r) for r in rs)} = {mid(rt, 'Ω')}"]
    if p["ask"] == "RT":
        return Solution(Elec(rt, "resistance"), steps[:1] + [f"R_T = {' + '.join(R(r) for r in rs)}", f"R_T = {eng3(rt, 'Ω')}"])
    i = p["v"] / rt
    return Solution(Elec(i, "current", slips=[(p["v"] / rs[0], "That's the supply across R1 alone. In series, use the total resistance.")]),
                    steps + ["Ohm's law: I = V ÷ R_T", f"I = {V(p['v'])} ÷ {mid(rt, 'Ω')}", f"I = {eng3(i, 'A')}"],
                    ["The same current flows through every part in series."])


# --- parallel: total resistance ---------------------------------------------------

def parallel_gen(rng):
    n = rng.choice((2, 2, 3))
    return {"rs": [resistor(rng, 100, 47e3) for _ in range(n)]}


def parallel_valid(p):
    keys(p, "rs")
    return rs_ok(p, 2, 3)


def parallel_view(p):
    return {"text": f"{listed(p['rs'])} are connected in parallel. What is the total resistance?",
            "hint": "Add the reciprocals of the branch resistances, then flip the sum. "
                    "The answer is always less than the smallest branch."}


def parallel_solve(p):
    rs = p["rs"]
    rt = par(rs)
    ns = names(len(rs))
    if len(rs) == 2:
        a, b = rs
        steps = ["Two in parallel, product over sum: R_T = (R1 × R2) ÷ (R1 + R2)",
                 f"R_T = ({R(a)} × {R(b)}) ÷ ({R(a)} + {R(b)})", f"R_T = {eng3(rt, 'Ω')}"]
    else:
        steps = [f"In parallel: 1/R_T = {' + '.join('1/' + n for n in ns)}",
                 f"1/R_T = {' + '.join('1/' + R(r) for r in rs)} = {mid(1 / rt, 'S')}",
                 f"R_T = 1 ÷ {mid(1 / rt, 'S')}", f"R_T = {eng3(rt, 'Ω')}"]
    return Solution(Elec(rt, "resistance", slips=[(sum(rs), "That's the series total. Parallel resistance is smaller than any branch.")]),
                    steps, ["Check: the total is less than the smallest branch."])


# --- voltage divider (no load) ------------------------------------------------------

def vdiv_gen(rng):
    return {"vin": rng.choice(SUPPLIES), "r1": resistor(rng, 470, 47e3), "r2": resistor(rng, 470, 47e3)}


def vdiv_valid(p):
    keys(p, "vin", "r1", "r2")
    num(p, "vin", 0.1, 1000), num(p, "r1", 1, 1e7), num(p, "r2", 1, 1e7)
    return True


def vdiv_view(p):
    return {"text": f"A voltage divider has R1 ({R(p['r1'])}) on top and R2 ({R(p['r2'])}) on the bottom, across a "
                    f"{V(p['vin'])} supply. Nothing is connected to the output. What is the output voltage across R2?",
            "hint": "The output is the input times the bottom resistor's share of the total resistance."}


def vdiv_solve(p):
    vin, r1, r2 = p["vin"], p["r1"], p["r2"]
    vout = vin * r2 / (r1 + r2)
    return Solution(Elec(vout, "voltage", slips=[(vin * r1 / (r1 + r2), "That's the voltage across R1, the top resistor. "
                                                                         "The output is across R2.")]),
                    ["Voltage divider: V_out = V_in × R2 ÷ (R1 + R2)",
                     f"V_out = {V(vin)} × {R(r2)} ÷ ({R(r1)} + {R(r2)})",
                     f"V_out = {V(vin)} × {fmt_num(r2 / (r1 + r2), 4)}",
                     f"V_out = {eng3(vout, 'V')}"],
                    [f"Check: the drop across R1 is {eng3(vin - vout, 'V')}, and the two drops add up to {V(vin)}."])


# --- current divider ---------------------------------------------------------------

def idiv_gen(rng):
    return {"it": rng.choice(NICE_MA) / 1000, "r1": resistor(rng, 100, 22e3), "r2": resistor(rng, 100, 22e3)}


def idiv_valid(p):
    keys(p, "it", "r1", "r2")
    num(p, "it", 1e-6, 10), num(p, "r1", 1, 1e7), num(p, "r2", 1, 1e7)
    return True


def idiv_view(p):
    return {"text": f"A total current of {A(p['it'])} splits between R1 ({R(p['r1'])}) and R2 ({R(p['r2'])}) in parallel. "
                    "How much current flows through R1?",
            "hint": "Each branch's share uses the OTHER branch's resistance. The smaller resistor takes the bigger share."}


def idiv_solve(p):
    it, r1, r2 = p["it"], p["r1"], p["r2"]
    i1 = it * r2 / (r1 + r2)
    return Solution(Elec(i1, "current", slips=[(it * r1 / (r1 + r2), "That's the current in R2. For R1's share, multiply by "
                                                                       "the other resistor, R2.")]),
                    ["Current divider: I1 = I_T × R2 ÷ (R1 + R2)",
                     f"I1 = {A(it)} × {R(r2)} ÷ ({R(r1)} + {R(r2)})",
                     f"I1 = {eng3(i1, 'A')}"],
                    [f"Check: I2 = {eng3(it - i1, 'A')}, and I1 + I2 = {A(it)}."])


# ====================================================================== 2. Wheatstone bridge
# Left leg R1 (top) over R2, midpoint A; right leg R3 (top) over R4, midpoint B. Output = V_A − V_B.

ROLES = ("r1", "r2", "r3", "r4")
BALANCE = {"r1": ("r2", "r3", "r4"), "r2": ("r1", "r4", "r3"), "r3": ("r1", "r4", "r2"), "r4": ("r3", "r2", "r1")}


def legs_text(p, unknown=None):
    """'The left leg is R1 (1 kΩ) on top and R2 (2.2 kΩ) on the bottom; the right leg is R3 (…) on top and R4 (…) on the bottom.'"""
    def one(k):
        return f"{k.upper()} (unknown)" if k == unknown else f"{k.upper()} ({R(p[k])})"
    return (f"The left leg is {one('r1')} on top and {one('r2')} on the bottom; "
            f"the right leg is {one('r3')} on top and {one('r4')} on the bottom.")


def rx_gen(rng):
    find = rng.choice(ROLES)
    while True:                       # keep the unknown a believable resistor, 47 Ω to 100 kΩ
        p = {"find": find, **{k: resistor(rng, 100, 10e3) for k in ROLES if k != find}}
        if 47 <= rx_solve(p).answer.value <= 100e3:
            return p


def rx_valid(p):
    find = p["find"]
    if find not in ROLES:
        return False
    keys(p, "find", *[k for k in ROLES if k != find])
    for k in ROLES:
        if k != find:
            num(p, k, 1, 1e7)
    return True


def rx_view(p):
    return {"text": f"A Wheatstone bridge is balanced: the meter across its midpoints reads 0 V. {legs_text(p, p['find'])} "
                    f"What is {p['find'].upper()}?",
            "hint": "At balance both legs split the supply in the same ratio. Set the left leg's ratio equal to the right "
                    "leg's and solve for the unknown."}


def rx_solve(p):
    f = p["find"]
    a, b, c = BALANCE[f]
    x = p[a] * p[b] / p[c]
    F, A_, B_, C_ = f.upper(), a.upper(), b.upper(), c.upper()
    wrong = p[c] * p[b] / p[a] if a != c else None
    slips = [(wrong, "That's the ratio upside down. Write R1 ÷ R2 = R3 ÷ R4 first, then solve for the unknown.")] if wrong else []
    return Solution(Elec(x, "resistance", slips=slips),
                    ["Balance: R1 ÷ R2 = R3 ÷ R4",
                     f"Solve for {F}: {F} = {A_} × {B_} ÷ {C_}",
                     f"{F} = {R(p[a])} × {R(p[b])} ÷ {R(p[c])}",
                     f"{F} = {eng3(x, 'Ω')}"],
                    ["A balanced bridge doesn't depend on the supply voltage, so it isn't given."])


def bout_gen(rng):
    while True:
        p = {"vs": rng.choice((5, 10, 12, 15, 24)), **{k: resistor(rng, 470, 10e3) for k in ROLES}}
        left, right = p["r1"] / p["r2"], p["r3"] / p["r4"]
        if abs(left - right) > 0.05 * max(left, right) and abs(bout(p)) >= 0.01:
            return p


def bout(p):
    return p["vs"] * (p["r2"] / (p["r1"] + p["r2"]) - p["r4"] / (p["r3"] + p["r4"]))


def bout_valid(p):
    keys(p, "vs", *ROLES)
    num(p, "vs", 0.1, 1000)
    for k in ROLES:
        num(p, k, 1, 1e7)
    return abs(bout(p)) > 1e-9


def bout_view(p):
    return {"text": f"A Wheatstone bridge runs from a {V(p['vs'])} supply. {legs_text(p)} A voltmeter has its red lead on the "
                    "left midpoint and its black lead on the right midpoint. What does it read?",
            "hint": "Each leg is a voltage divider. Find each midpoint's voltage from the bottom rail, then subtract the "
                    "black lead's voltage from the red lead's."}


def bout_solve(p):
    vs, r1, r2, r3, r4 = p["vs"], p["r1"], p["r2"], p["r3"], p["r4"]
    va, vb = vs * r2 / (r1 + r2), vs * r4 / (r3 + r4)
    out = va - vb
    note = ("Negative means the right midpoint is the higher one: swap the leads and the meter reads "
            f"+{eng3(-out, 'V')}." if out < 0 else "Positive means the left midpoint is the higher one.")
    return Solution(Elec(out, "voltage", signed=True),
                    [f"Left midpoint: V_A = V_s × R2 ÷ (R1 + R2) = {V(vs)} × {R(r2)} ÷ ({R(r1)} + {R(r2)}) = {mid(va, 'V')}",
                     f"Right midpoint: V_B = V_s × R4 ÷ (R3 + R4) = {V(vs)} × {R(r4)} ÷ ({R(r3)} + {R(r4)}) = {mid(vb, 'V')}",
                     f"Reading: V_A − V_B = {mid(va, 'V')} − {mid(vb, 'V')}",
                     f"V_out = {eng3(out, 'V')}"],
                    [note])


# ====================================================================== 3. Loads and bleeders
# Supply → R1 (top) → output → R_B (bleeder) to the bottom, with the load R_L across the bleeder.

def ld_gen(rng, **extra):
    while True:
        p = {"vs": rng.choice(SUPPLIES), "r1": resistor(rng, 470, 10e3), "rb": resistor(rng, 1e3, 22e3),
             "rl": resistor(rng, 1e3, 100e3), **extra}
        if ld_numbers(p)["drop"] >= 0.01:        # a load that visibly changes the output
            return p


def ld_numbers(p):
    vs, r1, rb, rl = p["vs"], p["r1"], p["rb"], p["rl"]
    rp = rb * rl / (rb + rl)
    vout = vs * rp / (r1 + rp)
    vnl = vs * rb / (r1 + rb)
    return {"rp": rp, "vout": vout, "vnl": vnl, "ib": vout / rb, "il": vout / rl, "it": vout / rb + vout / rl, "drop": vnl - vout}


def ld_valid(p, *more):
    keys(p, "vs", "r1", "rb", "rl", *more)
    num(p, "vs", 0.1, 1000)
    for k in ("r1", "rb", "rl"):
        num(p, k, 1, 1e7)
    return True


def ld_setup(p):
    return (f"A {V(p['vs'])} supply feeds a voltage divider: R1 ({R(p['r1'])}) on top and a {R(p['rb'])} bleeder resistor "
            f"on the bottom. A {R(p['rl'])} load is connected across the bleeder.")


def ld_steps(p, n):
    return [f"Bleeder and load in parallel: R_B || R_L = (R_B × R_L) ÷ (R_B + R_L) = ({R(p['rb'])} × {R(p['rl'])}) ÷ "
            f"({R(p['rb'])} + {R(p['rl'])}) = {mid(n['rp'], 'Ω')}",
            "Divider: V_out = V_s × (R_B || R_L) ÷ (R1 + R_B || R_L)",
            f"V_out = {V(p['vs'])} × {mid(n['rp'], 'Ω')} ÷ ({R(p['r1'])} + {mid(n['rp'], 'Ω')})"]


def ldv_view(p):
    return {"text": ld_setup(p) + " What is the output voltage across the load?",
            "hint": "The load sits in parallel with the bleeder. Combine those two first, and it's a plain divider again."}


def ldv_solve(p):
    n = ld_numbers(p)
    return Solution(Elec(n["vout"], "voltage", slips=[(n["vnl"], "That's the output with no load. The load is in parallel with "
                                                                  "the bleeder, so combine them first.")]),
                    ld_steps(p, n) + [f"V_out = {eng3(n['vout'], 'V')}"],
                    [f"With no load it would be {eng3(n['vnl'], 'V')}: the load pulls the output down."])


ASK = {"ib": ("the bleeder current", "current through the bleeder"), "il": ("the load current", "current through the load"),
       "it": ("the total current", "current through R1")}


def ldi_view(p):
    what, where = ASK[p["ask"]]
    return {"text": ld_setup(p) + f" Find {what} (the {where}).",
            "hint": {"ib": "Find the output voltage first. The bleeder has that voltage across it.",
                     "il": "Find the output voltage first. The load has that voltage across it.",
                     "it": "Everything that flows through the bleeder and the load came through R1. Find both and add them."}[p["ask"]]}


def ldi_solve(p):
    n = ld_numbers(p)
    steps = ld_steps(p, n) + [f"V_out = {mid(n['vout'], 'V')}"]
    ask = p["ask"]
    if ask == "ib":
        steps += [f"Bleeder current: I_B = V_out ÷ R_B = {mid(n['vout'], 'V')} ÷ {R(p['rb'])}", f"I_B = {eng3(n['ib'], 'A')}"]
        slips = [(n["il"], "That's the load current. The bleeder current uses the bleeder's resistance.")]
    elif ask == "il":
        steps += [f"Load current: I_L = V_out ÷ R_L = {mid(n['vout'], 'V')} ÷ {R(p['rl'])}", f"I_L = {eng3(n['il'], 'A')}"]
        slips = [(n["ib"], "That's the bleeder current. The load current uses the load's resistance.")]
    else:
        steps += [f"I_B = V_out ÷ R_B = {mid(n['ib'], 'A')} and I_L = V_out ÷ R_L = {mid(n['il'], 'A')}",
                  f"Total: I_T = I_B + I_L = {mid(n['ib'], 'A')} + {mid(n['il'], 'A')}", f"I_T = {eng3(n['it'], 'A')}"]
        slips = [(n["ib"], "That's only the bleeder current. The total also includes the load current."),
                 (n["il"], "That's only the load current. The total also includes the bleeder current.")]
    return Solution(Elec(n[ask], "current", slips=slips), steps,
                    [f"Check: I_T = (V_s − V_out) ÷ R1 = {eng3(n['it'], 'A')} as well."] if ask == "it" else [])


def ldd_view(p):
    return {"text": ld_setup(p) + " By how much does connecting the load lower the output voltage?",
            "hint": "Work out the output twice, without the load and with it, then subtract."}


def ldd_solve(p):
    n = ld_numbers(p)
    return Solution(Elec(n["drop"], "voltage", slips=[(n["vout"], "That's the loaded output itself. The question asks how much it "
                                                                     "fell from the no-load value.")]),
                    [f"No load: V_out = V_s × R_B ÷ (R1 + R_B) = {V(p['vs'])} × {R(p['rb'])} ÷ ({R(p['r1'])} + {R(p['rb'])}) = {mid(n['vnl'], 'V')}"]
                    + ld_steps(p, n) + [f"Loaded: V_out = {mid(n['vout'], 'V')}",
                                        f"Drop: {mid(n['vnl'], 'V')} − {mid(n['vout'], 'V')}", f"Drop = {eng3(n['drop'], 'V')}"],
                    ["A smaller bleeder (a stiffer divider) would hold the output closer to its no-load value, but wastes more power."])


# ====================================================================== 4. Thevenin's theorem
# Supply → R1 → node X; R2 from X to ground; R3 from X to terminal A; the load R_L from A to ground (B).

def th_gen(rng):
    return {"vs": rng.choice(SUPPLIES), "r1": resistor(rng, 470, 22e3), "r2": resistor(rng, 470, 22e3),
            "r3": resistor(rng, 100, 10e3), "rl": resistor(rng, 470, 47e3)}


def th_valid(p):
    keys(p, "vs", "r1", "r2", "r3", "rl")
    num(p, "vs", 0.1, 1000)
    for k in ("r1", "r2", "r3", "rl"):
        num(p, k, 1, 1e7)
    return True


def th_numbers(p):
    vth = p["vs"] * p["r2"] / (p["r1"] + p["r2"])
    rp = p["r1"] * p["r2"] / (p["r1"] + p["r2"])
    rth = rp + p["r3"]
    il = vth / (rth + p["rl"])
    return {"vth": vth, "rp": rp, "rth": rth, "il": il, "vl": il * p["rl"]}


def th_setup(p):
    return (f"A {V(p['vs'])} supply feeds R1 ({R(p['r1'])}) to a node X. R2 ({R(p['r2'])}) runs from X to ground, and R3 "
            f"({R(p['r3'])}) runs from X to terminal A. The load, R_L ({R(p['rl'])}), connects from A to ground, which is terminal B.")


def th_vsteps(p, n):
    return ["Remove the load. With A open, no current flows in R3, so it drops nothing: V_th is the voltage at X.",
            f"V_th = V_s × R2 ÷ (R1 + R2) = {V(p['vs'])} × {R(p['r2'])} ÷ ({R(p['r1'])} + {R(p['r2'])})"]


def th_rsteps(p, n):
    return ["Short the supply. Looking in from A: R3 in series with (R1 || R2).",
            f"R1 || R2 = ({R(p['r1'])} × {R(p['r2'])}) ÷ ({R(p['r1'])} + {R(p['r2'])}) = {mid(n['rp'], 'Ω')}",
            f"R_th = R3 + R1 || R2 = {R(p['r3'])} + {mid(n['rp'], 'Ω')}"]


def thv_view(p):
    return {"text": th_setup(p) + " Find the Thevenin voltage the load sees.",
            "hint": "Take the load away. Does any current flow through R3 then? That tells you what's left to work out."}


def thv_solve(p):
    n = th_numbers(p)
    return Solution(Elec(n["vth"], "voltage", slips=[(n["vl"], "That's the load's voltage with it connected. V_th is the "
                                                               "open-circuit voltage, with the load removed.")]),
                    th_vsteps(p, n) + [f"V_th = {eng3(n['vth'], 'V')}"])


def thr_view(p):
    return {"text": th_setup(p) + " Find the Thevenin resistance seen from A and B.",
            "hint": "Remove the load and short the supply. Then see how R1, R2 and R3 connect between A and B."}


def thr_solve(p):
    n = th_numbers(p)
    return Solution(Elec(n["rth"], "resistance", slips=[(p["r1"] + p["r2"] + p["r3"], "That adds all three in series. With the "
                                                         "supply shorted, R1 and R2 are in parallel."),
                                                        (n["rp"], "That's R1 || R2 alone. R3 is in series with them.")]),
                    th_rsteps(p, n) + [f"R_th = {eng3(n['rth'], 'Ω')}"])


def thi_view(p):
    return {"text": th_setup(p) + " Use Thevenin's theorem to find the load current.",
            "hint": "Find the Thevenin voltage and resistance first. Then put the load back: it's one series loop."}


def thi_solve(p):
    n = th_numbers(p)
    return Solution(Elec(n["il"], "current"),
                    th_vsteps(p, n) + [f"V_th = {mid(n['vth'], 'V')}"] + th_rsteps(p, n) + [f"R_th = {mid(n['rth'], 'Ω')}",
                     f"Load back on: I_L = V_th ÷ (R_th + R_L) = {mid(n['vth'], 'V')} ÷ ({mid(n['rth'], 'Ω')} + {R(p['rl'])})",
                     f"I_L = {eng3(n['il'], 'A')}"],
                    [f"The load's voltage is I_L × R_L = {eng3(n['vl'], 'V')}. Change R_L and only this last step changes."])


# ====================================================================== 5. Potentiometers

POTS = (1e3, 5e3, 10e3, 50e3, 100e3)
FRACS = tuple(round(0.05 * k, 2) for k in range(1, 20))      # 5 % to 95 %


def pct(f):
    return f"{round(f * 100)} %"


def potdiv_gen(rng):
    return {"vs": rng.choice(SUPPLIES), "r": rng.choice(POTS), "frac": rng.choice(FRACS)}


def potdiv_valid(p):
    keys(p, "vs", "r", "frac")
    num(p, "vs", 0.1, 1000), num(p, "r", 1, 1e8), num(p, "frac", 0.01, 0.99)
    return True


def potdiv_view(p):
    return {"text": f"A {R(p['r'])} potentiometer has its two ends across a {V(p['vs'])} supply, one end grounded. The wiper is "
                    f"{pct(p['frac'])} of the way up the track from the grounded end. Nothing is connected to the wiper. "
                    "What voltage does the wiper sit at?",
            "hint": "The wiper splits the track into two resistors in series, a voltage divider. The output is across the lower piece."}


def potdiv_solve(p):
    low = p["frac"] * p["r"]
    v = p["vs"] * low / p["r"]
    return Solution(Elec(v, "voltage", slips=[(p["vs"] - v, "That's the voltage across the upper piece, from the wiper to the top. "
                                                             "The wiper's voltage is measured from ground.")]),
                    [f"Lower piece: R_low = {pct(p['frac'])} × {R(p['r'])} = {mid(low, 'Ω')}",
                     "Divider: V_w = V_s × R_low ÷ R",
                     f"V_w = {V(p['vs'])} × {mid(low, 'Ω')} ÷ {R(p['r'])}",
                     f"V_w = {eng3(v, 'V')}"],
                    ["With no load the total resistance cancels out: the wiper's voltage is just that fraction of the supply."])


def rheo_gen(rng, **extra):
    return {"vs": rng.choice(SUPPLIES), "rs": resistor(rng, 330, 4.7e3), "r": rng.choice(POTS[:3]), **extra}


def rheo_valid(p, *more):
    keys(p, "vs", "rs", "r", *more)
    num(p, "vs", 0.1, 1000), num(p, "rs", 1, 1e7), num(p, "r", 1, 1e8)
    return True


def rheo_setup(p):
    return (f"A {V(p['vs'])} supply drives a {R(p['rs'])} fixed resistor in series with a {R(p['r'])} potentiometer wired as a "
            "rheostat (one end and the wiper).")


def rheo_view(p):
    return {"text": rheo_setup(p) + f" The wiper is set so {pct(p['frac'])} of the track is in the circuit. How much current flows?",
            "hint": "Only the part of the track between the end and the wiper counts. Add it to the fixed resistor; it's a series circuit."}


def rheo_solve(p):
    used = p["frac"] * p["r"]
    i = p["vs"] / (p["rs"] + used)
    return Solution(Elec(i, "current", slips=[(p["vs"] / (p["rs"] + p["r"]), "That uses the whole pot. Only the fraction of the "
                                                                             "track in the circuit counts.")]),
                    [f"Track in use: {pct(p['frac'])} × {R(p['r'])} = {mid(used, 'Ω')}",
                     f"Total: R_T = {R(p['rs'])} + {mid(used, 'Ω')} = {mid(p['rs'] + used, 'Ω')}",
                     f"I = V ÷ R_T = {V(p['vs'])} ÷ {mid(p['rs'] + used, 'Ω')}",
                     f"I = {eng3(i, 'A')}"])


def range_view(p):
    end = "the most" if p["ask"] == "max" else "the least"
    return {"text": rheo_setup(p) + f" Turning the pot from one end to the other, what is {end} current the circuit can draw?",
            "hint": "At one end of its travel the rheostat adds nothing; at the other it adds its full resistance. "
                    "Which end gives the current you want?"}


def range_solve(p):
    if p["ask"] == "max":
        i = p["vs"] / p["rs"]
        steps = ["Most current: the rheostat turned to 0 Ω, so only the fixed resistor limits it.",
                 f"I_max = V ÷ R_s = {V(p['vs'])} ÷ {R(p['rs'])}", f"I_max = {eng3(i, 'A')}"]
        slips = [(p["vs"] / (p["rs"] + p["r"]), "That's the least current, with the whole pot in the circuit.")]
    else:
        i = p["vs"] / (p["rs"] + p["r"])
        steps = ["Least current: the whole pot in the circuit.",
                 f"I_min = V ÷ (R_s + R_pot) = {V(p['vs'])} ÷ ({R(p['rs'])} + {R(p['r'])})", f"I_min = {eng3(i, 'A')}"]
        slips = [(p["vs"] / p["rs"], "That's the most current, with the rheostat turned to 0 Ω.")]
    return Solution(Elec(i, "current", slips=slips), steps,
                    ["Without the fixed resistor, turning the rheostat to 0 Ω would short the supply."])


# ====================================================================== 6. LEDs
# The forward voltages match the Circuit Bench's LED colors (static/circuit/js/components/led.js).

LED_VF = {"red": 2.0, "orange": 2.1, "yellow": 2.1, "green": 2.2, "blue": 3.2, "white": 3.2}
LED_MA = (10, 15, 20)


def led_gen(rng, **extra):
    while True:
        color = rng.choice(tuple(LED_VF))
        p = {"vs": rng.choice((5, 9, 12, 15, 24)), "color": color, **extra}
        if p["vs"] - LED_VF[color] >= 1:
            return p


def led_valid(p, *more):
    keys(p, "vs", "color", *more)
    num(p, "vs", 0.1, 1000)
    return p["color"] in LED_VF and p["vs"] > LED_VF[p["color"]]


def led_name(p):
    return f"a {p['color']} LED (forward voltage {LED_VF[p['color']]:.1f} V)"


def ledr_view(p):
    return {"text": f"You want {led_name(p)} to run at {A(p['if'])} from a {V(p['vs'])} supply. What series resistor does it need?",
            "hint": "The resistor drops whatever voltage the LED doesn't. Find that voltage, then use Ohm's law with the LED current."}


def ledr_solve(p):
    vf = LED_VF[p["color"]]
    r = (p["vs"] - vf) / p["if"]
    return Solution(Elec(r, "resistance", slips=[(p["vs"] / p["if"], "That ignores the LED's forward voltage. The resistor only drops "
                                                                       "what's left after the LED takes its share.")]),
                    [f"Resistor's voltage: V_s − V_f = {V(p['vs'])} − {V(vf)} = {mid(p['vs'] - vf, 'V')}",
                     "R = (V_s − V_f) ÷ I_f",
                     f"R = {mid(p['vs'] - vf, 'V')} ÷ {A(p['if'])}",
                     f"R = {eng3(r, 'Ω')}"],
                    ["In practice you'd pick the next standard value up, so the current ends up a little under the target."])


def ledi_view(p):
    return {"text": f"{led_name(p).capitalize()} is in series with a {R(p['r'])} resistor across a {V(p['vs'])} supply. "
                    "How much current flows through the LED?",
            "hint": "A lit LED drops about its forward voltage. The resistor has the rest, and its current is the LED's current."}


def ledi_solve(p):
    vf = LED_VF[p["color"]]
    i = (p["vs"] - vf) / p["r"]
    return Solution(Elec(i, "current", slips=[(p["vs"] / p["r"], "That leaves out the LED's forward voltage.")]),
                    [f"Resistor's voltage: V_s − V_f = {V(p['vs'])} − {V(vf)} = {mid(p['vs'] - vf, 'V')}",
                     f"I = (V_s − V_f) ÷ R = {mid(p['vs'] - vf, 'V')} ÷ {R(p['r'])}",
                     f"I = {eng3(i, 'A')}"],
                    ["Under about 20 mA is safe for a standard 5 mm LED; most are rated 30 mA absolute maximum."])


def ledp_view(p):
    return {"text": f"{led_name(p).capitalize()} runs at {A(p['if'])} from a {V(p['vs'])} supply through its series resistor. "
                    "How much power does the resistor dissipate?",
            "hint": "The resistor has the supply voltage minus the LED's forward voltage across it, and the LED current through it."}


def ledp_solve(p):
    vf = LED_VF[p["color"]]
    w = (p["vs"] - vf) * p["if"]
    return Solution(Elec(w, "power", slips=[(p["vs"] * p["if"], "That's the power from the whole supply. The resistor has only "
                                                                  "V_s − V_f across it.")]),
                    [f"Resistor's voltage: V_s − V_f = {V(p['vs'])} − {V(vf)} = {mid(p['vs'] - vf, 'V')}",
                     f"P = V × I = {mid(p['vs'] - vf, 'V')} × {A(p['if'])}",
                     f"P = {eng3(w, 'W')}"],
                    ["Pick a resistor rated for about twice that, so it runs cool."])


def ledi_gen(rng):
    while True:                       # a sensible LED current, 5 mA to 25 mA
        p = led_gen(rng, r=resistor(rng, 100, 4.7e3))
        if 0.005 <= (p["vs"] - LED_VF[p["color"]]) / p["r"] <= 0.025:
            return p


def led_if_valid(p):
    return led_valid(p, "if") and num(p, "if", 1e-4, 0.1) > 0


# ====================================================================== 7. Fuses

FUSE_STD = (0.1, 0.125, 0.25, 0.375, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 15, 20)
LAMP_R = (6, 8, 10, 12, 15, 16, 18, 20, 24, 30, 36, 40, 48, 60, 72, 96, 120)


def fuse_gen(rng):
    while True:
        p = {"vs": rng.choice((6, 12, 24, 48)), "r1": rng.choice(LAMP_R), "r2": rng.choice(LAMP_R)}
        if 0.05 <= fuse_numbers(p)["par"] <= 12:
            return p


def fuse_numbers(p):
    i1, i2 = p["vs"] / p["r1"], p["vs"] / p["r2"]
    return {"i1": i1, "i2": i2, "par": i1 + i2, "ser": p["vs"] / (p["r1"] + p["r2"])}


def fuse_valid(p, *more):
    keys(p, "vs", "r1", "r2", *more)
    num(p, "vs", 0.1, 1000), num(p, "r1", 0.1, 1e6), num(p, "r2", 0.1, 1e6)
    return True


def fusei_view(p):
    return {"text": f"A {V(p['vs'])} supply feeds two loads in parallel, {R(p['r1'])} and {R(p['r2'])}, through one fuse. "
                    "How much current goes through the fuse?",
            "hint": "Everything after the fuse draws its current through the fuse. Find each branch's current and add them."}


def fusei_solve(p):
    n = fuse_numbers(p)
    return Solution(Elec(n["par"], "current", slips=[(n["ser"], "That treats the loads as series. They're in parallel: each gets the full voltage.")]),
                    [f"Load 1: I_1 = V ÷ R_1 = {V(p['vs'])} ÷ {R(p['r1'])} = {mid(n['i1'], 'A')}",
                     f"Load 2: I_2 = V ÷ R_2 = {V(p['vs'])} ÷ {R(p['r2'])} = {mid(n['i2'], 'A')}",
                     f"Through the fuse: I = I_1 + I_2 = {mid(n['i1'], 'A')} + {mid(n['i2'], 'A')}",
                     f"I = {eng3(n['par'], 'A')}"])


def fusef_view(p):
    return {"text": f"A {V(p['vs'])} circuit has two resistors in series, {R(p['r1'])} and {R(p['r2'])}, protected by a "
                    f"{A(p['rating'])} fuse. The {R(p['r2'])} resistor fails shorted. What current tries to flow now?",
            "hint": "A shorted part acts like a wire. What's left to limit the current?"}


def fusef_solve(p):
    n = fuse_numbers(p)
    i = p["vs"] / p["r1"]
    blows = i > p["rating"]
    return Solution(Elec(i, "current", slips=[(n["ser"], "That's the normal current, before the fault. With the short, only one "
                                                          "resistor is left.")]),
                    [f"Before the fault: I = V ÷ (R_1 + R_2) = {V(p['vs'])} ÷ {R(p['r1'] + p['r2'])} = {mid(n['ser'], 'A')}",
                     f"Shorted, R_2 is a wire: I = V ÷ R_1 = {V(p['vs'])} ÷ {R(p['r1'])}",
                     f"I = {eng3(i, 'A')}"],
                    [f"{'That is over' if blows else 'That is still under'} the {A(p['rating'])} rating, so the fuse "
                     f"{'blows and opens the circuit' if blows else 'holds'}."])


def fuses_view(p):
    return {"text": f"A {V(p['vs'])} circuit draws its normal current through two parallel loads, {R(p['r1'])} and {R(p['r2'])}. "
                    "Using the common rule of sizing a fuse at 125 % of the normal current, what is the smallest standard fuse "
                    "rating you'd pick? Standard ratings: " + ", ".join(eng(x, "A") for x in FUSE_STD) + ".",
            "hint": "Find the normal current, add a quarter of it, then go up to the next standard rating."}


def fuses_solve(p):
    n = fuse_numbers(p)
    need = 1.25 * n["par"]
    pick = next((x for x in FUSE_STD if x >= need - 1e-12), FUSE_STD[-1])
    return Solution(Elec(pick, "current", slips=[(need, "That's 125 % exactly. A fuse comes in standard ratings: go up to the next one.")]),
                    [f"Normal current: I = V ÷ R_1 + V ÷ R_2 = {mid(n['i1'], 'A')} + {mid(n['i2'], 'A')} = {mid(n['par'], 'A')}",
                     f"125 %: 1.25 × {mid(n['par'], 'A')} = {mid(need, 'A')}",
                     f"Next standard rating up: {eng3(pick, 'A')}"],
                    ["Too small and it blows in normal use; too big and it won't protect the wiring."])


# ====================================================================== 8. Capacitors and RC

CAPS = (1e-6, 2.2e-6, 4.7e-6, 10e-6, 22e-6, 47e-6, 100e-6, 220e-6, 470e-6, 1000e-6)
TAUS = (0.5, 1, 1.5, 2, 3)            # times asked about, in time constants


def F(x):
    return eng(x, "F")


def S_(x):
    return eng(x, "s")


def rc_gen(rng, **extra):
    while True:
        p = {"r": resistor(rng, 1e3, 100e3), "c": rng.choice(CAPS), **extra}
        if 1e-3 <= p["r"] * p["c"] <= 20:     # a time constant you could watch on a meter
            return p


def rc_valid(p, *more):
    keys(p, "r", "c", *more)
    num(p, "r", 1, 1e8), num(p, "c", 1e-12, 10)
    return True


def tau_view(p):
    return {"text": f"A {R(p['r'])} resistor charges a {F(p['c'])} capacitor. What is the time constant?",
            "hint": "Multiply the resistance in ohms by the capacitance in farads. The answer is in seconds."}


def tau_solve(p):
    tau = p["r"] * p["c"]
    return Solution(Elec(tau, "time"), ["τ = R × C", f"τ = {R(p['r'])} × {F(p['c'])}", f"τ = {eng3(tau, 's')}"],
                    ["After 1 τ the capacitor is at 63.2 % of the way to its final voltage."])


def chg_view(p):
    tau = p["r"] * p["c"]
    return {"text": f"A {V(p['vs'])} supply charges an empty {F(p['c'])} capacitor through {R(p['r'])}. What is the capacitor's "
                    f"voltage {S_(p['n'] * tau)} after the switch closes?",
            "hint": "Find the time constant first, then how many time constants have passed. Charging closes 63.2 % of the gap each τ."}


def chg_solve(p):
    tau = p["r"] * p["c"]
    t = p["n"] * tau
    v = p["vs"] * (1 - math.exp(-t / tau))
    return Solution(Elec(v, "voltage", slips=[(p["vs"] * math.exp(-t / tau), "That's the discharging curve. Charging rises "
                                                                              "toward the supply: 1 − e^(−t ÷ τ).")]),
                    [f"τ = R × C = {R(p['r'])} × {F(p['c'])} = {mid(tau, 's')}",
                     f"t ÷ τ = {mid(t, 's')} ÷ {mid(tau, 's')} = {fmt_num(t / tau, 4)}",
                     f"v_C = V_s × (1 − e^(−t ÷ τ)) = {V(p['vs'])} × (1 − e^(−{fmt_num(t / tau, 4)}))",
                     f"v_C = {eng3(v, 'V')}"])


def dis_view(p):
    tau = p["r"] * p["c"]
    return {"text": f"A {F(p['c'])} capacitor charged to {V(p['vs'])} discharges through {R(p['r'])}. What is its voltage "
                    f"{S_(p['n'] * tau)} later?",
            "hint": "Find the time constant, then how many time constants have passed. Discharging loses 63.2 % of what's left each τ."}


def dis_solve(p):
    tau = p["r"] * p["c"]
    t = p["n"] * tau
    v = p["vs"] * math.exp(-t / tau)
    return Solution(Elec(v, "voltage", slips=[(p["vs"] * (1 - math.exp(-t / tau)), "That's the charging curve. Discharging falls "
                                                                                    "from V_0: e^(−t ÷ τ).")]),
                    [f"τ = R × C = {R(p['r'])} × {F(p['c'])} = {mid(tau, 's')}",
                     f"t ÷ τ = {fmt_num(t / tau, 4)}",
                     f"v_C = V_0 × e^(−t ÷ τ) = {V(p['vs'])} × e^(−{fmt_num(t / tau, 4)})",
                     f"v_C = {eng3(v, 'V')}"])


def full_view(p):
    return {"text": f"How long does a {F(p['c'])} capacitor take to charge fully through {R(p['r'])}?",
            "hint": "\"Fully\" means five time constants, about 99.3 %."}


def full_solve(p):
    tau = p["r"] * p["c"]
    return Solution(Elec(5 * tau, "time", slips=[(tau, "That's one time constant (63.2 %). Fully charged is five.")]),
                    [f"τ = R × C = {R(p['r'])} × {F(p['c'])} = {mid(tau, 's')}", f"Full: 5 τ = 5 × {mid(tau, 's')}",
                     f"5 τ = {eng3(5 * tau, 's')}"])


def rcv_valid(p):
    return rc_valid(p, "vs", "n") and num(p, "vs", 0.1, 1000) > 0 and p["n"] in TAUS


# ====================================================================== 9. Transducers
# Match the bench (static/circuit/js/components/transducers.js): R = R0(1 + αT), R = R0(1 + GF × ε).

ALPHA = 0.00385


def rtd_name(r0):
    return f"Pt{round(r0)} RTD ({R(r0)} at 0 °C, α {ALPHA} per °C)"


def rtdr_gen(rng):
    return {"r0": rng.choice((100, 1000)), "t": rng.choice([x for x in range(-40, 255, 5) if abs(x) >= 10])}


def rtdr_valid(p):
    keys(p, "r0", "t")
    num(p, "r0", 1, 1e5), num(p, "t", -200, 850)
    return True


def rtdr_view(p):
    return {"text": f"A {rtd_name(p['r0'])} is at {p['t']} °C. What is its resistance?",
            "hint": "Each degree changes the resistance by the coefficient times the 0 °C resistance. Start from the 0 °C value."}


def rtdr_solve(p):
    r = p["r0"] * (1 + ALPHA * p["t"])
    return Solution(Elec(r, "resistance", slips=[(p["r0"] * ALPHA * p["t"], "That's only the change. Add it to the 0 °C resistance.")]),
                    ["R_T = R_0 × (1 + α × T)",
                     f"R_T = {R(p['r0'])} × (1 + {ALPHA} × {p['t']})",
                     f"R_T = {R(p['r0'])} × {fmt_num(1 + ALPHA * p['t'], 5)}",
                     f"R_T = {eng3(r, 'Ω')}"],
                    [f"Unrounded it's {eng(r, 'Ω', 6)}: RTD work usually keeps more figures, since 1 °C is only {eng(p['r0'] * ALPHA, 'Ω')}."])


def rtdt_gen(rng):
    p = rtdr_gen(rng)
    return {"r0": p["r0"], "r": round(p["r0"] * (1 + ALPHA * p["t"]), 2)}


def rtdt_valid(p):
    keys(p, "r0", "r")
    num(p, "r0", 1, 1e5), num(p, "r", 0.01, 1e6)
    return abs(rtdt_temp(p)) >= 1


def rtdt_temp(p):
    return (p["r"] / p["r0"] - 1) / ALPHA


def rtdt_view(p):
    return {"text": f"A {rtd_name(p['r0'])} reads {eng(p['r'], 'Ω', 6)} on the ohmmeter. What temperature is it at?",
            "hint": "Work backward: how far is the reading from the 0 °C resistance, as a fraction of it? Then divide by the coefficient."}


def rtdt_solve(p):
    t = rtdt_temp(p)
    ans = Elec(t, "temperature", signed=True)
    return Solution(ans,
                    ["Solve R_T = R_0 × (1 + α × T) for T: T = (R_T ÷ R_0 − 1) ÷ α",
                     f"T = ({eng(p['r'], 'Ω', 6)} ÷ {R(p['r0'])} − 1) ÷ {ALPHA}",
                     f"T = {fmt_num(p['r'] / p['r0'] - 1, 5)} ÷ {ALPHA}",
                     f"T = {ans.shown()}"])


def sg_gen(rng, **extra):
    return {"r0": rng.choice((120, 350)), "gf": rng.choice((2.0, 2.1)),
            "ue": rng.choice([u for u in range(-2500, 2550, 50) if abs(u) >= 100]), **extra}


def sg_valid(p, *more):
    keys(p, "r0", "gf", "ue", *more)
    num(p, "r0", 1, 1e5), num(p, "gf", 0.1, 10), num(p, "ue", -50000, 50000)
    return p["ue"] != 0


def sg_name(p):
    return f"{R(p['r0'])} strain gauge (gauge factor {p['gf']:.1f})"


def sgdr_view(p):
    how = "stretched" if p["ue"] > 0 else "squeezed"
    return {"text": f"A {sg_name(p)} is {how} to {p['ue']:+d} µε. By how much does its resistance change?",
            "hint": "The fractional change in resistance is the gauge factor times the strain. A microstrain is one millionth."}


def sgdr_solve(p):
    dr = p["r0"] * p["gf"] * p["ue"] * 1e-6
    return Solution(Elec(dr, "resistance", signed=True),
                    ["ΔR = R_0 × GF × ε",
                     f"ΔR = {R(p['r0'])} × {p['gf']:.1f} × {p['ue']} × 10^-6",
                     f"ΔR = {eng3(dr, 'Ω')}"],
                    [f"So it reads {eng(p['r0'] + dr, 'Ω', 6)}: a change far too small to see on its own, which is why gauges go in a bridge."])


def sgo_view(p):
    how = "stretched" if p["ue"] > 0 else "squeezed"
    return {"text": f"A quarter bridge runs from {V(p['vs'])}: three fixed {R(p['r0'])} arms and a {sg_name(p)} as the bottom-right "
                    f"arm. The gauge is {how} to {p['ue']:+d} µε. What does the bridge output read, with the red lead on the left "
                    "midpoint and the black lead on the right?",
            "hint": "Find the gauge's new resistance. Each leg is a divider: work out both midpoints from the bottom rail, then subtract right from left."}


def sgo_solve(p):
    rg = p["r0"] * (1 + p["gf"] * p["ue"] * 1e-6)
    va, vb = p["vs"] / 2, p["vs"] * rg / (p["r0"] + rg)
    out = va - vb
    return Solution(Elec(out, "voltage", signed=True),
                    [f"Gauge: R = R_0 × (1 + GF × ε) = {R(p['r0'])} × (1 + {p['gf']:.1f} × {p['ue']} × 10^-6) = {eng(rg, 'Ω', 6)}",
                     f"Left midpoint (two equal arms): V_A = V_s ÷ 2 = {mid(va, 'V')}",
                     f"Right midpoint: V_B = V_s × R_gauge ÷ (R_0 + R_gauge) = {eng(vb, 'V', 6)}",
                     f"V_out = V_A − V_B = {eng3(out, 'V')}"],
                    [f"The quarter-bridge shortcut, V_s × GF × ε ÷ 4, gives {eng3(p['vs'] * p['gf'] * abs(p['ue']) * 1e-6 / 4, 'V')} in size: close, "
                     "because the change is tiny."])


# ====================================================================== 10. Jumpers, wire colors, color code
# The color code matches the bench (static/circuit/js/core/colorcode.js).

CC = ("black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "gray", "white")
CC_TOL = {"brown": 1, "red": 2, "gold": 5, "silver": 10}
CC_MULT = {**{c: 10 ** i for i, c in enumerate(CC)}, "gold": 0.1, "silver": 0.01}


def cc_value(bands):
    n = 3 if len(bands) == 5 else 2
    sig = int("".join(str(CC.index(c)) for c in bands[:n]))
    return round(sig * CC_MULT[bands[n]], 6)


def cc_gen(rng, five=False):
    while True:
        digits = [rng.choice(CC[1:])] + [rng.choice(CC) for _ in range(2 if five else 1)]
        mult = rng.choice(("gold", "black", "brown", "red", "orange", "yellow", "green"))
        bands = digits + [mult, rng.choice(("brown", "red")) if five else rng.choice(("gold", "silver"))]
        if 1 <= cc_value(bands) <= 10e6:
            return {"bands": bands}


def cc_valid(p, n):
    keys(p, "bands")
    b = p["bands"]
    if not (isinstance(b, list) and len(b) == n):
        return False
    d = 3 if n == 5 else 2
    return (all(c in CC for c in b[:d]) and b[0] != "black" and b[d] in CC_MULT and b[-1] in CC_TOL)


def cc_view(p):
    n = len(p["bands"])
    return {"text": f"A {n}-band resistor reads {', '.join(p['bands'])} (left to right, tolerance band last). What is its resistance?",
            "hint": ("The first two bands are digits" if n == 4 else "The first three bands are digits")
                    + ", the next says how many zeros follow (gold divides by 10, silver by 100), and the last is the tolerance."}


def mult_text(m):
    return f"{m:,.0f}" if m >= 1 else f"{m:g}"      # 1,000 and 0.1, never "100 m"


def cc_solve(p):
    b = p["bands"]
    n = 3 if len(b) == 5 else 2
    digits = "".join(str(CC.index(c)) for c in b[:n])
    v = cc_value(b)
    return Solution(Elec(v, "resistance", slips=[(int(digits) * 10 ** (CC.index(b[n]) + 1), "One zero too many: the multiplier "
                                                  "band is the number of zeros after the digits, not one more.")] if b[n] in CC else []),
                    [f"Digits: {', '.join(f'{c} = {CC.index(c)}' for c in b[:n])} → {digits}",
                     f"Multiplier: {b[n]} = ×{mult_text(CC_MULT[b[n]])}",
                     f"R = {digits} × {mult_text(CC_MULT[b[n]])} = {eng3(v, 'Ω')}"],
                    [f"Tolerance: {b[-1]} = ±{CC_TOL[b[-1]]} %."])


def tol_view(p):
    return {"text": f"A resistor's bands are {', '.join(p['bands'])}. What is the highest resistance it can measure and still be "
                    "within its tolerance?",
            "hint": "Decode the value, then add the tolerance percentage of it."}


def tol_solve(p):
    v = cc_value(p["bands"])
    t = CC_TOL[p["bands"][-1]]
    hi = v * (1 + t / 100)
    return Solution(Elec(hi, "resistance", slips=[(v * (1 - t / 100), "That's the lowest. The highest adds the tolerance.")]),
                    [f"Value: {eng3(v, 'Ω')}", f"Tolerance: {p['bands'][-1]} = ±{t} %",
                     f"Highest: {eng3(v, 'Ω')} × (1 + {t} ÷ 100)", f"Highest = {eng3(hi, 'Ω')}"],
                    [f"Anything from {eng3(v * (1 - t / 100), 'Ω')} to {eng3(hi, 'Ω')} is in spec."])


def jmp_gen(rng):
    return {"vs": rng.choice(SUPPLIES), "rs": [resistor(rng, 100, 10e3) for _ in range(3)], "j": rng.choice((1, 2, 3))}


def jmp_valid(p):
    keys(p, "vs", "rs", "j")
    num(p, "vs", 0.1, 1000)
    return rs_ok(p, 3, 3) and p["j"] in (1, 2, 3)


def jmp_view(p):
    rs = p["rs"]
    return {"text": f"R1 ({R(rs[0])}), R2 ({R(rs[1])}) and R3 ({R(rs[2])}) are in series across a {V(p['vs'])} supply. A jumper "
                    f"wire was left across R{p['j']}. How much current flows?",
            "hint": "A jumper is a 0 Ω wire. Across a resistor, both ends of that resistor become the same point. What's left in series?"}


def jmp_solve(p):
    rs = p["rs"]
    left = [r for k, r in enumerate(rs, 1) if k != p["j"]]
    i = p["vs"] / sum(left)
    names = [f"R{k}" for k in (1, 2, 3) if k != p["j"]]
    return Solution(Elec(i, "current", slips=[(p["vs"] / sum(rs), "That's the current without the jumper. The jumpered resistor is "
                                                                  "shorted out, so leave it out of the total.")]),
                    [f"R{p['j']} is jumpered out: no current through it, 0 V across it.",
                     f"Total: R_T = {' + '.join(names)} = {R(left[0])} + {R(left[1])} = {mid(sum(left), 'Ω')}",
                     f"I = V ÷ R_T = {V(p['vs'])} ÷ {mid(sum(left), 'Ω')}", f"I = {eng3(i, 'A')}"],
                    [f"Without the jumper it would be {eng3(p['vs'] / sum(rs), 'A')}."])


TYPES = [
    Type("ohm", "1", "Ohm's law: find I, R or V", ohm_gen, ohm_valid, ohm_view, ohm_solve),
    Type("power", "1", "Power from two of V, I and R", power_gen, power_valid, power_view, power_solve),
    Type("series", "1", "Series circuit", series_gen, series_valid, series_view, series_solve),
    Type("parallel", "1", "Parallel resistance", parallel_gen, parallel_valid, parallel_view, parallel_solve),
    Type("vdiv", "1", "Voltage divider", vdiv_gen, vdiv_valid, vdiv_view, vdiv_solve),
    Type("idiv", "1", "Current divider", idiv_gen, idiv_valid, idiv_view, idiv_solve),
    Type("bridge_rx", "2", "Bridge: the unknown resistor at balance", rx_gen, rx_valid, rx_view, rx_solve),
    Type("bridge_out", "2", "Bridge: output voltage when unbalanced", bout_gen, bout_valid, bout_view, bout_solve),
    Type("loaded_vout", "3", "Loaded divider: the output voltage", ld_gen, ld_valid, ldv_view, ldv_solve),
    Type("loaded_i", "3", "Loaded divider: bleeder, load or total current",
         lambda rng: ld_gen(rng, ask=rng.choice(("ib", "il", "it"))),
         lambda p: p["ask"] in ASK and ld_valid(p, "ask"), ldi_view, ldi_solve),
    Type("loaded_drop", "3", "Loaded divider: how much the load lowers the output", ld_gen, ld_valid, ldd_view, ldd_solve),
    Type("thev_v", "4", "Thevenin voltage", th_gen, th_valid, thv_view, thv_solve),
    Type("thev_r", "4", "Thevenin resistance", th_gen, th_valid, thr_view, thr_solve),
    Type("thev_il", "4", "Load current from the Thevenin equivalent", th_gen, th_valid, thi_view, thi_solve),
    Type("pot_div", "5", "Pot as a divider: the wiper voltage", potdiv_gen, potdiv_valid, potdiv_view, potdiv_solve),
    Type("pot_rheo", "5", "Pot as a rheostat: the current", lambda rng: rheo_gen(rng, frac=rng.choice(FRACS)),
         lambda p: rheo_valid(p, "frac") and 0.01 <= num(p, "frac", 0.01, 0.99), rheo_view, rheo_solve),
    Type("pot_range", "5", "Rheostat: the most or least current", lambda rng: rheo_gen(rng, ask=rng.choice(("max", "min"))),
         lambda p: p["ask"] in ("max", "min") and rheo_valid(p, "ask"), range_view, range_solve),
    Type("led_r", "6", "LED: the series resistor", lambda rng: led_gen(rng, **{"if": rng.choice(LED_MA) / 1000}), led_if_valid,
         ledr_view, ledr_solve),
    Type("led_i", "6", "LED: the current with a given resistor", ledi_gen,
         lambda p: led_valid(p, "r") and num(p, "r", 1, 1e7) > 0,
         ledi_view, ledi_solve),
    Type("led_p", "6", "LED: the resistor's power", lambda rng: led_gen(rng, **{"if": rng.choice(LED_MA) / 1000}), led_if_valid,
         ledp_view, ledp_solve),
    Type("fuse_i", "7", "Fuse: the current through it", fuse_gen, fuse_valid, fusei_view, fusei_solve),
    Type("fuse_fault", "7", "Fuse: the current when a part shorts",
         lambda rng: {**fuse_gen(rng), "rating": rng.choice((0.5, 1, 2, 3, 5))},
         lambda p: fuse_valid(p, "rating") and num(p, "rating", 0.01, 100) > 0, fusef_view, fusef_solve),
    Type("fuse_size", "7", "Fuse: picking the rating", lambda rng: fuse_gen_size(rng), fuse_valid, fuses_view, fuses_solve),
    Type("rc_tau", "8", "RC: the time constant", rc_gen, rc_valid, tau_view, tau_solve),
    Type("rc_charge", "8", "RC: the voltage while charging", lambda rng: rc_gen(rng, vs=rng.choice(SUPPLIES), n=rng.choice(TAUS)),
         rcv_valid, chg_view, chg_solve),
    Type("rc_discharge", "8", "RC: the voltage while discharging", lambda rng: rc_gen(rng, vs=rng.choice(SUPPLIES), n=rng.choice(TAUS)),
         rcv_valid, dis_view, dis_solve),
    Type("rc_full", "8", "RC: the time to charge fully", rc_gen, rc_valid, full_view, full_solve),
    Type("rtd_r", "9", "RTD: resistance at a temperature", rtdr_gen, rtdr_valid, rtdr_view, rtdr_solve),
    Type("rtd_t", "9", "RTD: temperature from a reading", rtdt_gen, rtdt_valid, rtdt_view, rtdt_solve),
    Type("sg_dr", "9", "Strain gauge: the change in resistance", sg_gen, sg_valid, sgdr_view, sgdr_solve),
    Type("sg_out", "9", "Strain gauge: a quarter bridge's output", lambda rng: sg_gen(rng, vs=rng.choice((2.5, 5, 10))),
         lambda p: sg_valid(p, "vs") and num(p, "vs", 0.1, 100) > 0, sgo_view, sgo_solve),
    Type("cc_4band", "10", "Color code: read 4 bands", cc_gen, lambda p: cc_valid(p, 4), cc_view, cc_solve),
    Type("cc_5band", "10", "Color code: read 5 bands", lambda rng: cc_gen(rng, five=True), lambda p: cc_valid(p, 5), cc_view, cc_solve),
    Type("cc_tol", "10", "Color code: the tolerance range", cc_gen, lambda p: cc_valid(p, 4), tol_view, tol_solve),
    Type("jumper_i", "10", "A jumper across a resistor", jmp_gen, jmp_valid, jmp_view, jmp_solve),
]


def fuse_gen_size(rng):
    while True:                       # a normal current a standard fuse can cover (125 % at most 20 A)
        p = fuse_gen(rng)
        if 1.25 * fuse_numbers(p)["par"] <= FUSE_STD[-1]:
            return p
