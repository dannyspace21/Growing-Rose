"""Generate a stylized rose icon from one rule: nested rings of petals,
loose and open on the outside, tighter toward a spiral centre.

Each ring k is an ellipse (rim seen in perspective). Back halves are drawn
outer->inner (inner surfaces of the cup), front halves inner->outer, so every
ring shows as a band on the back and on the front. Usage: python3 rose_gen.py out.svg
"""
import math, sys

CX, CY0 = 512, 412
N = 5
A0 = 212
SHRINK = 0.76          # each ring is this fraction of the previous width
TILT = 0.42            # b/a: viewing angle from slightly above
RISE = 16               # inner rings sit slightly higher (bud stands up)
DRIFT = 4              # small rightward drift per ring: the spiral turn
CUP_BOTTOM = 618
SHOW_FRONT_HL = False

rings = []
a = A0
for k in range(N):
    rings.append(dict(a=a, b=a * TILT, cx=CX + DRIFT * k, cy=CY0 - RISE * k))
    a *= SHRINK

def P(r, t):
    return (r["cx"] + r["a"] * math.cos(t), r["cy"] + r["b"] * math.sin(t))

def f(p):
    return f"{p[0]:.1f} {p[1]:.1f}"

def mix(c1, c2, u):
    c1 = [int(c1[i:i + 2], 16) for i in (1, 3, 5)]
    c2 = [int(c2[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{round(x + (y - x) * u):02X}" for x, y in zip(c1, c2))

def petals_per_ring(k):
    return 3

def looseness(k):
    # how far each petal edge bulges outward: loose outside, tight inside
    return 0.30 * (1 - k / N) + 0.06

out = []
add = out.append

add('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">')
add('  <!-- Growing Rose icon: stylized rose, nested petal rings from loose outside to a tight spiral centre. Original drawing. -->')
add('  <defs>')
add('    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FDF7F5"/><stop offset="1" stop-color="#F5E3DF"/></linearGradient>')
for k, r in enumerate(rings):
    u = k / (N - 1)
    top = mix("#DE5373", "#B8304F", u)
    bot = mix("#A82A4A", "#7E1D3A", u)
    y0 = r["cy"] + r["b"] * 0.6
    add(f'    <linearGradient id="front{k}" gradientUnits="userSpaceOnUse" x1="0" y1="{y0:.0f}" x2="0" y2="{y0 + 150:.0f}">'
        f'<stop offset="0" stop-color="{top}"/><stop offset="1" stop-color="{bot}"/></linearGradient>')
r0 = rings[0]
cup = (f"M{CX - r0['a'] - 14} {r0['cy'] - 40} "
       f"C{CX - r0['a'] - 14} {r0['cy'] + 170} {CX - 150} {CUP_BOTTOM} {CX} {CUP_BOTTOM} "
       f"C{CX + 150} {CUP_BOTTOM} {CX + r0['a'] + 14} {r0['cy'] + 170} {CX + r0['a'] + 14} {r0['cy'] - 40} "
       f"L{CX + r0['a'] + 40} 100 L{CX - r0['a'] - 40} 100 Z")
add(f'    <clipPath id="cup"><path d="{cup}"/></clipPath>')
add('  </defs>')
add('  <rect width="1024" height="1024" rx="224" fill="url(#bg)"/>')

# stem, leaves, sepals
add(f'  <path d="M512 {CUP_BOTTOM - 10} C518 690 504 790 516 910" stroke="#4E7D5B" stroke-width="22" fill="none" stroke-linecap="round"/>')
add('  <path d="M510 740 C468 672 398 642 318 648 C350 722 430 762 510 740 Z" fill="#6E9C78"/>')
add('  <path d="M506 736 C450 700 390 674 340 662" stroke="#A9C9AE" stroke-width="6" fill="none" stroke-linecap="round"/>')
add('  <path d="M516 818 C558 748 628 718 708 724 C678 798 598 838 516 818 Z" fill="#4E7D5B"/>')
add('  <path d="M520 814 C576 778 636 752 688 738" stroke="#86AE8F" stroke-width="6" fill="none" stroke-linecap="round"/>')
add(f'  <path d="M500 {CUP_BOTTOM - 8} C466 {CUP_BOTTOM + 18} 426 {CUP_BOTTOM + 34} 388 {CUP_BOTTOM + 36} C420 {CUP_BOTTOM + 8} 460 {CUP_BOTTOM - 8} 500 {CUP_BOTTOM - 18} Z" fill="#4E7D5B"/>')
add(f'  <path d="M524 {CUP_BOTTOM - 8} C558 {CUP_BOTTOM + 18} 598 {CUP_BOTTOM + 34} 636 {CUP_BOTTOM + 36} C604 {CUP_BOTTOM + 8} 564 {CUP_BOTTOM - 8} 524 {CUP_BOTTOM - 18} Z" fill="#4E7D5B"/>')

# dark bowl underlay so no background shows between petals
add(f'  <ellipse cx="{r0["cx"]}" cy="{r0["cy"]}" rx="{r0["a"]}" ry="{r0["b"]:.1f}" fill="#8C2340"/>')
add(f'  <path d="M{CX - r0["a"]} {r0["cy"]} C{CX - r0["a"]} {r0["cy"] + 170} {CX - 150} {CUP_BOTTOM} {CX} {CUP_BOTTOM} '
    f'C{CX + 150} {CUP_BOTTOM} {CX + r0["a"]} {r0["cy"] + 170} {CX + r0["a"]} {r0["cy"]} Z" fill="#8C2340"/>')

# back halves, outer -> inner: inner surface of each ring, darker toward the centre
for k, r in enumerate(rings):
    m = petals_per_ring(k)
    shift = (math.pi / m) * 0.5 * (k % 2)
    loose = looseness(k)
    d = f"M{f(P(r, math.pi))}"
    edges = []
    ts = [math.pi + shift + j * math.pi / m for j in range(m + 1)]
    ts = [math.pi] + [t for t in ts[1:] if t < 2 * math.pi - 0.05] + [2 * math.pi]
    for t0, t1 in zip(ts, ts[1:]):
        tm = (t0 + t1) / 2
        pm = P(r, tm)
        # push control point outward (up) for a rounded petal top
        c = (pm[0] + (pm[0] - r["cx"]) * loose, pm[1] - r["b"] * loose * 2.2)
        d += f" Q{f(c)} {f(P(r, t1))}"
        edges.append(f"M{f(P(r, t0))} Q{f(c)} {f(P(r, t1))}")
    d += f" A{r['a']:.1f} {r['b']:.1f} 0 0 1 {f(P(r, math.pi))} Z"
    u = k / (N - 1)
    add(f'  <path d="{d}" fill="{mix("#9C2846", "#5E1328", u)}"/>')
    rim = mix("#E9798F", "#B8405E", u)
    for e in edges:
        add(f'  <path d="{e}" stroke="{rim}" stroke-width="{max(2.5, 4.5 - k * 0.5):.1f}" fill="none" stroke-linecap="round" opacity="0.6"/>')

# closed bud at the centre: a dome with a wrapped spiral
rc = rings[-1]
bx, by = rc["cx"], rc["cy"]
ba, bb = rc["a"] * 0.92, rc["b"] * 1.9
add(f'  <ellipse cx="{bx:.1f}" cy="{by:.1f}" rx="{ba:.1f}" ry="{bb:.1f}" fill="url(#front{N - 1})"/>')
pts = []
for i in range(400):
    th = i * 0.06
    rr = 1.5 + i * 0.075
    if rr > ba * 0.82:
        break
    pts.append((bx + rr * math.cos(th), by - bb * 0.15 + rr * (bb / ba) * 0.75 * math.sin(th)))
path = "M" + " L".join(f(p) for p in pts)
add(f'  <path d="{path}" stroke="#6A1630" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>')
hpts = [(x - 2, y - 3) for x, y in pts[len(pts) // 3:]]
add(f'  <path d="M{" L".join(f(p) for p in hpts)}" stroke="#EE8FA4" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.8"/>')

# front halves, inner -> outer, clipped to the cup silhouette
add('  <g clip-path="url(#cup)">')
for k in reversed(range(N)):
    r = rings[k]
    m = petals_per_ring(k)
    shift = (math.pi / m) * 0.5 * ((k + 1) % 2)
    loose = looseness(k)
    WRAP = 0.12 if k == 0 else 0.0
    ts = [-shift - math.pi / m + j * math.pi / m for j in range(m + 3)]
    spans = []
    for t0, t1 in zip(ts, ts[1:]):
        t0c, t1c = max(t0, -WRAP), min(t1, math.pi + WRAP)
        if t1c - t0c > 0.15:
            spans.append((t0c, t1c))
    # draw alternate petals first so neighbours overlap consistently
    order = spans[::2] + spans[1::2]
    for t0, t1 in order:
        t0e, t1e = max(t0 - 0.04, -WRAP), min(t1 + 0.04, math.pi + WRAP)
        p0, p1 = P(r, t0e), P(r, t1e)
        pm = P(r, (t0e + t1e) / 2)
        c = (pm[0] + (pm[0] - r["cx"]) * loose * 0.6, pm[1] + r["b"] * loose * 1.6)
        bottom = CUP_BOTTOM + 10
        SIDE2, BASE = (1.0, 0.9) if k == 0 else (0.7, 0.35)
        def side(p):
            # cup side: falls from the rim end and tapers toward the base
            return (f"C{p[0] + (p[0] - CX) * 0.16:.1f} {p[1] + 50:.1f} "
                    f"{CX + (p[0] - CX) * SIDE2:.1f} {bottom - 60:.1f} "
                    f"{CX + (p[0] - CX) * BASE:.1f} {bottom:.1f}")
        b1 = (CX + (p1[0] - CX) * 0.35, bottom)
        d = (f"M{f(p0)} Q{f(c)} {f(p1)} "
             f"{side(p1)} L{CX + (p0[0] - CX) * BASE:.1f} {bottom:.1f} "
             f"C{CX + (p0[0] - CX) * SIDE2:.1f} {bottom - 60:.1f} {p0[0] + (p0[0] - CX) * 0.16:.1f} {p0[1] + 50:.1f} {f(p0)} Z")
        if k > 0:
            # inner rings: crescent petals that taper to points where they wrap round the sides
            ro = rings[k - 1]
            drop = (ro["cy"] + ro["b"]) - (r["cy"] + r["b"]) + 26
            b2 = r["b"] + drop
            def Q(t):
                return (r["cx"] + r["a"] * math.cos(t), r["cy"] + b2 * math.sin(t))
            d = (f"M{f(p0)} Q{f(c)} {f(p1)} L{f(Q(t1e))} "
                 f"A{r['a']:.1f} {b2:.1f} 0 0 0 {f(Q(t0e))} Z")
        add(f'    <path d="{d}" fill="url(#front{k})"/>')
        # rolled-edge highlight on the middle of the rim only, so joins stay clean
        hl = mix("#F7B9C6", "#E27D93", k / (N - 1))
        q0 = P(r, t0e + (t1e - t0e) * 0.12)
        q1 = P(r, t1e - (t1e - t0e) * 0.12)
        qc = (c[0], c[1] - r["b"] * loose * 0.25)
        if SHOW_FRONT_HL: add(f'    <path d="M{f(q0)} Q{f(qc)} {f(q1)}" stroke="{hl}" stroke-width="{max(2.5, 4.5 - k * 0.5):.1f}" fill="none" stroke-linecap="round" opacity="0.55"/>')
add('  </g>')

# loose outer petals flaring at the sides, tips curling outward
L = CX - r0["a"]
R = CX + r0["a"]
cy = r0["cy"]
add(f'  <path d="M{L + 74} {cy + 168} C{L + 6} {cy + 104} {L - 18} {cy + 40} {L - 38} {cy - 30} '
    f'C{L + 4} {cy - 22} {L + 46} {cy + 6} {L + 72} {cy + 52} C{L + 96} {cy + 92} {L + 98} {cy + 134} {L + 74} {cy + 168} Z" fill="url(#front0)"/>')
add(f'  <path d="M{L - 34} {cy - 28} C{L + 6} {cy - 20} {L + 44} {cy + 8} {L + 68} {cy + 50}" stroke="#F7B9C6" stroke-width="4.5" fill="none" stroke-linecap="round"/>')
add(f'  <path d="M{R - 74} {cy + 168} C{R - 6} {cy + 104} {R + 18} {cy + 40} {R + 38} {cy - 30} '
    f'C{R - 4} {cy - 22} {R - 46} {cy + 6} {R - 72} {cy + 52} C{R - 96} {cy + 92} {R - 98} {cy + 134} {R - 74} {cy + 168} Z" fill="url(#front0)"/>')
add(f'  <path d="M{R + 34} {cy - 28} C{R - 6} {cy - 20} {R - 44} {cy + 8} {R - 68} {cy + 50}" stroke="#F7B9C6" stroke-width="4.5" fill="none" stroke-linecap="round"/>')

add('</svg>')
open(sys.argv[1], "w").write("\n".join(out) + "\n")
