# Attempt C (character first): relay notes

Checkout `/tmp/claude-0/s/720324897355/scratchpad/v2/wt/c` (branch wip/v2-c, started at 2dead80). All code in `client/`.

## Design (decided in leg 1)

### Nose = a tilted dome that caps the top-front corner ("chord dome")
`headModel.ts`: the nose solid is no longer an axis-aligned ellipsoid pushed out of the front face.
- **Frame.** `n = (0, sin τ, cos τ)` is the direction the nose faces, `t = (0, cos τ, −sin τ)` runs up its
  face toward the bridge, `τ = noseTilt` (new slider, degrees, default 40, group nose). Local coords of a
  point: `a = |x|`, `b = (q−E)·t`, `c = (q−E)·n (+ q·a²)`.
- **Placement** (constructor, pure function of the params, marching the muzzle-only field `muz`):
  `surf(b, a)` = height `c` of the bare snout seen along `−n`. Find the corner `bA = argmax surf`, then the
  chord centre `b0` by bisection on `surf(b0+H) = surf(b0−H)` (`H = noseHeight/2`): the nose's top end
  lies on the bridge and its bottom end on the front face, both flush. `c0` = that level; `E` = chord
  centre. So the nose's plane cuts the corner off and its dome replaces it.
- **Dome height** `D = sagitta + lift`, `lift = 2 + 0.9·noseProtrusion`, sagitta = how far the bare corner
  rises above the chord (sampled, divided by `sqrt(1−ρ²)` so the corner never pokes through the dome).
  Below the chord plane the solid continues as a plug of depth `Din` (so the footprint does not shrink
  where the snout falls away); the plane is bent sideways (`c += q·a²`) so the rim is flush at the sides.
- **Guarantees by construction.** The nose's own frontmost point is `E + (−H² sinτ·t + D² cosτ·n)/Z`,
  `Z = sqrt(H² sin²τ + D² cos²τ)`: it sits at gauge radius `ρ = H sinτ/Z` below the centre. The tilt is
  reduced (flat noses face forward) and/or `D` raised until `ρ ≤ 0.72` (pole inside the outline with
  margin) and the nose leads the bare snout (`zTip0`) by ≥ 2 mm. Mean normal of a full dome = `n`, so
  `noseTiltDeg ≈ noseTilt`.
- **Planform = gauge** `ρ(a, b)` (homogeneous of degree 1, convex, smooth):
  `ρ² = (1−w)(ea² + eb²) + w·sqrt(T⁴ + S₊⁴ + S₋⁴)`, `ea = a/W`, `eb = b/H`, `T = max(0, eb)` (flat top
  edge), `S± = max(0, (±ea(1+β) − eb)/β)`, `β = 2^(1/4)` (two sides meeting in a rounded apex at
  `eb = −1`). `w` = triangle weight from `noseShape` (0 = ellipse, 1 = rounded triangle with a flat top);
  `ea` is rescaled so the outline is exactly `noseWidth` wide. Solid: `ρ² + (c/D)² = 1` (`Din` for c < 0).
- **Outline** (`regions.buildNose`): traced on the finished surface, per meridian θ from the front pole
  outward, as the first place where the nose stops being the nearer solid (`noseField ≥ bare field`),
  via `model.noseEdgeZ(θ)`. Star-shaped around the pole by construction and matches the bulge.
- **Tip profile.** The front face leans back below the nose (`rake`, tied to chinRecede) so the lip
  pads have room behind the nose; the chin room (`hhChin`, `yRecede`) uses an estimate of the nose's
  bottom (`yTopTip − 2H cos τ`). `buildLip` takes the philtrum's start from the real nose edge at θ = π.
  The mouth therefore moves up with the nose (about mid-height of the snout front, as in the references).
- `zTip0` still uses the old nose height (`noseYRef`) so no base changes its snout length.

### Lips = smooth functions of a height above an analytic lip curve (NOT BUILT YET)
Replace the closest-point-on-polyline code in `lipDisp` (and the 12 smoothing passes in `buildLip`):
- `lipCurveY` becomes C1 with flat ends: `x ≤ xLobe: ySplit − D(1−cos(πx/xLobe))/2`;
  `xLobe..xJoin: ySplit − D + 0.7D(1−cos(πu))/2`; `x ≥ xJoin: yJoin`. Even in x, zero slope at 0.
- Height of the line at a point: `Y(x, z) = Yf(|x|) + Ys(z) − yJoin`,
  `Ys(z) = lerp(yCorner, yJoin, smoothstep(zMC, zJoin, z))`. Signed distance-like height
  `s = (y − Y)/sqrt(1 + Yx² + Yz²)` (first-order distance; smooth everywhere, no nearest-segment search).
- `model.lip` is traced from the same `Y` (front part by x with `frontLocate`, side part by z with
  `sideLocate` + 2 fixed-point steps), so the crease lies exactly on the line.
- Displacement `= fade(z)·[amp·lobe(x)·sigmoid((s−s0)/a)·env(s/reach) − crease·exp(−(s/w)²)]` with
  `env = (1−σ²)²`, widths ≥ 3 mm; philtrum = `1 − g·exp(−(x/wp)²)` on the pad term; lower-lip tuck from
  the sigmoid's negative side. `amp` is capped (a scalar, in `buildLip`) by the room behind the nose so
  the pads never pass the nose (`zFront − 2`).
- If ridges remain at app resolution: make the viewport mesh rows denser at the muzzle
  (`buildHeadMesh`, non-uniform v, same vertex count).

## State
**Coordinator's note.** Leg 1 was cut off by a usage limit before it could fill in this section. What is on disk:
- The nose design above is implemented in the working tree, UNCOMMITTED (headModel.ts about +280 / -45, params.ts: the noseTilt slider, baseStyle.ts, regions.ts: buildNose through noseEdgeZ). It type-checks. First step for the next engineer: commit it (a work-in-progress commit is fine).
- Quick evaluation of exactly that state: out/c/q2 (metrics.txt and the clay sheet of the 8 key bases). q1 is the state one edit earlier. Nobody has looked at q2's sheet yet.
- Numbers from q2 (8 key bases, the starting code in brackets): tilt 36-50 deg (-4 to 6), share of the nose facing up 0.39-0.50 (0.08-0.26), triangularity 0.31-0.61 (0.04-0.29), frontmost point on the nose on all 8, nose width and height within 1.5 mm of before.
- To check in q2: nose lead is 19 mm on both wolves (11 before: the nose may stick out too far; look at the side view) and thin on realistic rabbit (1.7 mm), toony cat (3.2) and toony dragon (3.4). Head build 147 ms and mesh 51 ms on toony ferret against 107 and 31: one noisy sample, or the cost of the placement search; measure again.
- The lips are still the old code (closest point on a polyline, 12 smoothing passes) and now clash with the moved nose: lip-zone dihedral max about 180 deg on toony cat, toony dragon and realistic rabbit, off-line p99 149 on realistic rabbit. Expected until the lip design above is built; that is the next big item.
- Not started: everything in HANDOVER.md from the lips on (lips, slider sweep, all 24 bases through the presets and toonify, the app, tests, README, full evaluation, check.sh).

(Keep this section current: replace it at the end of each leg, and add a line to it after each step you finish.)
