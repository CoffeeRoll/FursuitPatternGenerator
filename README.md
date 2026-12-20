# Fursuit Head Designer

A web app for designing a fursuit head in 3D and printing its **sewing pattern at 1:1 scale**.

Start from a generic base head or a species preset (wolf, fox, husky, cat, bear, rabbit, raccoon,
deer, otter, ferret, dragon). Shape it with character-creator style sliders, then paint markings and
arrange the fur seams. The app splits the head into panels, flattens each panel and lays the pieces
out on printer pages. You get:

* **Fur pieces**: seam allowance included, seam letters, notches, nap (pile) direction arrows, a
  colour per marking and the pile length to buy (e.g. "22 mm (7/8") pile").
* **Foam base pieces**: the same panels without seam allowance, for a butt-joined, contact-cemented
  foam head. The eye and neck openings are cut out. They are sized for the foam thickness set under
  Head › Base (or Fit › Wearer), and seams that have to turn a corner are marked with the bevel to cut (see below).
* **Templates**: eye opening (mesh/buckram) with iris and pupil guides, ear inserts, tongue insert
  and teeth strips.
* **Mouth pieces** (moving jaw): palate, lower mouth lining, mouth back and tongue.
* **Fur neck pieces** (optional): the upper and lower neck (or a front and a back) that run from
  the neck opening over the neck and shoulders, with an optional throat panel.
* **Hair pieces** (optional): the hair puff, cut as one piece or in gores when it is stuffed high,
  with its nap and pile, and the hair line to sew it along marked on the head fur pieces under it.
  Hair built from locks is cut lock by lock, by its build: a *flat* lock is one piece of long fur
  whose backing is shorter than the lock by about 0.8 x the pile (the fur hanging past its end),
  at least 15 mm; a *two-sided* lock is a mirror pair sewn fur-in round its sides and turned, the
  root left open; a *stuffed spike* is a mirror pair of halves (each as wide as half the spike's
  round) and a teardrop base, cut at the length it is drawn, with an optional stiffener template
  (thin foam or plastic) in the templates group. Sizes are rounded to 5 mm and the locks of one
  size share a lettered piece with the number to cut (*Hair lock A*, *Hair lock B · half*,
  *Hair lock B · base*), each lock numbered in sewing order (A1, A2, ...). Every lock piece is cut
  flat at the size printed on it (soft fur takes its drape and curl on the head), so it needs no
  stretch. Each piece has its nap arrow from root to tip (a spike's base points to its tip), and its
  root edge says where it goes ("Sew to the head fur · marks B1-B4"). Its notes say how it is made:
  a flat lock's to shave the seam allowance at the root and trim the tip after sewing, a two-sided
  lock's to sew the pair fur-in round its edge, turn it and trim the tip, a spike's to sew the
  halves along both long edges, turn, stuff and close the root with the base. Each
  lock's root is marked on the head fur pieces under it as a short labelled line with a notch at its
  middle; a head piece cut as a mirror pair carries the right side's marks too, labelled
  "(right)". The base patch under the roots, when on, is cut as a puff is (*Hair base*), sewn on
  first along the base line marked on the head fur pieces, and carries the root marks too.
* **Cheek fluff pieces** (optional): a mirror pair of long-fur patches, one per cheek, with the
  cheek fluff line marked on the head fur pieces under them.
* **Ear pieces**: per ear an **Ear back**, an **Ear front** cut from the back fur with the **inner ear
  line** drawn on it, and the smaller **Inner ear**, cut on that line (no seam allowance) and glued or
  zigzagged inside it. An ear tip marking splits the back, the front (and with *Inner too* the inner
  ear) at the marking's start. With the ear fluff on, an **Ear fluff** piece is sewn on along the ear
  fluff line drawn on the inner ear. Matching ears are cut as mirror pairs, different ears as left
  and right pieces. With no wrap (designs saved before it existed) the front is one Inner ear
  piece, as it always was.
* A **tiled PDF** for home printers (Letter, Legal, Tabloid, A4, A3) or a single A0/plotter sheet.
  It has a cover page with a 2" test square, a ruler, the cut list, a seam key and a page map, and
  alignment diamonds on every page. Blank pages are skipped.
* A **1:1 SVG** for plotters, projectors and cutting machines, plus the raw pieces as JSON.
* An **assembly guide**, a separate PDF so the pattern can be reprinted without it. It has a
  cover picture of the finished head, what to buy (fur by colour with rough yardage, foam sheet,
  eye sheet and template materials) and the tools, a cutting checklist with a thumbnail of every
  piece, and the build step by step. The base comes first: the foam panels glued up from one piece
  outward (always joining the piece that shares the most seam with what is already built), or the
  printed parts joined. Then the eyes go in. Next the fur is sewn into one coat starting at the
  muzzle, and extras like the hair and cheek fluff go on the coat (hair built from locks: the hair
  base if there is one, *Make the hair locks* by build, pictured as the locks alone, off the head, then one *Sew layer N* step per
  layer in sewing order naming its locks and where their tips point and listing only the pieces that layer sews (Hair lock A
  ×1 when it sews one of three), then *Style the hair*). The coat is glued onto the base like a mask, and
  the ears, neck, mouth and nose follow. Each step names its pieces and the seam letters printed on
  the pattern, and lists its pieces beside its picture (in smaller rows when there are many, ending
  "and N more" when they do not all fit). Each picture is drawn from the pattern's own 3D pieces, building-block style: the
  parts already in place in their colours and the step's new parts outlined in orange, with the
  camera turned toward them. The guide prints on A4 when the pattern uses ISO paper and on US
  Letter otherwise.

## Finding your way around the design page

The left edge has a rail with one tab per part of the head, and each tab has a few short sub-tabs.
Settings that are rarely needed fold away under **More…**.

| Tab | Sub-tabs |
| --- | --- |
| **Start** | *Presets* (base style, species presets, randomise the shape) · *Saved* designs |
| **Head** | *Shape* · *Cheeks* · *Base* (foam or 3D printed, foam thickness) |
| **Muzzle** | *Muzzle* · *Nose* · *Mouth* (moving jaw, teeth, tongue; their sliders show once they are on) |
| **Eyes** | *Shape* (shape editor, size, spacing) · *Look* (eye style, colours, follow-me) · *Vision* |
| **Ears** | *Shape* (styles and shape editor) · *Placement* · *Colour & fur* |
| **Hair** | *Hair* (built from locks or as a puff) |
| **Neck** | *Fur neck* |
| **Colour & fur** | *Base fur* (colour, pile, trim) · *Markings* · *Pieces* (pieces with their own colour or pile) · *All colours* |
| **Seams** | *Fur seams* (the fur pattern: seams and colours) · *Foam seams* (the foam base: seams and darts) · *Check* (stretch check of the fur or the foam pieces) |
| **Fit** | *Wearer* · *Scale to fit* · *Fit check* |

The tools on the left of the 3D view work from any tab:

* **Orbit** (the default): drag to turn the head. Click a part to set its colour and pile (see
  below); clicking an ear, eye, the nose, the hair, the cheek fluff or the fur neck also opens that part's tab.
* **Paint**: a bar opens above the head with a colour (and the colours already on the head as
  swatches), the pile (*Keep* the piece's own, or *Set* one), *Both sides* or *One side*, and
  *Clear*. Click fur pieces or an ear to fill them. This is the quickest way to colour pieces one
  after another.
* **Draw seam** and **Move seam**: change the fur seams (see *Fur seams* below), or the foam base's in Seams ›
  Foam seams, where **Add dart** joins them (see *Foam seams* below).

The paint and seam tools show the head in flat fur colours with its seams. Above the head, the view
menu picks how the head is drawn (*Fur colours*, *Fluffy fur*, *Realistic fur*, the foam or
printed base, or *Foam base under the fur colours*: the base's pieces (a foam base's cut along its own foam
seams and darts) with its seams in brown and the fur colours where they fall, a quick preview without fur, with a one-line key on the view), **Show** turns on the seams, the wearer and the wireframe,
and the camera buttons turn to a fixed view. Problems show as chips along the bottom of the 3D view
(the fit, the wearer's view out of the eyes, fur over the eyes, and fur pieces that won't lie flat
once the seam check has run); click one to open the tab that fixes it. The design's size sits next
to them. Import, Export and *Save as new* are in the **File** menu at the top.

Every preset comes in two **base styles**, picked at the top of Start › Presets:

* **Toony** (the default): a cartoon furry base. Rounder, fuller cranium, a shorter snout with a
  rounded tip, bigger eyes and nose, and defined cheek pads under the eyes. Below the cheeks the
  head tucks in toward the neck, and the underside rises to the chin for a clean jaw line.
* **Realistic**: the species proportions: longer snouts, smaller eyes and soft cheeks.

Both are made from the same preset. The toony version is derived from the realistic one, and a
preset can adjust either style where the general rule doesn't suit it (the dragon keeps small
cheeks so its tufts don't turn into jowls). The style only sets the starting sliders. Everything
can still be changed afterwards. **Lower taper** (Head) and **Definition** (Cheeks) are the two
sliders that make the most difference between them.

The 3D view renders the head with fur: **Fluffy fur** (the default view) is a quick preview
that follows every slider; **Realistic fur** draws individual hair strands and refines the picture over
a few passes while the view is still. Moving the camera or editing the design shows a lighter
preview, and refining starts again once you stop. Pick Draft (75,000 strands), Standard (150,000)
or High (300,000) in the panel that appears, and **Save image** to download a PNG. It is meant to
give an idea of the finished head, not a photo: on a typical graphics card a Standard render takes
a few seconds to settle, longer on integrated graphics. The page stays responsive while it
refines. The
pile length is saved with the design: set the base pile in Colour & fur › Base fur. Each marking can have its own pile (**Own pile length**),
e.g. a long cheek ruff on a short-pile head; ear tips use their marking's pile. With **Trim muzzle &
eyes** on, the muzzle, eye rims and lip edges are drawn shorter, the way heads are groomed after
sewing; the nose is always bare. The fur is combed the way the pattern's nap arrows point: each sewn
piece has one nap direction, so you can see where the nap changes at the seams. Pick *Fur colours*
in the view menu to see the flat colours and seam lines.

**Click to set colour and pile.** With the Orbit tool in a fur view, click any part of the head to set its colour
and pile right there: a fur piece, the nose, an ear (back, the border of back fur on its front, inner ear, tip or ear fluff), the hair (a hair lock's
card also sets its length and build), the cheek fluff or the neck. Clicking an eye outlines it and sets the colour of the part you clicked (white, iris or pupil,
and the socket wall of follow-me eyes; switch parts in the card). Turn on *Different colour per
eye* right there to give the clicked eye its own iris colour. A card opens with a colour picker, the colours already on the head as swatches, and a pile
slider; the piece is outlined on the head. For a fur piece choose what the change applies to:
**This piece** (on both sides unless *Both sides* is off), the **whole marking** it belongs to, or
**all base fur** (the head's base colour and pile). Ears change on both ears. Pieces given their
own colour or pile are listed in Colour & fur › Pieces, where a click on a name selects the piece again;
**Reset piece** (or ✕ in the list) puts it back to its base or marking colour and pile. Drag to
orbit as usual; <kbd>Esc</kbd> or a click off the head closes the card, and Undo works as usual.

**Foam base** (or **Printed base**) in the view menu shows the base without fur; a foam base is cut along its
own seams and darts (Seams › Foam seams). **Foam base in
colour** paints it in the design's colours, with the eyes, nose and ears: a quick look at the finished colours on
the base's own panels and seams, with nothing slow to draw.

Fit › Fit check also gives the finished size with the fur on (assuming combed fur stands at about 60% of
its pile length) and the fur length at the edge of the eye openings, with a warning above 8 mm,
where it starts to hang into the wearer's view. Fur does not change the inside fit.

**Wearer and Scale to fit (Fit › Wearer, Fit › Scale to fit).** Enter your head circumference (measured around the forehead)
and the fit check measures the room between the inside of the foam and a mannequin of that size.
Turn on **Wearer** under Show above the 3D view to see the mannequin (head, neck and shoulders) inside the
see-through shell; its head turns amber where the foam is closer than 8 mm and red where the foam
would press in. The wearer rests 14 mm under the inside of the foam above and behind the head (the
height and front/back offsets move it from there). The fit check only measures; it does not change
the head. **Scale to fit** does: pick the room to leave (4-14 mm) and press **Enlarge to fit** or
**Shrink to fit** to scale every size of the head evenly (eyes, muzzle and ears included; the fit
settings and follow-me depth stay as they are) to the smallest size that leaves that much room. It
tells you if a size hit its slider limit. Undo puts the old size back.

**Eyes & vision (Eyes › Vision).** Most heads let the wearer look out through the character's eyes, so
the eye openings have to sit in front of the wearer's eyes. The check follows sight lines from the
mannequin's eyes through the foam and says whether each eye sees straight ahead through an
opening, how far the openings are above or below the wearer's eyes, and how wide and tall the
clear view is. A map of the wearer's field of view shows where they see out with both eyes or
one, where their own head (the muzzle or cheeks) is in the way further out, and where the foam
blocks the view. **Line up the eyes** fixes it, in one of four ways:

* **Head room** (the default): the head grows taller above the face, so the wearer, who sits under
  the top, rises until their eyes meet the openings. The face keeps its shape and proportions; the
  head gets a taller crown (on the presets, 12 to 46 mm). It only ever adds room, so it can't help
  when the openings are below the wearer's eyes. Of the ways that see straight ahead with nearly
  the widest view, it keeps the one that changes the eye spacing least.
* **Face**: the eyes, muzzle and cheeks together. Most heads have their openings well above the
  wearer's eyes, so this pulls the face down toward the chin, and the eyes closer together: the
  face can look squashed.
* **Eyes only**: just the eye openings.
* **Wearer**: the wearer up or down inside the head instead. Lower needs padding on top to hold
  them there; higher needs room above their head (the fit check will say).

Head room, Face and Eyes only also bring the eyes closer together when the openings' inner edges are outside
the wearer's eyes, and pick the change that gives the widest clear view straight ahead. They never
pull an opening onto the muzzle or into the other eye (a bridge of at least 20 mm is kept between
them): when moving the whole face would do that to large eyes, as on the toony ferret and otter,
only the eyes move, and if nothing works the head is left as it is and the message says why. A
centre stripe (blaze) follows the eyes: when they move closer together it narrows (further apart,
it widens), so seen from the front at the inner corners of the eyes it keeps its share of the
space between them. It never changes by more than the eye spacing does, since a stripe has one
width from nose to crown: eyes lowered beside a narrow muzzle would otherwise widen it over the
forehead. The new width shows on the blaze's Width slider, and Undo puts it back with the eyes. With
**Wearer** on, the straight-ahead sight lines are drawn in green (out through an opening) or red
(stopped by the foam). The **Eyes** camera looks out of the head from between the wearer's eyes,
with the eyes drawn as faint mesh; drag to look around. The check only looks through the eye
openings: realistic heads sometimes hide the vision elsewhere, such as in the mouth.

Features (in the tabs of the part they belong to):

* **Base construction** (Head › Base). A sewn and glued *foam* base, or a *3D printed* shell. For a printed base
  the 3D print page builds the shell with the chosen wall thickness and splits it into parts that
  fit your printer. It also makes solid ears and eye lenses, and for follow-me eyes a socket and a
  flat eye plate per eye (sockets can be printed for a foam base too). *Smoothing* (next to
  *Detail*: Off, Smooth (the default) or Extra smooth) remeshes the head and jaw shells into small,
  even triangles (about 3 mm, about 2.5 mm for Extra smooth; a little larger at Draft and smaller at
  Fine detail) and rounds off facets and the model's sharp creases before the wall is added, so
  printed heads come out smooth instead of faceted or bumpy. The outlines of the openings (as seen
  from outside), the flat eye beds and the centre line stay as they are and the wall is nowhere
  thinner, so lenses, sockets, ears and hinge parts fit as before (the inner edge of an opening can
  sit deeper: on the presets up to about 0.4 mm at Normal detail with the default 2.4 mm wall, up to
  about 0.2 mm at Fine detail and up to about 1.1 mm at Draft detail or with a thick wall; on a jaw
  with the lip sliders at their maximum, up to about 1.8 mm); Off gives the shell exactly as meshed
  at the chosen detail. Where smoothing would make the head or jaw worse (on extreme shapes at any
  detail, such as cheeks or lips at the maximum, on about one head or jaw in six at Draft detail, on
  a few at Fine detail with an inset and on a few with a thick wall and an inset), that part is
  printed without smoothing and a warning says so (so does the README in the ZIP). Smoothed parts
  have about ten times as many triangles (a ZIP about 10-15 times larger, about 5-15 seconds to build
  at Normal detail, up to about half a minute on extreme shapes; at Fine detail with a 5 mm wall an
  extreme shape took up to about 100 seconds and was then printed without smoothing; times measured
  on a busy 4-core machine); the ears are meshed three times finer, their base still fitted to the
  head. Everything downloads as binary STL files in a compressed ZIP.
  The sewing pattern then leaves out the foam pieces.
* **Mouth shape** (Muzzle › Mouth). The mouth is its own line, not part of the nose: below the
  nose a short *Philtrum* runs straight down, then the upper lip splits into two curves (the
  ω, or :3) that dip by *Lip curve* and sweep back to the mouth corners. *Lip width* sets how far
  the curves reach out next to the nose, and *Lip puff* how much the two upper lip pads bulge
  over the lower lip, with a soft crease along the line. The snout keeps room for this below
  the nose and a small chin under it, on every base; the dragon presets use a flatter lip.
* **Moving jaw.** The lower jaw becomes its own region below the lip line, hinged behind the mouth
  corners. The viewport has a jaw slider to preview it open. The pattern leaves the lip line open
  and adds the mouth lining and tongue. On a printed base the jaw prints with a hinge: an arm on
  each side, joined to the jaw's wall and reaching back inside the cheek to an eye on the hinge
  axis, and a boss with a matching hole inside each cheek. The 3D print page offers two ways to
  pin it, through the same holes: **M5 bolts** (button head, washers and a nyloc nut each side;
  the parts list gives the bolt length) for a head you will wear, or **printed pins** with
  press-on caps, no hardware, for test fits.
* **Teeth** (none, fangs or a full set) and a **tongue**, sized by sliders.
* **Eyes**: flat (the default), domed or *follow-me*. Flat eyes are what most makers build: the
  eye is printed on rigid sheet that doesn't bend, so the head is shaped flat around each opening
  to suit it. The app fits a plane to the head across the opening and flattens the head onto it
  there, blending back into the head's own curve over 16 to 45 mm (wider where the head falls
  away faster, and never across the bridge of the nose). The 3D view, fur, pattern pieces and
  printed shell all follow the flattened shape; the eye template is the true flat outline, and a
  printed flat lens sits flat against the inside of the shell. Domed eyes follow the head's
  curve instead. Follow-me eyes are built the usual way: a 3D printed
  socket (a short tube) sits in the eye opening and a flat eye is glued to its back, set back by
  the *Follow-me depth* (10 mm by default; deeper gives a stronger effect). As you move, the rim
  hides more or less of the eye, so the pupil seems to follow you; the 3D view shows the real
  recess, so you can judge the effect before building. The pattern's *Follow-me eye* template is
  the eye artwork at true size (print or paint it, glue it to 1 mm plastic sheet), with guides for
  the part that shows through the socket, the iris and the pupil. The socket wall colour is a
  design colour. Optional heterochromia (a different iris colour per eye).
* **Asymmetry.** Each marking can sit on both sides, only the left or only the right. Mirror-image
  pieces are still cut as pairs; anything else is cut once with a (left)/(right) label.
* **Eye shapes.** Eyes › Shape opens with an eye shape editor: a
  gallery of shapes to start from (*Round*, *Almond*, *Toony*, *Angry*, *Sad*, *Sleepy*, *Cat*,
  *Anime* and *Teardrop*) and the pair of eyes as seen from the front, with handles to drag. Each
  eye is an upper and a lower lid meeting at an inner and an outer corner: drag a corner up or
  down, or a lid up or down for its height and sideways for where it peaks (*Exact values* has
  the same as sliders). *Corners* goes from rounded-square through oval to a pointed almond, and
  *Teardrop* points one corner and rounds the other. Size, height/width and tilt still scale and
  turn the whole shape (corners, lids, socket depth and the brow are under *More*). The openings are always convex, so the eye, the follow-me socket, the
  print parts and the pattern's eye pieces follow any shape. Designs from before keep their eyes.
* **Ear styles.** Ears › Shape opens with a gallery of ear styles to start
  from, smallest to largest: *Nubs*, *Round*, *Soft point*, *Feline*, *Canine*, *Tall & sharp*,
  *Big & wide* and *Long*, then two fluffy ones, *Fluffy round* and *Big fluffy*, with long fur on
  the back and a long inner ear pile. A style sets the ears' height, width, pointiness and cup, and
  their fur; where the ears sit and how they tilt (Ears › Placement) stay as they are. The sliders
  below fine-tune it, and *Ear fur* and *Inner ear pile* (Ears › Colour & fur) set the ears' pile (reset either to use the head's pile). The
  ear pieces carry that pile on the pattern.
* **Ear shapes.** Below the styles, an ear shape editor shows both ears flat, as seen from the
  front, with handles to drag: the tip sideways to lean it toward the outer edge or the middle of
  the head (and up or down for the ear's height), each edge sideways to bow it out or curve it in
  and up or down for where it curves most, and a diamond to drag into either edge to cut a notch
  (*Exact values* has the same as sliders). The base never changes, so the ear still sits flush on
  the head. A style resets the lean and curves but keeps a notch.
  The editor and the style pictures draw each ear's front as the 3D view has it: the border of
  back fur, the inner ear inside it, a tip marking and the ear fluff.
* **Different ears.** Set *Ears* to *Different* to give the right ear its own shape and angles
  (a shorter ear, a drooping one, a notch on one side only). *Editing* picks the ear the styles and
  sliders change; in the editor each ear has its own handles. Spread and front/back stay shared.
  The 3D view, the printed ears and the pattern follow each ear: different ears are cut as
  separate left and right pieces (ear backs, ear fronts, inner ears, ear fluff and ear inserts; each
  ear's border and inner ear come from its own shape), and Scale to fit scales
  both. *Matching* goes back to mirrored ears, keeping the ear you were editing.
* **Back fur on the front and ear fluff.** Under *Back fur on the front* (Ears › Colour & fur),
  *Wrap at the base* and *Wrap near the tip* set how far the back fur wraps round the edge onto
  the front of the ears, in mm measured from the nearest point of the edge, so the border curls
  round a round ear's top as it does round the sides (10 and 20 mm on presets and new designs,
  except the raccoon, whose ear fronts stay light to the edge as on a real raccoon; designs saved
  before keep 0, so they look and cut as before). The front becomes a border of back
  fur (the back colour and pile, combed over the edge) round a smaller inner ear, which ends where
  the borders from the sides and over the top meet; an ear tip marking wraps onto the border too, and over the
  inner ear with *Inner too* (which splits the inner ear only when the inner ear reaches above the
  marking's start). On small ears both widths are narrowed so an inner ear is left (a
  note says so, and which ear when the ears differ), and Scale to fit scales them. *Ear fur* sets the pile of the backs and the border,
  *Inner ear pile* that of the inner ear. **Ear fluff** adds a tuft of long fur with its own colour
  (white when turned on; a note under the colour says when that is nearly the inner ear's, as on
  the fox's cream inner ear, where the tuft shows only as longer fur) and pile, growing from the lower inner ear and spilling forward over it and the border (white
  fluff on a pink inner ear, say); *Size* sets how far up the inner ear it reaches (a third of the
  way when turned on, so the upper inner ear stays clear, like real ear fluff). It is off on
  new designs and the presets except the cat (white over its pink inner ear), and picking an ear
  style leaves it as it is. Click the
  border for its card (*Ear front border*: the same fur as the ear backs) or the tuft for *Ear
  fluff*; Paint fills either. The assembly guide's ear step sews any tip pieces of the backs and
  fronts first, then: shave the fur inside the inner ear line on each Ear front, glue or zigzag the
  Inner ear inside the line (with *Inner too* its tip part as well, edges butted; these patches are
  cut on the line, so the Inner ear's base is glued down along the base seam line) and pull the
  front's fur over its edge, sew each Ear front to its Ear back, and add the ear
  fluff last. Its picture shows the ears from the front three-quarter, and its list of pieces starts
  with the Ear front, Inner ear and Ear fluff.
* **Fur neck.** Fur sewn to the head's neck opening that hides the wearer's neck and runs down
  onto the shoulders, chest and back. It is shaped to the wearer from Fit › Wearer: from the edge of
  the neck opening it runs taut, like cloth, around the mannequin plus the chosen *Ease* (room to
  move). So it goes straight out to the shoulders at the sides, the triangle shape seen from the
  front, and hangs down the chest and back. *Front*, *Back* and *Shoulder length* are measured
  along the fur from the neck opening and blend around the neck. The usual layout is an *upper
  neck* band sewn to the head (its depth is set by *Upper neck*) and a flared *lower neck* below
  it, both split at the centre front, the sides (a little behind the shoulders, so the front pieces
  are the wider ones) and the centre back. That makes four pieces, each cut twice, mirrored. *Front
  & back* cuts it in just two. A *throat & chest colour* adds a seam down each side of the throat
  and chest for a panel in its own colour (it starts as the muzzle marking's colour). The rest takes
  the head's base colour or its own, and the base pile; the nap points down. The pieces are lettered
  and notched like the head's. The top edge is marked "Sew to the head" (and the head's neck edge
  "sew fur neck here") and the bottom edge "Hem".
* **Hair.** The **Hair** tab builds the hair from **Locks** or as a **Puff** (*Hair built as*).
  Locks are separate locks of long fur, each sewn on by its root, so the hair reads as a made
  feature rather than one patch of fur. Pick a *Style*: *Messy* (a shaggy mop: about two dozen
  long narrow locks in overlapping rows, each row lying over the roots of the row behind it: three
  back rows of broader locks falling down the back of the head, all combed a little the same way,
  those beside the ears turning under and those just behind the ears shorter, falling straight back; one or two crown
  locks lying back between the ears where they leave room; a top row combed forward over the fringe's roots; a fringe
  of two-sided locks of two lengths over the brow; and one or two short locks at the
  hairline that lie back over the top to the line of the ears), *Spiky* (stuffed spikes standing out from the crown), *Bangs* (two-sided locks
  falling over the forehead, flat locks behind), *Mohawk* (a ridge of stuffed spikes down the
  middle), *Swept* (layered flat locks swept to one side, the hairline row of two widths with
  pointed ends) or *Tuft* (a small tuft of locks on top).
  A style lays its locks out in layers from the back of the head to the front, with a few lock
  sizes (at most four) so the cut list stays short and no lock narrower than 15 mm at its root. On a head with
  close-set ears (a rabbit's) a row that would hold a single lock squeezed between the ears starts
  in front of or behind them instead, and the front row always has room for a fringe of about three
  clumps (*Messy*'s fringe takes five where the forehead has room: its two ends short, falling straight forward
  and turned in a little). Where the ears leave too little room between them for a spike (a rabbit's), *Spiky* and
  *Mohawk* use a slimmer spike there or leave it out. *Messy*'s fringe ends in split or pointed tips that turn under a little toward the brow. *Messiness* sets
  how far each lock strays from its direction, length, lift and curl, a little at first and more
  towards the top, so 0.2 is neat and 0.8 clearly messy. Locks that fall forward over the brow (a fringe) stray
  most, as the front view shows them: uneven lengths, tips that cross, part or flick, though never round toward an
  ear, nor further out to the side than set (they turn in, across their neighbours, and never stand out past the
  side of the forehead). A lock of loose fur leaves its root in its set direction, beside its row's neighbours, and bends
  its own way along its middle, so the rows still cover each other's roots and only the outer halves cross. About a third
  of the locks of loose fur stand right up off the head, further the messier the hair, and arc over, their tips
  curling back down; another third lift a little, their tips flicking up; the rest lie flat (locks falling down the back lift half as much; the row just behind the fringe and the locks beside the ears a little; the
  locks lying back over the crown barely lift, turn, curl or twist and are never trimmed, so the crown stays covered and
  nothing stands out by the ears; a fringe lock that stands up falls on over the brow). It only ever shortens a lock (at
  most one step, and never more than half its length), by whole
  10 mm steps you trim off its tip after sewing, so a loose lock's pieces keep their sizes (a stuffed spike
  holds its shape: it curls and shortens half as much, and is cut at the length drawn); **Shuffle** messes the locks
  up another way with the same settings (*Mess no.* counts the ways: type a number in to get that
  mess back), and a lock you change leaves the others where they were. Double-click the value of
  *Messiness* or *Pile* to go back to the style's own. *All locks* scales their *Length*, raises or lowers their *Lift* and sets their *Pile*;
  the hair takes the head's colour or its own. The head fur shows between the locks unless the
  *Base patch* is on: a flat patch of short hair fur sewn under the roots, close round them. A lock is built one of three
  ways: *Flat* (one layer of long fur sewn by its root), *Two-sided* (a mirrored pair sewn fur-in
  and turned, so it looks right from below, as for bangs) or a *Stuffed spike*. In the 3D view a
  flat or two-sided lock is a soft clump as thick as its long fur lofts (about half to two-thirds as
  thick as it is wide near the root, thinning to the tip; a two-sided lock is a little thicker in its
  middle but thin at its sewn root, where it bends over the hairline, and at its end), rounded on top
  and flatter underneath; a stuffed spike is a round spike. Each is covered in short combed fur and
  follows its direction, lift, curl and twist. A lock that is not lifted lies on the head: it rests
  on the head fur under its root (a marking's own pile there) with its underside pressed a little
  into it, follows the head down the back and sides with gravity, and hangs close beside the head
  where the head turns away under it; an outward curl flicks its tip up. Lifted locks and spikes
  stand out and sag under their own weight. A lock's edges, not only its middle, stay out of the
  head and, roughly, out of the ears: a lock beside an ear is pushed aside and squeezed (at extreme
  settings it can still touch an ear). A stuffed spike is not squeezed or bent round an ear: it
  moves aside a little, or is drawn shorter so it ends before the ear (down to about half its
  length); only a spike rooted against an ear is still squeezed. A stuffed spike stands up and back from the head
  rather than out along its side, and messiness never turns one further out to the side than it is set, so no spike
  sticks out past an ear base like a horn. Each lock darkens from the middle of its top to a soft rim at
  its edges, like a rounded clump, and lower layers and the undersides of locks are a little darker,
  so locks in the head's own colour still stand apart. In the Realistic view the locks get strands of their own: each lock is
  filled from its root with strands that follow it, gather into a few clumps toward the tip and meet in a pointed tip,
  stay side by side in a blunt one or part into a fork's prongs. A dark lock shows its strands as dark fur does (each strand catches a little grey light of its own, most at the tips, and a fine glint along it), and every lock is lit as a loose volume of fur rather than as a sculpted shape. Lower rows and the edges of locks are darker, and the
  head's fur lies down under each lock (as sewn locks press it) instead of standing up through it, so the locks read
  as separate locks even in the head's own colour. A hair edit only moves the hair's strands: the head's strands are
  never grown again for it. Click a lock for its card, titled with the lock's pattern label (*Hair lock B3*): its colour, pile, length (and the length it is drawn at after
  *All locks* and the messiness) and build, with a button to the Hair tab. The pattern cuts each lock by its build (see the hair pieces
  at the top) and the assembly guide makes the locks and sews them on layer by layer.
  A **Puff** is a patch of long fur sewn on top of the head fur. Pick a style: a *Tuft* standing up at the front of the head, a *Fringe* of bangs combed forward over
  the forehead, a *Mohawk* crest to the back of the head, a swept-back *Pompadour*, or a *Swept*
  fringe that falls to the left or right. A style sets its outline, which way the fur is combed and
  how much it stands up, and its pile, puff and lift; *Size*, *Width* and *Forward / back* move
  and scale the patch, *Pile* can go well past the head fur's (up to 150 mm), *Puff* stuffs it into
  a dome that rises off the head, and *Stand up* sets how upright the fur is (in the Realistic view
  the strands rise off the base; brush it up when sewn). It takes the head's colour or its own. The
  pattern cuts it from the dome, so a puffy patch comes out bigger than the area it covers and is
  stuffed with fiberfill before the last of the edge is closed. A dome too round to lie flat is cut
  in gores like a hat crown: left and right halves (a mirror pair when the style is symmetric),
  then front and back. The pieces carry the hair's pile and nap arrow, their free edge is marked
  "Sew to the head fur · hair line", and that hair line is drawn on the head fur pieces under it.
  The head fur under the hair is hidden in the 3D view so it does not poke through.
* **Cheek fluff.** Long fur on both cheeks (Head › Cheeks, under *Cheek fluff*). Pick a style: a
  *Soft* round tuft, fur *Swept back* to two points toward the ears, *Spiky* tufts with three
  points, or a big *Ruff* that frames the lower face. Like the hair, a style sets the outline, the
  comb (back and a little outward) and the pile, puff and stand-out; *Size*, *Length*, *Up / down*
  and *Forward / back* move and scale it, and *Puff* stuffs it into a dome. Both cheeks always
  match: the right patch is the left one mirrored. It takes the head's colour or its own (white by
  default when you turn the colour off). The pattern cuts one piece per cheek as a mirror pair; a
  patch too curved to lie flat is cut into upper and lower halves. The free edge is marked "Sew to
  the head fur · fluff line" and the cheek fluff line is drawn on the head fur pieces. The assembly
  guide adds a step for it after the hair, and the head fur under it is hidden in the 3D view.
* **Automatic splitting.** A piece that would need more than the chosen stretch (default 12 %) is
  cut in two where the stretch is worst, as long as that clearly helps. The new seam is lettered
  like any other.

Fur seams (Seams › Fur seams, and the seam and paint tools on the 3D view from any other tab):

The fur has its own seams, separate from the foam or printed base. They start out matching the
foam base's seams; *Fur seams* and the seam tools show them on the head (with flat colours) and let you
change them. The Seams tab has three sub-tabs: **Fur seams**, **Foam seams** and **Check**.

*Fur seams* shows the fur pattern and nothing else (the view is labelled *Fur pattern: seams and
colours*, and the view menu stays on the fur colours there): each outlined area is one piece of fur
in one colour, and every line is a seam where two pieces are sewn together. A key on the 3D view
says what the lines are:

* **Blue lines** are the fur seams you move and delete (below); seams you draw are **orange**, and
  the lip line is **grey** (fixed).
* **Dark lines with a light edge** are *colour edges*: the edges of markings, the ear zones and so
  on. The pattern cuts the fur there and they are sewn like any seam. Click one to see what it is; a
  marking's edge has a button that opens the marking's settings, which is where it is shaped (colour
  edges cannot be dragged). Where the left and right pieces meet on the centre line (under the chin,
  at the back of the neck) the line is grey. The edge of the fur round the nose is drawn the same
  way: the fur is cut there and glued to the nose (its card opens the nose settings).
* **Dashed lines** show where the pattern splits a piece by itself because it is too curved to lie
  flat (with automatic splitting on, once the seam check has run). They come a moment after the
  stretch tint: the check measures every piece first, then looks for these cuts piece by piece.
  Click one for its card: **Keep as a seam** turns it into a seam you drew along the cut (its ends on
  the seams or the head's edge it meets; a cut that crosses an eye or neck opening goes on through it to
  the seam inside), in one undo step, so you can move it like any other; or draw a seam to choose where.
  If an end of the cut meets nothing a seam could start from, nothing is added and a note says so.
* A **thin pale dashed** line is a hidden seam: it is not sewn and divides nothing until you turn
  *Seam in use* back on. A **red** seam has a loose end that meets no other seam, so it divides
  nothing there yet. The key lists only the kinds of line that are on the head.

The ears (back, front, inner ear, the band of back fur round the front edge, the tip marking and the
ear fluff tuft, each outlined), the fur neck with its seams, and the hair puff or hair locks and the cheek
fluff (half see-through, with the lines they are sewn on along: for locks, each lock's root) are drawn there
too, and Paint colours them. Click one with Move seam (or Orbit) and its card shows its colour and pile (the
see-through hair and cheek fluff mix in the head's colour on the 3D view; the card shows their own), says
which pattern pieces it becomes (for example Ear back, Inner ear, Upper neck front, Cheek fluff; a hair lock
names its pieces with how many are cut, "Hair lock B · half ×4", and which lock it is, "B3 (its mirror image B4)")
and has a button to its settings.
Move seam and Draw seam act on the head under the hair, the cheek fluff and the fur neck. The stretch tint is off in
*Fur seams* until you turn on **Show stretch**, and always on in *Check*; it does not change with
the tool, and whenever it shows the key lists what each tint means. The foam base has seams of
its own, edited in *Foam seams* (below); a printed base has none. On a foam base **Show foam seams faintly**
draws the foam's seams (and darts) thin and pale under the fur seams, to line the two up or keep them apart;
they cannot be selected or moved there, and the key adds a row for them. It is off at first and stays as you
left it while the page is open (it is not saved with the design).

* **Move**: click a seam, then drag its handles. Handles in the middle bend the seam; white end
  handles slide along the seam they meet, and seams that end on a moved seam follow it. Moved
  built-in seams are stored as offsets from where the head shape puts them, so they keep following
  the head when you reshape it later. **Delete** removes a seam (the pieces on both sides become
  one), or toggle *Seam in use* back on. Each seam and the whole layout can be reset.
* **Draw seam**: click points on the head. Start on a seam and finish on a seam (the point snaps
  when it is close) to split a piece in two, or click the first point again to close a loop into a
  patch, which becomes its own piece. Seams are mirrored onto the other side unless *Both sides* is
  off. Double-click a drawn seam to add a point, or a point to remove it.
* **Paint**: click pieces (markings included) to paint them one colour after another, on one side
  or both, optionally setting their pile too. Together with drawn seams this is how to add colours
  that the marking shapes do not cover. With the Orbit tool, clicking a piece opens its colour and
  pile card instead.

Foam seams (Seams › Foam seams, foam base only):

The foam base has a seam layout of its own: changing the fur seams never moves a foam seam, and changing the
foam seams never changes a fur piece. *Foam seams* shows the foam base and nothing else: each foam piece in a
foam shade (pieces that meet in different shades) and the foam seams in **brown** (seams you draw in a lighter
brown), with the eye and neck openings cut out; the ears are ghosted and the fur neck, the hair and the cheek
fluff are hidden. The key on the 3D view reads *Foam base: seams and darts*, the hint under the view names the foam
(*Foam seams:* with a seam tool, *Foam base:* with Orbit) on a brown band (blue for the fur), and the view menu
shows *Foam base*. The list in the panel is headed *Foam seams* (*Fur seams* on the fur). With a moving jaw the
whole jaw cut (the lip line and the jaw back, where it hinges) is a fixed foam seam that cannot be moved or
removed, so the jaw is always cut free; every foam piece on the jaw, even one a foam seam divides, is built as
the moving jaw.

* **Move seam** and **Draw seam** work as for the fur (above), on the foam, and **Delete** removes a foam seam.
  **Paint** is off: foam has no colour.
* **Copy fur seams to foam** gives the foam the fur's seams, moved and removed built-in seams included (not its
  colours or marking edges), in one undo step; it is off when the foam already has them. **Reset foam seams**
  goes back to the built-in foam seams.
* **Add dart** (on the tool bar and in the panel, foam only): a dart is a narrow V cut into a foam piece from
  its edge and glued closed, so the flat foam can curve two ways at once, as makers do over a dome. Click a foam
  seam or the edge of an eye or neck opening where the dart starts (it snaps when close; a line that runs
  through a piece, such as the centre line across the Head top strip, is not an edge), then inside the piece
  where its tip goes; *New darts on both sides* adds the matching dart on the other side. <kbd>Esc</kbd> cancels.
  Each dart is drawn as a brown V from its edge to its tip and listed under **Darts** below the foam seams.
  Select one (on the head or in the list) to drag its handles: the start slides only along an edge (white
  when it sits on a seam), the tip goes anywhere in the piece. **Delete** (or ✕ in the list) removes it, and
  Undo works as usual. Its card says which piece it is cut from and how long it is, or why it is not cut (it
  does not start on an edge, it runs into an opening rather than a piece, it is shorter than 6 mm, or it would
  split the piece); such a dart is dashed red. Each side of a mirrored dart is judged on its own piece, so one
  side can be cut while the other is not (the card says so). The two sides of a mirrored dart in a piece that
  spans the middle of the head (the head top strip, the muzzle top) are labelled *Dart 1 (left)* and
  *Dart 1 (right)* on the pattern and in the guide.
* Darts and seams: removing or hiding the seam a dart starts on lets go of the dart, which keeps its place
  (if that place is no longer on the edge of a piece, the dart is not cut until you drag its start onto an
  edge); so does turning off *Both sides (mirrored)* on a drawn seam for a dart that starts on its mirrored
  copy. **Copy fur seams to foam** keeps the darts, letting go of those whose seam it removes or hides (with a
  moving jaw the foam's jaw cut stays, and so do the darts on it).
  **Reset foam seams** removes the darts too: it goes back to the built-in foam.
* The foam pieces on the Pattern page, their bevels and letters, and the guide's glue-up steps follow the foam
  seams: draw a seam to split a foam piece that has to curve too much, or add a dart. A dart is cut out open in
  its flattened piece, as wide as the curve needs; both of its edges are labelled "Dart 1: glue closed" (just
  "Dart 1" on a short dart) with matching marks, and they get no letter or bevel. The guide glues every dart
  closed in a step of its own, *Close the darts*, before any foam pieces are joined, and the cutting checklist
  lists each piece's darts. A design whose foam seams were never changed (every saved design and preset) cuts
  exactly as before.
* **Show fur seams faintly** draws the fur's seams thin and pale under the foam seams (not editable there), as
  *Show foam seams faintly* does on *Fur seams*.

With a printed base *Foam seams* shows a note instead: the shell has no seams, and it is split into parts that
fit your printer on the 3D print page. The 3D view there shows the bare printed shell and only Orbit works: the
seam tools and Paint are off, so nothing on that sub-tab changes the design (the fur seams are in *Fur seams*).

Seams › Check grades every fur piece as you edit: how far it has to stretch to lie on the
head once flattened, and how narrow it is. Faux fur only gives a little, so a piece over 15 % is
shown red as *Too curved* (with a red dot where it is worst: put a seam through it), 8–15 % is
yellow (*Snug*: it fits if the fur's stretch runs the right way) and pieces narrower than 14 mm
are flagged as hard to sew. A seam with an end that meets nothing is shown red and listed, because
it does not divide the fur there. With a moving jaw the lip line is a fixed seam, since the jaw
opens there. Piece names come from the panels they cover ("Cheek · front", "Cheek + Brow",
"Back of head · patch"). The key on the 3D view lists the tints (*Snug*, *Too curved*, *Too
narrow*, with the limits of the layer shown), and dashed lines mark the cuts the pattern will make by itself
(click one: **Keep as a seam** turns it into a seam you drew, in one undo step). Click a red dot to select it:
its card says how curved the piece is and offers **Draw a seam** there.

On a foam base *Check* has a **Fur pieces** / **Foam pieces** switch and shows the layer you last looked at (the
status chips under the 3D view always read the fur: on a foam base the chip says *fur pieces* and opens *Check* on
the fur pieces). *Foam pieces* measures each foam piece where the pattern
flattens it, half the foam's thickness inside the head, with the foam's own limits. Foam bends one way easily
but does not stretch, and it is glued edge to edge with no seam allowance to ease in fullness, so it ripples
sooner than fur puckers: a foam piece over 12 % is *Too curved* (red; at the pattern's default split limit it is
a piece the pattern cuts by itself, and the dashed line shows where), 6–12 % is *Snug* (yellow), and a piece
narrower than 20 mm is hard to cut and glue along both edges. A red dot marks the worst spot: add a dart or a
seam there; its card's **Add a dart here** adds a dart from the nearest edge of the piece (never another dart's slit) to
that spot. A foam
seam that needs a bevel of 40° or more on each edge is listed as a *very steep bevel* (it leaves a thin lip of
foam that is hard to cut evenly): split the corner between two seams. The dashed foam cuts and *Keep as a seam*
work as on the fur, and the foam's darts can be selected and changed on *Check* too. A piece over the limit never
reads as the limit itself (12.3 % shows as 13 %). The untouched foam uses the built-in foam panels; once the foam
seams are edited the pieces are traced from them, so a piece you did not touch can read a point or so differently
(the *Check* panel says so).

This version covers the head and face only.

## Running it

The app is a static website: everything (the head model, flattening, page layout, PDF and SVG
output, 3D-print files) runs in the browser, and there is no server. Saved designs are kept in the
browser's local storage. Use **File › Export** / **File › Import** to back a design up or move it to another
browser or computer.

Requirements: Node 20+.

```bash
cd client
npm install
npm run dev          # http://localhost:5173 with hot reload
```

Build the static site with the build script. It installs the packages, lints, runs the tests and
builds into `client/dist`. Add `--skip-tests` (`-SkipTests` on Windows) to only install and build,
and `--serve` (`-Serve`) to then serve the built site at http://localhost:4173 and open it:

```bash
./build.sh                       # macOS, Linux, Git Bash
./build.sh --serve
.\build.ps1                      # Windows PowerShell
.\build.ps1 -Serve
```

The built site has to be opened through a web server (`--serve`, `cd client && npm run preview`,
or a static host). Opening `client/dist/index.html` straight from disk shows a blank page, because
browsers block the app's scripts on `file://` pages.

If Windows refuses to run the script ("running scripts is disabled on this system"), run it as
`powershell -ExecutionPolicy Bypass -File .\build.ps1`.

`client/dist` can be served from any static host and from any folder, since asset paths are
relative. In Visual Studio or VS Code, open the `client` folder and run the `dev` script.

**GitHub Pages:** `.github/workflows/pages.yml` runs `build.sh` and deploys the site on every push
to `main`. Turn it on once in the repository's **Settings > Pages > Build and deployment >
Source: GitHub Actions**. The site is then at `https://<owner>.github.io/<repository>/`.

Tests:

```bash
cd client && npm test   # head model, regions, flattening, every preset end to end,
                        # page layout, PDF/SVG output, presets and saved designs
```

## How it works

```
client/ (React 19 + three.js / react-three-fiber, Vite)
  model/      parametric head surface, ears, seam layout, markings, fit check, wearer vision
  pattern/    meshing (Delaunator + Constrainautor), LSCM + ARAP flattening, seam matching,
              piece annotation, auto-splitting, mouth/teeth pieces
  print/      printable shell: thicken, plane split + capping, bed fitting, STL and ZIP writers
  render/     head/eye/ear/mouth meshes, split head for the jaw, painted textures
  guide/      assembly guide: build order from the pattern's seams, step pictures (offscreen
              three.js, JPEG) and the guide PDF
  printout/   seam allowance (Clipper2), skyline packing, page tiling, a small dependency-free
              PDF 1.4 writer, and the tiled PDF and 1:1 SVG renderers
  presets/    species presets (JSON), bundled into the app
  state/      editor state (zustand) and saved designs (browser local storage)
  workers/    head, strand, pattern, printout, print and fit jobs run in Web Workers
```

1. **Head model.** The head is sculpted as one smooth volume (a signed distance field). The
   cranium is an ellipsoid that can be pushed toward a rounded box; the muzzle is a tapered section
   with a rounded front, flared where it meets the face; cheeks, cheek tufts and the nose are
   ellipsoids. They are joined with a smooth union whose blend radius is largest at the stop, so the
   muzzle grows out of the face instead of being stuck on. The volume is sampled into a table of
   rays (angle around, position front to back) and read back with bicubic interpolation, so the
   surface is smooth everywhere. Ray-marching that table is most of the work, so in the editor a
   web worker does it (only the newest slider value counts) and the page rebuilds the model from
   the finished table. Brow, forehead dome, eye sockets and whisker pads are smooth bumps
   along the surface normal on top of that. The lip line is traced on the surface (philtrum,
   then the two lip curves found from the front, then back along the side to the mouth corner);
   the upper lip pads are a displacement that rises above that line and fades out toward the
   cheeks, with a soft crease on the line itself. All slider values are in millimetres of the finished
   head. Defaults follow modern toony heads: big, wide-set eyes (each about a third of the head's
   width), a rounded cranium and ears high on the top corners of the head.
   Ears are shells (a cupped inner surface and a rounded back) placed by spread, position and tilt.
   Their base is then fitted to the head: each point along the bottom of the ear moves along the
   ear's own axis until it lands on the head's surface, and the change fades out over the lower 45%
   of the ear. So the ear meets the head along its whole base, with no gap and no part sinking in,
   whatever the angles. The 3D view buries the base 1.5 mm further so no seam shows; the pattern
   and the printed ears use the fitted base as is (the printed ear's base is curved to seat on the
   head).
2. **Panels, seams and markings.** Every point on the surface has a 2D parameter (angle around,
   arc length front to back). Seams, markings and openings are polygons and polylines in that
   space. Boolean operations (polygon-clipping) cut the structural panels by the eye and neck
   openings to make the foam pieces. The fur seams (built-in plus the user's edits) are cut where
   they cross each other and the faces of that planar graph are traced to give the fur pieces;
   loose seam ends are pruned and reported, slivers under 150 mm² join a neighbour, and the faces
   are named after the panels they mostly cover. Those pieces are then cut by the eye, nose and
   neck openings, split by marking colour and recoloured by fills. If the seams ever fail to
   resolve into pieces that cover the head, the built-in panels are used instead.
3. **Flattening.** Each piece is triangulated on the 3D surface. It is flattened with Least Squares
   Conformal Maps, then As-Rigid-As-Possible iterations that preserve edge lengths. Matching seam
   lengths matter more than angles in a sewing pattern. Pieces that need more than 15 % stretch
   are flagged.
4. **Annotation.** Matching seams are found by 3D proximity and get a letter and notches. The nap
   arrow follows the fur flow (front to back and down, toward the tip on ears). Pieces are rotated
   so the nap points down the page. Only the left side is flattened; right-side pieces are cut as
   mirrored pairs.
5. **Printing.** A web worker adds the seam allowance, packs the pieces, chooses the page grid
   with the fewest printed pages and renders the PDF or SVG.
6. **Fur preview (Fluffy).** Shell texturing: each furred mesh is drawn about 10-32 times as an instanced
   mesh. Each instance is pushed further out along the normal, bent along the fur flow and by
   gravity. A fragment shader keeps only the pixels inside strands; strands come from 3D cell noise
   on the surface, so there are no texture seams or pinching at the poles. A painted pile mask (same
   layout as the colour texture) holds the pile length of each marking and the trimmed areas.
   The comb direction comes from the pattern: for every triangle of every head fur piece, the
   piece's nap arrow is mapped back onto the 3D surface through that triangle's flattening
   (t = E F⁻¹ d, with E the 3D edges, F the flat edges and d the arrow), mirrored for mirror
   pairs. A web worker does this and rasterises it into a grid over the head; the preview samples
   that grid per vertex. Until the result arrives, a general back-and-down flow is used.
7. **Realistic fur.** Strand roots are scattered at random over the head and ears in proportion to
   area (any prefix of the list is an even subset, which the moving-camera preview uses). Each strand
   takes its pile from the painted pile mask, its colour from the colour texture (holes and bare
   skin get none), and its comb direction from the pattern's nap, turned a little at random. About
   one strand in 14 is a clump guide; the others lean their tips toward the nearest guide, more so
   for long pile. This runs in a web worker. On the GPU every strand is one instanced ribbon of 10
   segments, bent in the vertex shader: it leaves the skin steeply and lies down along the comb
   (longer pile lies flatter and sags under gravity), with a gentle wave, never dipping into the
   skin, tapering to a fine tip and always facing the camera. Shading is Kajiya-Kay style hair
   lighting with a white primary and a tinted secondary highlight, darkening toward the roots
   (light reaches less deep into the coat), soft shading from the head on the side away from each
   light, a shadow map of the head and ears from the key light, and some light through the tips
   when back-lit. Strands are thinner than a pixel, so the picture is the average of a few
   multisampled passes (4, or 8 on High), each with the camera nudged by a fraction of a pixel
   (Halton sequence), accumulated in a half-float buffer: that gives smooth coverage instead of
   aliased lines. The first pass does most of the work. The strands are split
   into chunks of 10,000, and each frame draws only as many chunks as fit in about 30 ms (adjusted
   to the frame rate), so on a slow GPU a pass may take several frames and the page keeps
   responding, while a fast GPU does up to 8 passes in one frame. The view
   is only redrawn when something changes (camera, design, refining), not every frame. Refining
   starts once the camera stops; the last, invisible fraction of a pixel of the orbit's damped
   glide counts as stopped, so it does not hold refining off.
   While the design is being edited, and until the new strands arrive, the first 40,000 strands
   are drawn straight to the screen and refining waits.

   Hair locks have strands of their own (about 6k / 12k / 24k for a typical head of hair at Draft /
   Standard / High; each lock gets a share by its own set size and at least 120, so the hair's Length,
   Lift and Messiness and a lock's drag never place them again). Each strand is placed once
   in its lock (across the root, through the thickness, how far toward the tip it runs, by the tip
   shape); its path is read in the vertex shader from the lock's solved spine and frames, kept in a
   small float texture, so moving a lock only re-sends that texture. The head's strands read a small
   map of where the locks lie (seen from a point inside the scalp, with each lock's distance so the
   fur of an ear standing over a lock is left alone) and are shortened under them; without locks the
   map is off and the head's strands are drawn exactly as before.
8. **Printable base.** The head surface minus the eye, neck and jaw openings is meshed and welded.
   It is offset inward along smoothed normals by the wall thickness, and the two surfaces are joined
   around every opening. Each part is cut by planes with flat caps until it fits the build volume
   (in any axis-aligned orientation). Every part is checked to be watertight.
   With **Smoothing** on, the head and jaw surfaces are remeshed for print before the offset: the
   left half's triangles are flipped to the 3D Delaunay condition (this removes the fan of long
   slivers at the snout's front pole, where the whole bottom edge of the parameter domain meets in
   one point), edges longer than 3 mm (2.5 mm for Extra smooth; x1.25 at Draft, x0.8 at Fine
   detail) are split with the new points on the model's surface, the model's sharp creases are
   rounded over about 4 mm (new points on a Gaussian-blurred copy of the surface), and a
   non-shrinking Taubin filter (lambda 0.5, mu -0.53, uniform weights; 20 or 30 rounds) evens out
   the rest. Opening outlines and flat eye beds are locked and the smoothing fades in over 4 mm from
   them; centre-line vertices stay on x = 0 and the right half is an exact mirror of the left (with an
   inset or a thick wall, the relaxing and deepening steps below can leave the layers a few hundredths
   of a millimetre off that mirror; both halves come from one shell, so the split faces still match). The
   wall is offset by the same thickness and along the same directions as without smoothing (the
   unsmoothed mesh's averaged normals, carried to the new points), so the outer outlines of the
   openings stay where they were, also with an inset; where that offset would fold a layer over
   itself (where the fine mesh follows a tight spot more closely), the layer is relaxed sideways
   until its triangles face the same way as the surface's. Where the finer outer surface then comes
   nearer the inside than the unsmoothed wall at the same spot (between the unsmoothed mesh's points,
   at grooves and mouth corners), those inner points are pushed deeper along the same directions, so
   the wall is nowhere thinner than without smoothing, at every Detail and wall thickness (where the
   pushes cannot reach that, on some heads and jaws at Draft detail and on extreme shapes at any detail,
   the safety net below prints the part without smoothing), and the
   inner points beside them follow them down gently, so that a push does not stand out as a step (the
   rim faces of the openings can get deeper there, so their inner edge moves along the wall while the
   outline seen from outside stays: as measured on the presets, up to about 0.4 mm at Normal detail
   with the default 2.4 mm wall (all 24, insets 0, 3 and 6), up to about 0.2 mm at Fine detail (0.13 mm
   on the 12 toony ones, 0.16 mm on the realistic dragon's head, 0.18 mm on a few with a 5 mm wall)
   and up to about 1.1 mm at Draft detail or with a thick wall; with the lip sliders at their
   maximum, up to 1.7 mm on the realistic dragon's jaw at Normal detail with the 2.4 mm wall and 1.8 mm
   with a 5 mm wall; this adds about half a second to the build). Zero-area triangles
   the cuts leave in a smoothed part are flipped away where a flip makes none. The ears are meshed on
   a grid three times finer, with the base fitted to the head at every base vertex. As a safety net the shell is also built
   without smoothing, and used instead (with a warning) if the smoothed shell does not close, has
   a wall more than 0.05 mm thinner than the plain one's anywhere, has more inner triangles turned
   inside out (beside the openings or away from them) or more flattened triangles than the plain one
   (beyond two mirrored pairs), crosses itself in more places than the plain one (beyond a few), or
   leaves a cut part open where the plain one does not. At Normal detail with the 2.4 mm wall this never
   happens on the presets, with or without an inset; at Draft detail about one head or jaw in six falls
   back (with the 2.4 mm wall mostly because the wall could not be kept as thick, with a 5 mm wall
   mostly with an inset), and at Normal detail with a 5 mm wall a few do with a 6 mm inset. At Fine
   detail with the 2.4 mm wall, of the 12 toony presets and the realistic cat and dragon measured,
   only the two dragons' jaws (their shells do not close without smoothing either) and, with a 6 mm
   inset, the realistic dragon's head fall back. With sliders at their extremes it happens at
   every detail, more often with an inset or a thick wall: with the lip sliders at their maximum, on 28
   of 192 heads and jaws at Normal detail with the 2.4 mm wall (the 24 presets, insets 0 and 3, both
   levels; mostly heads whose wall could not be kept as thick). At Extra
   smooth without an inset a few heads keep one or two tiny pleats in the outer surface 1-2 mm from
   an opening, within that margin.
   For follow-me eyes it also builds an **eye socket** and a flat **eye plate** per eye. The flat
   eye lies in the eye's own plane, *Follow-me depth* below the shallowest point of the socket's
   rim (on a curved face the rim is 4-15 mm higher at the inner corner than at the outer corner,
   so most of the eye sits deeper than that). The socket is swept around the eye outline: a tube
   through the eye opening, its front edge flush with the outside of the base, an end wall with a
   hole for the visible part of the eye, and a flange glued to the inside of the head. The flange
   follows the inside of the shell (a printed shell, or the foam for a foam base) as far as it can
   while staying in front of the end wall, so it narrows where the face falls away, usually at the
   outer corner, and is left off when the wall is thicker than the eye is deep. Heights on the
   head are found by casting rays along the eye's axis from inside the head, so a brow that
   overhangs the eye is handled. Sockets print standing on their flat back end; the 3D view, the
   print and the pattern share the same socket dimensions.

## Design notes and assumptions

* Units are millimetres internally. Labels can be shown in inches or millimetres.
* The default seam allowance is 1/4" (6.35 mm), applied to fur only. Foam pieces are cut on the
  line and butt-glued.
* The designed head surface is the **outside of the foam** (the fur goes on top of it). Bent foam
  keeps its length along the middle of the wall while the outside stretches and the inside
  squashes, so foam pieces are flattened from a surface half the foam thickness inside the head.
  Cut to the outside size instead, ½" foam would come out about 6 mm bigger all round and the fur
  would be tight. Foam pieces and the PDF name the thickness they were made for.
* **Bevels.** Foam bends smoothly over long distances but not around a tight fillet or a crease, so
  there the seam has to make the corner. Across each foam seam the turn of the surface over the
  short span within 1.5× the foam thickness of the seam is compared with what the curvature just
  beside it would give; the excess is the corner, and each edge is cut at half of it, rounded to
  5°. Seams under 10° stay square. A plain bevel means an outside corner (tilt the blade so the
  inside face is smaller); "in" means an inside corner, such as the stop (the inside face is
  larger). A range or "up to" means the angle changes along the seam. Trace foam pieces on the
  outside face.
* The fit check compares the inside of the foam shell (shell minus foam thickness) with a
  mannequin head scaled from the wearer's head circumference (a smooth signed-distance model,
  meshed with surface nets for the Wearer view), and checks the neck opening. The muzzle in front
  of the wearer's face is not counted. Scale to fit searches the scale (0.7-1.5x) by bisection in
  a fit worker.
* Vision: the wearer's eyes are the mannequin's pupils (about 62 mm apart for an average head).
  Each sight line is sphere-traced through the head's volume to where it leaves the inside of the
  foam and then the outside; it is clear when both points lie in the same eye opening, tested in
  the eye's own tangent plane (the surface parameters fold over near the inner corner of the eye).
  A clear line that enters the head again further out is marked as the wearer's own head in view.
  The map samples ±80° by ±60° every 4°. Line up the eyes searches a few face heights and eye
  spacings around a first guess and keeps the one with the most clear lines in a small fan around
  straight ahead, the smallest change among equals (Head room: the smallest spacing change among
  those within 80% of the best). Head room grows *Height* by the shift and moves the eyes, muzzle
  and cheeks down by half of it, since the head grows evenly about its middle. A candidate is thrown out when an eye opening
  comes within 10 mm of the centre line or its outline on the head is over 10% longer than the eye
  shape's (the opening has folded over the surface).
* **Lower taper** narrows the head below the cheeks, most strongly just above the neck opening, so
  the base doesn't flare out at the bottom. Above about 0.5 it also lifts the underside of the head
  toward the chin. **Cheek definition** sharpens the blend between the cheek pads and the head;
  as it rises, the front of the pad is held back behind the face so it doesn't form a ledge along
  the snout (which would make the muzzle side piece stretch). Designs saved before these sliders
  existed load with both at 0 and keep their old shape.
* Pieces are drawn fur side up. "Cut 2 (mirror pair)" means one as drawn and one flipped.
* Ears are built separately (outer back, inner ear and an insert template). They are not part of
  the head shell pattern. Their base edge is shaped to the head's curve where they are sewn on.
* The mouth line starts at the bottom of the nose: the philtrum runs down the centre seam, and
  the seam then follows the two lip curves and runs back along the side to the mouth corner.
  The muzzle side piece ends on that line and the lower jaw piece starts on it, so the :3 is
  sewn into the fur. If the snout is too short for the philtrum and lip curve, both shrink to
  fit below the nose.
* The mouth ends about under the centre of the eye, seen from the front: the mouth corner is
  the first point along the mouth line, from where the muzzle meets the cheek, that is no further
  out than the eye's centre (on very wide muzzles it stops 45% of the muzzle length behind the
  nose). *Mouth corner* moves it from there. The seam behind the muzzle comes down to the mouth
  line further back, where the muzzle meets the cheek, and the cheek panel runs forward under the
  snout to the mouth corner.
* The moving jaw hinge sits *Hinge position* mm behind the mouth corners. The throat fur stretches
  when the jaw opens, so use a stretchy fur or add a gusset there.
* The printed hinge arms are 4 mm thick and 12 mm wide; the bosses stand 3 mm in from the shell
  and leave room for a washer. Each arm follows the cheek back to the hinge and keeps 2 mm clear of
  it as the jaw opens up to 32°, then is sunk into the jaw's wall over 10 to 20 mm. On a short
  muzzle the jaw is only a thin strip at the sides and that joint is short; the 3D print page warns
  about this, and the joints are worth bracing. Print the jaw and the head parts that carry the
  bosses with 4 or more perimeters and 30%+ infill: they take the load (PLA is fine).
* Printed parts are exported in their assembled position. Lay each one on a flat cut face in
  your slicer. The README in the ZIP lists the parts, their sizes, a rough PLA weight
  and the smoothing level they were built with, and says which of the head and jaw the safety net
  printed without smoothing, and why.
