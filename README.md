# Fursuit Designer

A web app for designing the pieces of a fursuit in 3D and printing their **sewing patterns at 1:1 scale**. The head
and the handpaws are ready now; feetpaws and a tail are on the way. (The paws are described in
[Handpaws](#handpaws); the rest of this page is mostly about the head.)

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
* **Detail templates** (when the design has details added on top of the base): one per add-on, with
  its height drawn as contour lines, and its outline drawn on the foam pieces it is glued to.
* **Mouth pieces** (moving jaw): palate, lower mouth lining, mouth back and tongue.
* **Fur neck pieces** (optional): the upper and lower neck (or a front and a back) that run from
  the neck opening over the neck and shoulders, with an optional throat panel.
* **Hair pieces** (optional): the hair puff, cut as one piece or in gores when it is stuffed high,
  with its nap and pile, and the hair line to sew it along marked on the head fur pieces under it.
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
  muzzle, and extras like the hair and cheek fluff go on the coat. The coat is glued onto the base like a mask, and
  the ears, neck, mouth and nose follow. Each step names its pieces and the seam letters printed on
  the pattern, and lists its pieces beside its picture (in smaller rows when there are many, ending
  "and N more" when they do not all fit). Each picture is drawn from the pattern's own 3D pieces, building-block style: the
  parts already in place in their colours and the step's new parts outlined in orange, with the
  camera turned toward them. The guide prints on A4 when the pattern uses ISO paper and on US
  Letter otherwise.

## Projects and the start page

Everything made for one character is a **project**: the head and the handpaws now, and the feetpaws and tail as they
arrive. A project saves and exports as **one file** (`Name.fursuit.json`), so the pieces always travel together.

The app opens on the start page:

1. **Open a project.** *Continue where you left off* reopens the project in progress (this browser keeps it between
   visits, saved or not, and says when it has unsaved changes). *Start a new project* asks for a name. *Import a project
   file* opens a `.fursuit.json`. Projects saved with **Save** are listed under *Saved in this browser*; ✕ deletes one.
   Replacing a project that has unsaved changes asks first, since the browser keeps only one project in progress.
2. **Your measurements** (straight after starting a project): head circumference and eye spacing for the head, hand
   length and width for the paws, each with an **i** that shows how to take it. They are the project's, not a piece's:
   every piece, every preset and every head shape is sized for them, so a base can be tried on before any designing.
   The presets are made for the default measurements (570 mm around, eyes 63 mm apart) and load scaled by your head
   round over 570 mm, every size evenly, so a big head is the same character grown rather than one with more forehead;
   the eye openings keep their place beside your eyes rather than spreading with the head.
   A new project starts with the measurements of the one before (usually the same wearer). They are saved in the project
   file; a file from before they were kept takes them from its head and paws.
3. **Choose the piece** to design. A piece already in the project says *Continue* and opens where it was left; pieces
   still to come say *Coming soon*. The measurements are shown above the pieces; click them to change them. The
   project's name can be changed here, and *Save project* / *Export* work on the whole project.

In the designer, the **◆ Head** (or **◆ Handpaws**) button at the top left goes back to the project's pieces (and from
there to the projects), and **File** has the same: *Projects and pieces*, *Import a project file*, *Export the project*
and *Save as a new project*. The name field at the top is the project's name, and the head takes it. Undo and redo work
on the piece that is open: each piece keeps its own history.

**About** (at the top right of the start page, and at the end of the **File** menu, or the **⋯** menu on a phone) shows
the version, the commit it was built from and the day, and the open-source packages the app is built with, each with
its version and licence; open one for its licence text and a link to it.

Files and saves from before projects still open: a head design file imports as a project with that head, a head saved
in this browser opens the same way, and a head left in progress becomes the project to continue.

## Finding your way around the design page

The left edge has a rail with one tab per part of the head, and each tab has a few short sub-tabs.
Settings that are rarely needed fold away under **More…**.

| Tab | Sub-tabs |
| --- | --- |
| **Start** | *Presets* (animal, base style, head shape for birds, species presets, fit the wearer, randomise the shape) |
| **Head** | *Shape* · *Cheeks* · *Base* (foam or 3D printed, foam thickness) |
| **Muzzle** | *Muzzle* · *Nose* · *Mouth* (moving jaw, teeth, tongue; their sliders show once they are on) |
| **Eyes** | *Shape* (shape editor, size, spacing) · *Look* (eye style, colours, follow-me) · *Vision* |
| **Ears** | *Shape* (styles and shape editor) · *Placement* · *Colour & fur* |
| **Hair & neck** | *Hair* · *Fur neck* |
| **Details** | *Shapes* (bumps, ridges, pads and hollows placed on the base) · *Sculpt* (brushes) |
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
seams and darts) with its seams in brown and the fur colours where they fall, a quick preview without fur, with a one-line key on the view), **Show** turns on the seams, the wearer, the wireframe and the **Ruler** (the width, height and depth of the head in mm
along three edges of the box around it, with a tick every centimetre and a longer one every 5 cm; the view stands back a
little to fit it in; the paws' 3D view has the same button, and it is one setting for both),
and the camera buttons turn to a fixed view. Problems show as chips along the bottom of the 3D view
(the fit, the wearer's view out of the eyes, fur over the eyes, and fur pieces that won't lie flat
once the seam check has run); click one to open the tab that fixes it. The design's size sits next
to them. The project page, Import, Export and *Save as new* are in the **File** menu at the top.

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

Every head is built on a **head base** (`client/src/model/bases.ts`). Mammals start on the **Toony**
base (below); the dragon and every Realistic preset are on the original *classic* base. A design
saved on a base remembers it, and designs saved without one stay classic.

**Kind of animal.** Start › Presets first picks the kind of animal, **Mammal**, **Bird** or
**Reptile**, then shows that kind's head shapes and only its presets. It starts on the kind of the
open design. Mammals have the Toony and Realistic base styles; reptiles
(the dragon) have both styles on the classic head; birds come in Toony only, on their own head
shapes.

**The Toony base** (`client/src/bases/toony`) is the head the mammals' Toony presets, the generic
head and every new head load on. It is made for toony characters rather than reshaped from a
realistic head, and for foam: broad, gently curved panels.

* Its shape is a smooth control cage (a coarse net of points around the head, smoothed into a round
  surface) that the sliders reshape, like the earlier *B · Cage* prototype, with a wider crown and
  wide, defined cheeks set high beside the muzzle, so the head reads wide rather than tall.
  **Crown width** (Head, under More) widens the skull above the eyes only.
* Its fur seams follow the earlier *C · Profiles* prototype: the mouth corners sit where C puts
  them, so the muzzle, lip and cheek panels are laid out the same way.
* Its defaults and its presets are made for the default wearer (570 mm around, eyes 63 mm apart):
  at that size every preset leaves 10 mm or more of room, the wearer sees straight ahead through
  both eye openings, and the openings' middles are within a few millimetres of the wearer's eyes.
  Sized for heads from 480 to 660 mm around they still are (the tests check every preset at 480,
  570, 607 and 660 mm).

**Mask or helmet (Start › Presets, *Head shape*).** Most bases sold today are masks: a slim shell
over the face that is open at the back, worn with a fabric hood, rather than a helmet that
surrounds the whole head. A new mammal head now starts as a mask, and the Toony base above stays as
the **Helmet** choice. Heads saved before keep the shape they were saved on. There are three takes
on the mask to compare (`client/src/bases/mask`), all on the Toony base's face, sliders and seams:

| Head shape | The shell covers | Made for |
| --- | --- | --- |
| **Mask A · Half head** (the default) | the face and the crown, to just behind the ears | ears that stand on the shell; the most helmet-like of the three |
| **Mask B · Face** | the face only, from the forehead to the chin | the slimmest head; the ears stand on the hood |
| **Mask C · Toony face** | the face, with full cheeks that wrap back under the ears | big toony cheeks and eyes on a slim head |

* **How a mask sits.** The wearer is placed by their face: eyes behind the eye openings, with
  **Face padding** (Fit › Wearer) between the face and the shell. Nothing has to go round the back
  of the skull, so the head can be much slimmer than a helmet: the Red fox preset measures
  354 × 311 × 363 mm (wide × tall × deep) on the helmet, and 268 × 277 × 306 mm on Mask A,
  247 × 251 × 304 mm on Mask B and 299 × 266 × 310 mm on Mask C.
* **The shell's edge.** Head › Shape has **Shell reach, top**, **sides** and **jaw**: how far back
  from the brow the shell goes over the head, at eye level and along the jaw. The 3D view shows
  the shell in the base's colour and the hood behind it dark on the Foam base and Printed base
  views.
* **The hood.** Behind the edge the head is the wearer's own head plus **Hood ease** (Fit ›
  Wearer), down to the base of the skull, so the fur pattern still covers the whole head: the fur
  pieces over the hood are sewn to the ones over the shell, and lie on a balaclava or a stitched
  hood instead of on foam.
* **What is made.** The foam pieces and the printed shell stop at the shell's edge (less foam, less
  print time), and the fit check counts the shell only. The guide adds a step for padding the mask
  and fitting the hood.
* **Scale to fit** works on masks as on helmets. A mask needs far less scaling, because only the
  face has to fit: the presets, made for a 570 mm head, grow by at most 2.5% for a 607 mm head and
  by at most 7% for a 640 mm one.

**Details (Details › Shapes, Details › Sculpt).** The sliders set the broad shape; the Details tab
is for what they cannot reach: brow ridges, cheekbones, a stop at the nose bridge, a dent under
the eye. A detail is a layer between the smooth base and the fur, and each one is built in one of
two ways:

* **In the base** (blue): the base itself is reshaped. This is for a 3D printed base, where the
  print simply comes out with the detail in it, and it can raise or carve (up to 45 mm out, 25 mm
  in). Foam pieces, the printed shell and the fit check all use the reshaped base.
* **Added on top** (pink): the base stays smooth and the detail is extra material glued onto it,
  as when a base is built from EVA or upholstery foam and the finer shapes are added afterwards in
  thin foam or clay. It can only raise. The foam pieces and the shell are those of the smooth
  base; the fur is cut for the surface with the add-ons on it.

The tab shows the bare base (Foam base or Printed base) with the details on it, added material
tinted pink. Details are mirrored: what is put on one side is on the other, and a shape on the
middle line is one piece across it.

* **Shapes** places ready-made forms: **Bump**, **Ridge**, **Pad** and **Hollow**. Each has a dot
  on the head to drag it by and an outline, and **Height**, **Length**, **Width**, **Turn** and
  **Edge** (soft to crisp) sliders, a name, and the *Build* choice. Click inside an outline to
  select a shape, Delete removes it. A new shape starts on a free place on the base (the brow
  first, then the cheek, the forehead and the jowl), clear of the eye openings, of the shapes
  already there and, on a mask, of the hood (`client/src/model/detailSpots.ts`); drag it from
  there. On a mask a detail belongs on the shell: one dragged onto the hood has no base under it.
* **Sculpt** has brushes that work straight on the head: **Raise**, **Carve**, **Smooth** and
  **Erase**, with a **Size** and a **Strength** (mm per pass), on either build. A ring shows the
  brush under the pointer; drag over the head to stroke. Each stroke is one undo step. **Clear
  sculpting** wipes one build's strokes.

What comes out for details added on top:

* **Placement lines.** Each add-on's outline is drawn, with its name, on the foam base pieces it
  lies on, so it is glued on in the right place.
* **Cutting templates.** Every add-on gets a template (a mirror pair is cut twice): its footprint
  flattened from the base, with its height as contour lines every 2 mm (5 or 10 mm on tall ones).
  The outermost line says its height and the piece's note says how far apart they are. Stack a
  layer of thin foam per line, or carve one thick piece down to them. They are with the other
  templates on the pattern.
* **Printable parts.** The 3D print page adds each add-on as a part of its own (left and right of
  a pair), with its underside curved to sit on the base, whether the base is printed or foam.
* The assembly guide gets a step for making and gluing them on.

An add-on that covers the tip of the nose, or that runs all the way round the head, gets a warning
instead of a template. Details are available on the Toony helmet, the masks and the bird heads.
The Realistic and classic heads (the dragon's among them) have no Details tab.

The earlier toony heads (*classic*, *B · Cage* and *C · Profiles*) are no longer offered, but
designs saved on them keep their base when you open them, with the status chip under the 3D view
saying which. Everything in the app works on the Toony base: sliders, the editors, seams, the
pattern, the guide and the 3D print with or without the moving jaw.

For comparing bases while they are being made, adding `?toonyBase=<id>` to the page address loads
the mammals' Toony presets on that base (`classic`, `protoA`, `protoB`, `protoC` and `stub` are
reachable this way).

**Bird heads (experimental).** Under Bird, the **Crow**, **Macaw** and **Toucan** presets load on
one of four bird head shapes, all prototypes to choose between (`client/src/bases/bird`):

* **A · Round**: a round head with the beak set on a small mount on the front of the face.
* **B · Sleek**: the head and the beak mount shrink-wrapped into one sleek, tapering shape.
* **C · Beak face**: a wide beak sitting right on the face, with full cheeks.
* **B+C**: Sleek's head and tapered face with Beak face's wide beak and cheeks.

A bird head has a beak in place of the snout and nose, and no ears. The **Beak** category takes
the place of Muzzle, with three tabs: **Shape** (length, depth, width, droop, hook and more: the
beak's height on the face, angle, fullness, tip, ridge, lower beak, squeeze and how far its mount
stands out), **Colour** (the upper and lower halves, and a tip band in its own colour, set as a
share of the beak's length: the toucan's black tip) and **Moving beak** (the lower half on a hinge,
with a preview opening that shows it open in the 3D view). Ears, nose, teeth, tongue and the
mammal moving jaw are not offered on a bird; Colour & fur › All colours lists the beak colours
instead of the ear and nose colours. The bird shape you pick is remembered apart from the mammal
one, and switching it while the open design is an unedited bird preset reloads it on the new
shape, as with the mammals.

The pattern, the assembly guide and the 3D print work on bird designs: they have no ear pieces
or printed ears, and the guide ends with a beak step in place of the nose. The beak itself is
not in the pattern or the print yet (no beak pattern pieces, printed beak or beak hinge): for now,
make it to the shape in the 3D view. Those come once a head shape is chosen, and the bird shapes
may still change, so a design saved on them may look different later. Bird eyes sit wide on
the sides of the head, so Eyes › Vision has to bring them much closer together to line them up
with the wearer's eyes (60–100 mm, against about 20 mm on a mammal), which changes the look a lot.

**Random variation.** **Randomise the shape** (Start › Presets) nudges every shape slider a little
around the current design (up to 17.5% of its range either way). It only keeps a head that can be
built: one whose surface does not fold through itself (a muzzle pushed back into the forehead, a jaw
up through the muzzle) and whose eye openings keep at least 20 mm of foam between them. When a
nudge fails, it tries again, nudging less and fewer sliders each time (up to 16 tries in about three
seconds); a head that already fails is nudged back toward the base's defaults. If nothing passes,
the design is left as it is. With **Keep fitting the wearer** on (it is off unless you turn it on, and
the choice is remembered in this browser), the new head must also leave room around the wearer and
let them see straight ahead through both eye openings. A design that does not fit yet is first made
to fit, once: grown evenly for room, then lined up as **Line up the eyes** does (so the first click
can take several seconds), and later clicks vary that design. The eye height, spacing and size move
less with it on, and an opening a little off the wearer's eye is moved back in one step. It runs in
the fit worker, and the button waits while it does.

The 3D view renders the head with fur: **Fluffy fur** (the default view) is a quick preview
that follows every slider; **Realistic fur** draws individual hair strands and refines the picture over
a few passes while the view is still. Moving the camera or editing the design shows a lighter
preview, and refining starts again once you stop. Pick Draft (75,000 strands), Standard (150,000)
or High (300,000) in the panel that appears (on a phone, under Realistic fur in **View**), and **Save image** to
download a PNG. It is meant to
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
and pile right there: a fur piece, the nose, an ear (back, the border of back fur on its front, inner ear, tip or ear fluff), the hair, the cheek
fluff or the neck. Clicking an eye outlines it and sets the colour of the part you clicked (white, iris or pupil,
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

**Fit the wearer (Start › Presets).** A new head starts on Start › Presets, and under the presets **Fit the wearer** shows
how the loaded preset (or the current head) fits: your measurements (with a link to change them), whether the foam
leaves room around your head, and whether you see straight ahead through the eye openings. **Enlarge to fit** (or
**Shrink to fit**) scales the whole head evenly to your size, as Fit › Scale to fit does, and **Line up the eyes**
moves the eye openings to your eyes in the chosen way, as Eyes › Vision does (the button for a problem is the
highlighted one). **Show the wearer and sight lines** stays on while you try presets. So a base can be fitted and seen on
the wearer before the rest of the design is built on it; loading another preset keeps your measurements.

**Wearer and Scale to fit (Fit › Wearer, Fit › Scale to fit).** Your measurements, as entered on the start page, are also
under *Your measurements* here (changing them in either place changes both): your
head circumference (around your head just above the eyebrows and the tops of the ears) and your eye spacing (between the
middles of your pupils, the PD on a glasses prescription). The **i** next to each opens a card with a small drawing, the
steps to take it and the usual range for adults; the handpaws' hand length and width have the same. The fit check
measures the room between the inside of the foam and a mannequin of your size, and the vision check looks out from its
eyes, set your eye spacing apart. *Where your head sits* has the height and front/back offsets, and *Foam* the foam
thickness and the neck opening's ease. Turn on **Wearer** under Show above the 3D view to see the mannequin (an egg
of a head with a soft nose and ears, on a neck and shoulders, with a :3 for a face: dot eyes where your eyes are and an
ω mouth) inside the see-through shell; its head
turns amber where the foam is closer than 8 mm and red where the foam would press in. The fur is hidden while the wearer shows: a note on the view says so, and **Show the fur**
on it turns the wearer off. Going to any tab other than Eyes › Vision and the Fit tabs turns it off too, and leaves
the **Eyes** camera, so the fur comes back by itself. The wearer rests 14 mm under the inside of the foam above and behind the head (the
height and front/back offsets move it from there). The fit check only measures; it does not change
the head. **Scale to fit** does: it grows or shrinks every size of the head evenly (eyes, muzzle and
ears included, so the head keeps its proportions; the fit settings and follow-me depth stay as they
are) until the middle of the eye openings is 4 mm above your eyes, where you look out through the
lower middle of each opening, and at least the room you pick (4-14 mm) is left inside. A head made
for a smaller wearer sits with its eye openings above your eyes, so the button says **Enlarge to
fit**; a head too big for you, **Shrink to fit**. A head whose openings are already within 8 mm of
there with enough room says **Fits** and is left as it is (every preset, sized for you as it loads,
does). The eye openings stay beside your eyes rather than spreading with the head. It tells you if a
size hit its slider limit and if the openings are still off your eyes (Line up the eyes then moves
them). Undo puts the old size back.

**Eyes & vision (Eyes › Vision).** Most heads let the wearer look out through the character's eyes, so
the eye openings have to sit in front of the wearer's eyes. The check follows sight lines from the
mannequin's eyes (your eye spacing apart, with a link to change it) through the foam and says whether each eye sees
straight ahead through an opening, how far the openings are above or below the wearer's eyes, and how wide and tall the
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
them), and never fold the head: on the toony cat, rabbit and otter, a taller head or a lower muzzle
creases the muzzle where it meets the forehead. When Head room or Face can't line the eyes up
(large eyes on a small face, as on the toony ferret and otter, a crease, or with Head room openings
below the wearer's eyes), only the eyes move, and the message says so. When no place works for them
either, the eyes are resized too: smaller when they would wrap round the face or run into each other,
larger when the openings are too small to see out of (up to three sizes, each with a short search:
85%, 72% and 60% of their width when they wrap, otherwise 120%, 140% and then 85%), and the message
says by how much. If nothing works,
the head is left as it is and the message says why. A
centre stripe (blaze) follows the eyes: when they move closer together it narrows (further apart,
it widens), so seen from the front at the inner corners of the eyes it keeps its share of the
space between them. It never changes by more than the eye spacing does, since a stripe has one
width from nose to crown: eyes lowered beside a narrow muzzle would otherwise widen it over the
forehead. The new width shows on the blaze's Width slider, and Undo puts it back with the eyes. With
**Wearer** on (or **Show the wearer and sight lines** in Eyes › Vision), the straight-ahead sight lines are drawn in green (out through an opening) or red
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
* **Hair.** A hair puff (Hair & neck › Hair): a patch of long fur sewn on top of the head fur. Pick
  a style: a *Tuft* standing up at the front of the head, a *Fringe* of bangs combed forward over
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
ear fluff tuft, each outlined), the fur neck with its seams, and the hair puff and cheek fluff (half
see-through, with the lines they are sewn on along) are drawn there too, and Paint colours them. Click one
with Move seam (or Orbit) and its card shows its colour and pile (the see-through hair and cheek fluff mix in
the head's colour on the 3D view; the card shows their own), says which pattern pieces it becomes (for example
Ear back, Inner ear, Upper neck front, Cheek fluff) and has a button to its settings.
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
* **Draw seam**: click points on the head. Start on a line and finish on a line (the point snaps
  when it is close, and the line it would snap to lights up in cyan) to split a piece in two, or click
  the first point again to close a loop into a patch, which becomes its own piece. A seam can start or end
  on a blue seam, on a colour edge (the black lines: a marking's edge, so a marking's colour can be split
  further) or on the centre line down the middle of the head, which is drawn dotted while you draw (and
  while a seam's handles show) since it is not a seam itself. An end on a marking's edge stays on it when
  the marking is resized; if the marking is turned off or deleted, the end comes loose. Seams are mirrored
  onto the other side unless *Both sides* is off. Double-click a drawn seam to add a point, or a point to
  remove it. A seam you drew has a **Name** box on its card (it is *Seam 1*, *Seam 2*… until you name it).
* **Pieces**: below the seam list, every fur piece is listed front to back with its colour and how it is
  cut (×2 for a mirrored pair, centre, left or right). Click the swatch to select the piece on the head
  (Move seam also selects a piece when you click inside it); type in its name box to name it, and that
  name is printed on the pattern, in the cut list and in the guide. Clearing the name goes back to the
  name the seams give it. A patch you have just closed is selected with its name box ready, so you can
  type its name straight away. Painting a named piece keeps its name; resetting its paint keeps it too.
* **Start from scratch** (under the reset buttons) removes every fur seam, paint fill and piece name, so
  the fur is one piece (with a moving jaw, the lip line stays) and Draw seam is picked, to lay out the
  seams your own way. It asks first, and Undo brings everything back. On *Foam seams* it does the same
  for the foam seams and darts.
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
* **Auto seams** lays out the foam seams for you and adds darts where they are needed, so the foam can be
  assembled from the same pieces with as little curve in each as it can manage:
  1. *Seams*: starting from the standard foam seams, it moves each seam's middle handles a step at a time,
     flattens the pieces each try changes the way the check does, and keeps a move when the most curved piece
     gets flatter, then the others; the steps get smaller as the moves stop helping. It keeps the same pieces
     (a move that adds or loses a piece, leaves a seam end loose or makes a piece narrower than 20 mm is never
     kept), it does not bend a seam into a wiggle for a little less curve, and the mouth line and a moving
     jaw's cut stay where they are.
  2. *Darts*: each piece still more curved than snug (6%) gets a dart from its edge towards the spot where it
     is most strained (the check's red dot). It tries a few starting points on different sides of that spot and
     two lengths, flattens each, and keeps the dart that leaves the piece flattest, if it takes a point or more
     off; a mirrored pair of pieces gets a mirrored dart. Up to three darts a piece, until every piece is snug or
     no dart helps. A dart only helps a piece that domes (curves the same way in both directions); a saddle-shaped
     piece, such as some muzzle sides, gets none and keeps what the seams gave it.

  **Add darts where needed** (on at first) turns step 2 off. With foam seams of your own, **Keep my seams, only
  move them** moves those instead of starting from the standard seams (and adds any darts to yours); otherwise
  Auto seams replaces your foam seams and darts, after asking. It runs in the background for up to a minute and
  a half (usually under one), with a bar and the most curved piece so far; **Stop and keep** applies the best
  layout found so far, **Cancel** leaves the seams as they were. When it finishes, the new layout is applied as
  one undo step, and a note gives the most curved piece before and after and how many darts there are to glue
  closed (on the default head: 13% before, about 5% after, with 4 darts; the dragon goes from 19% to 9%). If it
  finds nothing flatter than what you have, nothing changes and the note says so; if you change the design while
  it runs, nothing is applied. The darts it adds are ordinary darts: move or delete them like any other, and they
  are cut open on the pattern and glued in the guide's *Close the darts* step. When the foam check finds a snug or
  too-curved piece, *Check* (on the foam pieces) shows the same button.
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

## Handpaws

Toony four-toed handpaws, after the store-bought kind with plastic claws: a puffy paw over a stretchy glove, the
fingers inside the toes so they can still move. Two fingers share a toe and the thumb and little finger each have a low
toe of their own. The sides run straight up from the cuff to the side toes, which are as big as the middle ones, and
the toes are long ovals with oval beans. Choose **Handpaws** on the start page; in a project that already has a head the paws start in its
colours (the body fur, the ear backs' colour for the toes, the inner ears' for the pads) and its pile.

The paw's design page works like the head's, with four panels:

* **Size.** *Hand*: the length (wrist crease to the tip of the middle finger) and width (across the knuckles) of the
  hand that goes inside; the paw is sized around it. The **i** by each shows how to measure it. *Fit & cuff*: how plump the paw is, the cuff's length below the
  wrist, and a ribbed cuff band or a plain elastic hem. It warns when the cuff opening gets too tight to put a hand
  through. *Room for the fingers* (on the Hand tab, and short on the Toes tab): how much room each finger has inside
  the paw, the glove and batting included, with a warning naming a finger that has less than 3 mm (and the sliders that
  help: bigger or longer toes, a plumper paw). **Show the hand inside** draws the wearer's hand in a see-through paw,
  a tight finger in red, so you can see where each finger goes without finger escapes.
* **Toes & pads.** Which fingers share a toe (*Middle & ring*, the default, or *Index & middle*), drawn on a small map of
  the palm; toe size, *toe length* (longer toes for long fingers) and *side toes* (the size of the thumb's and little
  finger's low toes); plastic claws on or off. *Pads*: the palm pad's and the toe beans' size and how puffy they are.
  The palm pad is shaped like an upside-down Mickey Mouse head: a big round lobe toward the toes and two smaller ones
  below it, spread out to the sides toward the wrist.
  The pads always stay at least 7 mm apart: a bean shrinks where it would come closer to its neighbour or to the palm
  pad, and the palm pad never touches the toe beans.
* **Colour & fur.** The body fur, the toe fur (or one colour for the whole paw), pads, claws and cuff, with a button to
  match the head's colours again, and the pile length.
* **Grip.** *Style*: the *Full paw* (the mitten described here), or a paw worn on the back of the hand, which looks
  like a paw from the back while the palm and fingertips stay bare: *Loops* is held on by elastic loops round each
  finger's first and middle bones and the thumb, and straps across the palm and the wrist; *Half glove* is sewn onto a
  fingerless glove, with a cap over each fingertip that holds its toe on. The toes lie along the backs of the fingers
  and follow them as they bend. A back-of-hand paw has no pads, cuff band or finger escapes, so those settings are
  hidden; its lining is a darker
  shade of the body fur and the cuff colour is the elastic's or the glove's. Picking one turns the view to the side with
  the fingers bent into a relaxed grip; **Preview bend** in the Grip panel (and on a computer or tablet the **Bend** slider under the paw) bends them anywhere from straight to a fist, for the preview only.
  The full paw has finger escapes, so the wearer can pick things up without taking the paws off. *Buttonholes*: one buttonhole
  for each chosen finger (presets *Pinch*, thumb and index, and *All*), across the palm just below its toe's bean where
  the wearer's finger runs, a little longer than the fingertip is wide, for it to poke out through. Two fingers sharing a
  toe get two holes side by side, spread apart enough to leave fabric between them. A toe's holes slide sideways together
  if they would come too close to the palm pad or a neighbour, and with toe fur the toe colour grows round them so they
  are not cut through a colour seam. Designs saved with a buttonhole per toe open with one for each finger in it. **Show
  the hand inside** sits with the buttonholes too: with them open, each finger curls down and out through its hole. *Flip-top*: the palm opens across under the toes along one smooth curve, fitted to arch over the palm pad
  and run under the beans, so the fingers come out across the palm and the toes fold back over the back of the paw. The
  palm side of the toes is a faced flap and the palm's top edge is hemmed over elastic. With toe fur, the toe colour
  starts at the opening (no seam above it); **Keep toe border** keeps the toe fur's own border on the palm instead, a
  strip of body fur on the flap and one more seam. Every flip-top is held on by an elastic strap across the palm, a thumb
  loop, a fingerless glove tacked in along the opening, and magnets that hold the folded toes down on the back. Opening
  this panel shows the escapes open in the 3D view, and picking one turns the view to where it opens: the fingertips
  out through the buttonholes, or the flip-top's toes folded back with the lining showing inside and the fingers out.
  Shut, each buttonhole shows as a slit. The escapes shut again when you leave the panel; the open switch by **Pair**
  (in the corner of the view on a phone) opens them anywhere.

The 3D view shows the paw on its own or as a pair, from ¾, the back, the palm or the side, and **Ruler** measures it in mm. It reshapes quickly while you
drag a slider and refines a moment after you stop. **Fur** picks how the fur is drawn, as on the head: *Colours* (flat,
the fastest), *Fluffy* (a quick fur preview, the default) or *Realistic* (individual hair strands, refined while the
view is still, with the same quality setting, progress panel and **Save image** as the head's; on a phone the choice is
a dropdown and a thin line along the bottom shows the progress).

**2 · Pattern** lays the paw out flat: a back and a palm, each with its toe piece when the toes have their own colour,
the palm pad, a bean per toe, the cuff band and, for a flip-top, the flap facing (and the strip of body fur on the flap
when it keeps the toe border). Every fur piece is cut twice, once as drawn and once flipped, for the left and right paws.
The pieces have seam letters in sewing order (A the rim between the back and the palm, then the toe tips, the short rim
seams where a flip-top's flap meets the back, the toe lines and the cuff), notches between the toes, on each toe's centre
line and at the cuff, the claw positions, the pads' outlines on the palm, a box and slit for each buttonhole, and nap
arrows pointing toward the toes. A flip-top's palm also has the hemmed edge and its end notches, the strap notches, the
thumb loop and the magnet spots. Domed pads get darts. The printing settings are shared with the head's pattern. The
**tiled PDF** and **1:1 SVG** work as for the head (the PDF's cover gives the finished paw's size and the paw's sewing
order), and the **assembly guide** has what to buy (fur by colour with yardage, minky, ribbing, claws, stretchy gloves,
batting, elastic, stabilizer for buttonholes, magnets for a flip-top), a cutting checklist, and the build step by step:
dome the pads, join the toe pieces, sew the buttonholes, sew the pads on, place the claws, sew the back to the palm, the
cuff, then the glove and batting. A flip-top has its own steps for facing the flap, hemming the palm opening, the
magnets, and the hand strap and thumb loop, and the seam round the paw leaves the opening unsewn. Each step's picture
shows the paw with the step's parts in orange, with the escapes open where that helps, and a last picture shows how each
escape is used.

A back-of-hand paw's pattern is a back (with its toe piece when the toes have their own colour) and a lining in minky
or fleece, and for the half glove a half-moon cap per toe. Seam A joins the back to the lining round the sides and the
wrist, B the toe piece to the lining round the toe tips, and C the toe piece to the back. The lining is marked with a
short line for each finger loop and notches for the straps' ends (loops), or a curve for each cap (half glove); the toe
piece has the claw positions. Its guide buys the elastic by width with each loop's and strap's length worked out from
the hand, or the fingerless gloves, and builds it: join the toes, place the claws, sew the loops and straps (or the
caps) onto the lining, sew the back to the lining and turn it, a little batting, and for the half glove sew the lining
to the glove across the back of the hand. Its last pictures show the paw worn with the fingers bent.

## On a phone or tablet

The designer works in a phone's browser (iOS 15.4 or later, iOS 16 for the pull-to-refresh guard, or a current
Android browser). A desktop window wider than about 1024 px is unchanged; a narrow or short window gets the tablet or
phone layout, with a mouse too.

- **Where things are:** the top bar is one row with **◆** (back to the project's pieces), the three steps, Undo, Redo
  and a **⋯** menu (the project name, Save, the project page, import, export and About; an orange dot means unsaved changes). Held upright, the 3D view is at the top, the rail's
  tabs run across under it and the panel scrolls below; held sideways, the rail and panel are on the left and the view
  on the right. **Make pattern →** ends every panel. Tablets held sideways get the desktop layout.
- **3D view controls:** **Tool** picks Orbit, Paint, Draw seam, Move seam or Add dart; **View** holds the look, *Show*,
  the camera views and the jaw preview. One line under the view says what a finger does with the tool. **⤢** shows
  the view full screen and **⤡** brings the panel back. In the Seams tab the seam key is behind a **Key** button.
- **Gestures:** with Orbit, one finger turns the head, two fingers pinch to zoom and slide to pan, and a tap picks a
  part for its card. With any other tool one finger is the tool only and two fingers turn and zoom: turn the head so
  the part you want faces you, or use **⤢** for a bigger view. Draw seam places a point where the finger lifts;
  **Finish**, **Undo point** and **Cancel** under the view stand in for Enter, Backspace and Esc. Move seam: drag the
  handles; double-tap to add or remove a point.
- **Sliders:** slide sideways to change a value; a swipe up or down scrolls the panel. **↺** resets it and **ⓘ** says
  what it does. On a touch screen the help a mouse gets on hover is a line instead: under a choice for the option
  picked, and next to a control that is off, saying why.
- **Pattern and 3D print:** settings first, then the results. Tap a pattern sheet to see it full screen, where you
  pinch to zoom and drag to look around. After a download, a **Save the PDF** (or zip) link stays for a minute in case
  the phone did not save the file.
- **Realistic fur** starts at the *Draft* quality on a phone so it stays responsive. Its quality, progress and **Save
  image** are under Realistic fur in **View**, so nothing covers the head: a thin line along the bottom of the view shows
  while the strands grow and refine.

## Running it

The app is a static website: everything (the head model, flattening, page layout, PDF and SVG
output, 3D-print files) runs in the browser, and there is no server. Saved projects are kept in the
browser's local storage. Use **File › Export** / **File › Import** to back a project up or move it to another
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

**Version and open-source list:** the About box's version is the `version` in `client/package.json` (change it there for
a release), with the commit and day of the build added. The build also writes `licenses.json` next to `index.html`: every
open-source package whose code is in the built app, its workers included, with its licence text, read from the bundles
themselves so only what ships is listed (`client/build/openSource.ts`). The dev server serves a fuller list, everything
the app depends on, since it does not bundle.

**GitHub Pages:** `.github/workflows/pages.yml` runs `build.sh` and deploys the site on every push
to `main`. Turn it on once in the repository's **Settings > Pages > Build and deployment >
Source: GitHub Actions**. The site is then at `https://<owner>.github.io/<repository>/`.

**Bleeding edge on a k3s dev cluster:** on a k3s server set up with
[DevClusterBuilder](https://github.com/CoffeeRoll/DevClusterBuilder) (`devcluster.sh`), `deploy-cluster.sh` runs the
app as a container at `https://fursuit.<your devcluster domain>`, using the cluster's wildcard certificate and its
Meshnet-only access rule, and can keep it on the newest commit of `main` by itself. On the server, from a checkout of
this repository:

```bash
sudo ./deploy-cluster.sh                   # build this checkout and deploy it
sudo ./deploy-cluster.sh auto-update on    # from now on, deploy every new commit on main
```

Auto-update is a systemd timer that runs `deploy-cluster.sh update` every 10 minutes (`--every 5m`, `1h`, ...). Each
check fetches `main` and does nothing if that commit is already running. When there's a new one, it builds an image of
it from a clean copy (the checkout's own files are left alone) and rolls it out. The new version starts before the old one
stops. If it doesn't build, or doesn't become ready, the old one keeps running: the commit is tried 3 times, then
skipped until `main` moves on. The image is built on the server ([`Dockerfile`](Dockerfile): the app built with Node,
served by nginx as a non-root user) and loaded straight into k3s, so no registry is needed. The build uses Docker,
Podman or Buildah, whichever is installed; if none is, it installs Buildah. The About box shows the deployed commit.

- The repository is private, so the checkout has to fetch without anyone typing a password. Fetches run as the
  checkout's owner, with their git settings. A read-only deploy key is the simplest way. As that user:

  ```bash
  ssh-keygen -t ed25519 -N '' -f ~/.ssh/fursuit_deploy      # add the .pub in GitHub: Settings › Deploy keys
  git remote set-url origin git@github.com:CoffeeRoll/FursuitPatternGenerator.git
  git config core.sshCommand 'ssh -i ~/.ssh/fursuit_deploy -o IdentitiesOnly=yes'
  ```

  `auto-update on` checks that the fetch works before turning anything on.
- While auto-update is on, anything deployed by hand (uncommitted changes with `sudo ./deploy-cluster.sh`, another
  branch) is replaced at the next check. Turn it off (`auto-update off`) while trying something, or follow another
  branch with `--branch`.
- The image always comes from `main`, but `deploy-cluster.sh` and the Kubernetes manifests in
  [`deploy/k8s`](deploy/k8s) are the checkout's. `git pull` on the server after changing those; the timer's log says
  when it's needed.

Other commands are `update` (check now; `--force` rebuilds even if nothing changed), `auto-update status`, `status`
(the running commit, the timer and the app's health), `logs`, `manifests` (prints what would be applied) and
`uninstall`. Options such as `--host` and `--branch` are kept between runs. `./deploy-cluster.sh help` lists them all.

Tests:

```bash
cd client && npm test   # head model, regions, flattening, every preset end to end,
                        # page layout, PDF/SVG output, presets, projects and saved projects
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
  handpaws/   the paw: design data, shape (a signed distance field), mesh, flat pattern pieces,
              its 3D objects, its assembly guide and the wearer's hand inside it (finger room);
              the back-of-hand paw (backPaw.ts) with its own pattern and guide
  printout/   seam allowance (Clipper2), skyline packing, page tiling, a small dependency-free
              PDF 1.4 writer, and the tiled PDF and 1:1 SVG renderers
  presets/    species presets (JSON), bundled into the app
  state/      editor state (zustand), projects (one file for every piece) and saved projects
              (browser local storage)
  workers/    head, strand, pattern, printout, print and fit jobs run in Web Workers
  build/      (beside src) the build's list of open-source packages and their licences, for About
```

0. **Masks and details** sit on the head model below without changing how the rest works. A mask
   (`bases/mask/maskHead.ts`) is the cage head in front of the shell's edge and the wearer's head
   plus ease behind it, blended over a band, as one closed surface; `regions.hood` marks what is
   behind the edge, and the foam, print and fit leave it out. A detail (`model/details.ts`) is a
   height along the surface normal: placed shapes are evaluated by walking the surface from the
   shape's middle, brush strokes are kept as a 128 × 96 grid of heights (`model/sculpt.ts`). The
   head is built twice when there are add-ons: with the base's own details (foam, print, fit) and
   with everything (fur). In the app the details are applied on the main thread over the worker's
   tables, so a brush stroke redraws in a few tens of milliseconds. `model/addOns.ts` finds each
   patch of added material, its outline and its height contours, for the templates
   (`pattern/buildPattern.ts`) and the printable parts (`print/addOnParts.ts`).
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

9. **Handpaws.** The paw is a signed distance field in millimetres, drawn for a hand 190 mm long and 85 mm wide and
   scaled to the wearer's: a body that narrows to the wrist and the cuff, four toes fanned out from a point low in the
   palm, and pads raised off the palm, each pad and bean a 2D shape in the palm's plane. The 3D view meshes it with
   surface nets (a coarse pass to find the surface, a fine pass near it, then one step onto the surface) and colours the
   mesh by region. The pattern does not flatten a mesh: a paw is close to a flat pillow, so each side is cut from the
   paw's outline seen from the back, let out by how far the fabric wraps round the paw's thickness at each point
   ((π/2 − 1) × the half-thickness beyond the silhouette's edge). The body's outline runs straight up the cuff, eases
   out over 30 mm and then slants out in a straight line to its widest at the side toes, its top an ellipse; the toes
   are ellipsoids along their fan directions. (The ellipse's distance is the gradient-scaled estimate, not the radius
   ratio: that one understated the distance badly in a wide, low ellipse, so the let-out outline once ran off the
   pattern's grid and the pieces came out as slivers.) The toe line is a field of its own: circles around the toes
   blended together (stretched into ovals along long toes, so they cover the tip's side wall once it is let out),
   everything past the toe centres between neighbouring toes and a 10 mm band along the rim between them, and on the
   palm side a ring 10 mm round each bean that stays 11 mm clear of the palm pad, so the body fur comes up between the
   toes as on the reference, and turns into the back's line within 14 mm of the rim, so the back's and the palm's toe
   lines meet the rim at the same points. The rim band measures how deep a point is from the paw's field divided by the
   field's slope: in the valley between two toes the field is a blend that understates the depth several times over,
   and the band once came 35 mm down into the body there. The palm pad is three ellipses (a big one toward the toes, two
   smaller ones below it to the sides) joined with a smooth minimum, and its pattern piece has a dart into each lobe
   and one into the dip between the lower two. All the fields are sampled once on a 0.6 mm grid and traced with
   marching squares; each traced edge is sorted into rim, toe tips, toe line or cuff by whichever field it lies on, and
   its length is measured on both pieces it joins. The tests check that every seam's two sides agree (within 2 %, at
   least 2 mm, for where each piece's toe edge ends at a shallow corner) across the sliders' ranges, and that no two
   pads come closer than 6.5 mm.
   The wearer's hand (`handpaws/hand.ts`) is capsules in proportion to the hand's length and width: a palm from the
   wrist to the knuckles, three bones for the thumb from low on the palm's side, and each finger's length and knuckle
   from typical hand proportions (the middle finger the hand length less the palm, the little finger shortest and set
   lowest). Each finger aims at the middle of its toe (two fingers sharing a toe sit side by side in it), within how far
   it can spread from its resting angle. The room for a finger is the smallest distance, along its outer bone, from the
   finger's surface to the paw's, found by casting rays along the axes and diagonals (the paw's field alone understates
   it where the toes join the body). The tests check that every finger has more than 6 mm by default with either
   pairing, more than 3 mm for the hands at the ends of the size ranges, that a slim paw with small toes warns, and
   that the pattern carries the same warning.
   The paw's fur views keep the fluffy preview quick: the shells grow from the quick 2.6 mm surface rather than the
   fine 1.5 mm one (a third of the triangles; the fur hides the difference), use diffuse lighting only, and are drawn
   on a layer of their own that the contact shadow leaves out (it used to redraw every shell a second time each frame;
   the head's shells are kept out of it too). Together that is about 5× fewer triangles a frame. On a slow device
   (a few slow frames in a row while the view moves) half the shells are drawn, twice as far apart, until the view
   rests. The realistic view grows strands on the body and toe fur of the fine surface (not the pads or the ribbing),
   darkens the skin under them as on the head, and draws a pair by placing the same strands twice, the left paw
   mirrored.
   The back-of-hand paw (`handpaws/backPaw.ts`) is the full paw's field above an underside that lies on the hand: a
   height over each point of the hand's plane, a pillow over the palm and the wrist and the rounded tops of the fingers
   past the knuckles, and never below the hand's real top, which is traced once per design on a 1.5 mm grid (the
   model alone ran up to 10 mm under it where the thumb and the fingers join the palm). It never comes below the paw's
   widest line either, so the paw's top is one height over each point. The half glove's caps bring the underside down
   over the fingertips, and the fingers, let out by 1.2 mm, are cut out of the paw; each cap is drawn as a thin pocket
   of lining round the end of its toe's fingers. The hand is capsules along a chain
   for each finger (three joints; the thumb's base low on the palm) and is drawn with the paw, the straps and the glove
   as one mesh. Bending is smooth skinning: each point turns about its finger's joints, outermost first, each bend spread
   over a few millimetres, weighted by how close it is to each finger's axis; on a loops paw the paw rides stiff on the
   first two bones. Its pattern is flattened from the surface, unlike the full paw's: the outline and the toe line are
   traced on a grid of the paw's footprint, meshed, and flattened (conformal, then as-rigid-as-possible) from the
   underside for the lining and from the top for the back. The back is flattened whole and then cut at the toe line,
   so both sides of seam C come from the same flattening and agree within 3 %. The back is domed over the toes and the
   lining nearly flat, so round the edge the back comes out a little longer (2 % by default, up to 8 % on the smallest
   hand), and the guide says to ease it in between the notches. The tests check that the paw never cuts into the hand,
   covers every finger, bends each bone whole, that the seams agree, and the guide's steps and loop lengths.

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
  meshed with surface nets for the Wearer view), and checks the neck opening. The mannequin's
  head is an egg that narrows to a rounded chin: the skull's top, back and sides, with a face
  and chin blended in softly so they are as deep as a real head's within a few millimetres, a
  soft button nose and ears that stand out as far as real ones. Its :3 is drawn on separately (dark ovals for the
  eyes, two tubes for the ω mouth), laid onto the face along z, so the eyes can follow the
  eye spacing without rebuilding the mesh. The muzzle in front
  of the wearer's face is not counted. Scale to fit (`client/src/model/scaleToFit.ts`) takes the
  larger of two scales (0.7-1.5x): the one that brings the openings' middle to 4 mm above the
  wearer's eyes (a secant search, since the offset changes almost linearly with the scale) and the
  smallest that leaves the room asked for (bisection), in a fit worker. The eye spacing scales
  about the wearer's own (`w + s × (spacing − w)`), so the openings keep their place beside the
  eyes; presets load sized the same way (`client/src/model/wearerSize.ts`).
* Vision: the wearer's eyes are the mannequin's pupils, the measured eye spacing apart (63 mm
  by default) whatever the head circumference, at the mannequin's eye height. Each pupil sits as
  far behind the front of the face as at the average spacing, so wider-set eyes follow the face
  round to the sides.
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
  shape's (the opening has folded over the surface). The best candidate, and if it folds the head
  the next few, are checked for folds (unless the head already folds).
* Shape check (`client/src/model/shapeCheck.ts`): the head's outside surface is sampled on a 96 × 80
  grid of rings from the nose tip to the back, split into triangles, and every pair of triangles that
  share no corner and whose boxes overlap (found through a 12 mm grid of cells) is tested for crossing
  (each edge of one against the other). Any crossing fails the check, as does a gap of under 20 mm
  between the two eye openings seen from the front. It takes 15-50 ms. Every preset passes on every
  base it comes on. The head is built from rings across its length, so where a shape would need the
  forehead to overhang the muzzle the rings cross instead: that is the crease the check catches.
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
