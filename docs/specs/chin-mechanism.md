# Spec: under-chin jaw mechanism

Status: **draft, on hold** until the printed jaw hinge (PR #19) has been test-printed. Changes to
the hinge (arm size, hole fit, opening limit) feed straight into this, so settle those first.

## Goal

With a moving jaw, the head's lower jaw opens and closes with the wearer's own jaw. The app designs
the parts that link them, places them from the wearer's measurements, and checks how far the jaw
will open, whether anything jams, rubs or presses on the throat, and how much adjustment is left.

Out of scope: lever and linkage mechanisms, springs other than elastic, and powered or animatronic
jaws.

## Options

A new **Chin mechanism** setting, shown only with a moving jaw:

| Option | What it is | Opens the jaw | Closes the jaw |
| --- | --- | --- | --- |
| **None** | Today's behaviour: the hinge only. | – | – |
| **Chin strap** | Elastic or webbing anchored to each side of the jaw, running under the wearer's chin. | Strap pulls the jaw down with the chin. | Strap tension pulls it back up. |
| **Chin cup** | A padded cradle hung from the inside of the jaw, where the chin rests. Return elastic from the head to the jaw. | Chin pushes the cup down. | Elastic pulls the jaw shut. |
| **Cup and strap** | The cup, plus a strap behind the chin instead of the return elastic. | Chin pushes the cup. | Strap pulls the jaw up with the chin. |

Default suggestion: **Chin cup** for printed bases, **Chin strap** for foam bases. The final
default should follow what works in the user's test prints.

### Printed base

- **Strap anchors.** A slot on each jaw arm, or on the jaw wall just in front of the arm, sized for
  the strap width. It should sit on the strong part of the arm, not the web.
- **Chin cup bracket.** A printed bracket from the jaw floor (inside) to the cup, with **height
  slots** (about ±10 mm) and **fore/aft slots** (about ±10 mm) so each wearer can adjust it. The
  cup is a separate printed part, screwed or bolted to the bracket so it can be swapped or padded.
- **Return elastic anchors.** A hook or slot on the jaw (ahead of the hinge) and a matching one on
  the head shell (above and behind the hinge, inside the cheek), so the elastic runs roughly square
  to the jaw arm.
- New PrintPart kind: `'chin'` (bracket, cup). Same STL/ZIP pipeline and parts table.

### Foam base

- **Chin cup** as a foam pattern piece, a shallow cup from a flat pattern with darts, glued into
  the jaw. A layer of thin padding goes inside it.
- **Strap and elastic**: instructions only, plus a template for where to glue or sew the anchors
  (fabric tabs glued into the jaw foam).

## Measurements from the user

All optional; each has a default from the template head, so the feature works without them. They
belong with the existing wearer setting (head circumference) in the Fit tab, under a **Jaw**
heading, each with a short "how to measure" hint.

| Measurement | How to measure | Typical | Used for |
| --- | --- | --- | --- |
| Head circumference | *(exists)* | 540–600 mm | Places and scales the wearer's head. |
| **Eye line to chin** | Mouth closed, from the line between the pupils straight down to the underside of the chin. | 110–130 mm | Height of the chin inside the head, so the cup lands under it. |
| **Ear to chin** | From the small flap in front of the ear opening (tragus) to the tip of the chin, mouth closed. | 120–145 mm | Radius of the wearer's jaw arc. The real jaw both pivots and slides forward; this is the simple pivot model. |
| **Comfortable chin drop** | With a ruler held against the face: the tip of the chin with the mouth closed, then opened as wide as you would while talking or expressing. | 15–25 mm | How far the head's jaw opens in normal wear. |
| **Full chin drop** | The same, mouth opened wide. | 35–50 mm | The limit: the head's jaw must not hit its stop (32°), and the cup must not jam. |
| **Chin width** | Across the front of the chin, mouth closed. | 40–60 mm | Width of the cup or strap. |
| **Padding under the chin** | Balaclava, beard or anything else worn under the head. | 0–10 mm | Clearance between the chin and the cup. |

The Fit tab should show the measured points on the mannequin (eye line, chin, ear point), so the
user can see the model agrees with them.

## Geometry and checks

### Model

- **Wearer's jaw.** Pivot T near the ear (from the mannequin, placed by the eye-line and ear-to-chin
  measurements); chin point C. Opening rotates C about T by β, where `chin drop ≈ |C − T| · β`.
  The mannequin's jaw is static today; it needs a way to open (rotate the jaw part of the SDF about
  T) for the preview and the checks.
- **Head's jaw.** Hinge H (existing `buildMouth().hinge`), opening angle α, contact point P on the
  cup or strap at distance r from H.

### What the app computes and shows

- **Gain:** head-jaw angle α for the comfortable and the full chin drop. Roughly `α ≈ drop / r`, but
  compute it properly by solving the contact (the chin keeps touching the cup as both rotate).
- **Slide:** how far the chin slides across the cup over the full opening. H and T are different
  pivots, so the chin and cup move on different arcs. The cup must be at least this much longer
  than the chin contact, fore and aft.
- **Stop:** the full chin drop must not open the head's jaw past the hinge's 32° (the arms are built
  to clear the cheeks to that angle). Warn, and suggest moving the cup back towards the hinge.
- **Lift-off and jamming:** with a cup only, the jaw must follow the chin back up (enough elastic
  force against the jaw's weight). With a strap, the strap must not go slack or over-tighten
  across the opening. Report the strap length change.
- **Throat clearance:** the cup, bracket and strap stay clear of the throat with the head tilted
  forward (check the neck region of the mannequin at, say, 20° of head tilt).
- **Adjustment left:** where the cup ends up within its slots. Warn if it hits the end of a slot.

### Elastic return

- Force needed: the jaw's weight (from the jaw part's volume and PLA density, or the foam weight)
  times its lever arm about H, plus a margin. Suggest an elastic width and a stretch (for example
  "6 mm flat elastic, stretched 20–30%").
- Keep it gentle: the wearer works against it all day. Give an upper limit and say so in the guide.

## UI

- **Design / Features:** the Chin mechanism select (with a moving jaw only), with a one-line
  explanation of each option.
- **Fit tab:** the jaw measurements, and a **Jaw motion** report: gain (° per 10 mm of chin drop),
  angle at the comfortable and full drop, slide, adjustment left, and warnings.
- **Viewport:** the existing jaw slider also opens the mannequin's jaw with the matching chin drop,
  with the cup and strap drawn, so jamming or gaps show up.
- **3D print tab:** the new parts in the parts table; strap and elastic in the materials notes.

## Assembly guide

- Materials: strap or elastic (width and length), cup padding, screws for the bracket.
- A new step after "Fit the moving jaw": **Fit the chin cup / strap**, with a picture of the jaw
  open and the cup highlighted. Include the adjust-to-fit procedure: put the head on, slide the cup
  until it just touches the chin with the mouth closed, tighten, then check the full opening.
- The glue-on-the-coat step: leave access to the cup screws and the strap anchors.

## Watch out for

- **Two pivots.** The wearer's jaw pivots near the ear; the head's jaw pivots 55 mm behind the
  mouth corner (the Hinge position setting). They never move together exactly, so the parts must
  allow sliding: a shallow cradle, not a snug cup.
- **The head rides on the wearer.** Every push on the cup pushes the head up. The head needs to be
  held firmly (a hard hat liner, a head strap or snug padding), or opening the mouth just lifts the
  whole head. Say so in the guide.
- **Nothing around the neck.** The strap goes under the chin and is anchored to the jaw only, never
  around the throat. Use elastic or a hook-and-loop joint that comes apart under a hard pull.
- **Shallow jaws.** On short-muzzle heads (the cat, otter and rabbit presets) the hinge arms barely
  join the jaw. A chin cup loads exactly that joint, so warn more strongly, or carry the cup load
  through a bracket fixed to the jaw floor rather than the arms.
- **Jaw weight.** A printed jaw is heavy enough to fall open by itself. With a cup only, the return
  elastic has to beat its weight. A foam jaw is light, so it may only need a strap.
- **The 32° stop.** A big chin drop with the cup far forward can open past what the hinge arms
  clear. Check it, and prefer moving the cup back over raising the limit.
- **Comfort and cleaning.** The padding is removable and washable. No hard print edges against the
  skin. Ventilation under the chin is unchanged.
- **Noise.** Printed parts can click or clack. Felt or foam on the contact faces.
- **Glasses and beards.** Padding under the chin changes where the chin sits; it's one of the
  measurements.
- **Throat fur.** More opening stretches the throat fur more (already noted for the moving jaw).
  The guide should repeat the stretchy fur or gusset advice when the gain is high.
- **Accuracy of the wearer model.** The mannequin is generic and scaled by one number today. The
  adjustment slots matter more than precise placement. Test prints are the real check.

## Implementation outline

1. **Model:**
   - `Design.features.chinMechanism: 'none' | 'strap' | 'cup' | 'cupStrap'`.
   - Wearer jaw measurements in the design, sanitized with defaults.
   - The mannequin gets a jaw pivot and an open angle.
2. **`src/model/chinMechanism.ts` (pure):**
   - The wearer's chin, its pivot and arc.
   - The contact solve.
   - Gain, slide, stop and lift-off checks.
   - Strap length change; elastic force.
3. **`src/print/chinParts.ts`:** bracket with slots, cup, strap anchors, elastic hooks, wired into
   `buildPrint` with `fitToBed`, and the notes.
4. **Foam:** a chin cup pattern piece (in `buildPattern`), plus anchor tab templates.
5. **UI:** the feature select, the Fit tab measurements and report, the viewport preview of the
   mannequin jaw and the parts, and the print parts table.
6. **Guide:** materials, the new step and its picture.
7. **Tests:**
   - Gain within sensible bounds on every preset.
   - The full drop stays under the stop with default measurements.
   - The parts are closed and fit the bed.
   - The slots cover the measurement ranges in the table.
   - The strap never goes around the neck region.
   - The guide step is there for each option.
8. **Docs:** README feature list and design notes.

## Open questions

- Which mechanism worked in the hinge test prints, and is the 32° limit about right in practice?
- Should the cup bolt to the jaw arms (shares the hinge's strength) or to the jaw floor (separate
  from it, better on shallow jaws)?
- One cup size with padding to fit, or sizes from the chin width?
- Should the comfortable opening drive the *design* (moving the cup to get a target opening angle,
  for example 20° at the comfortable drop), or only be reported?
