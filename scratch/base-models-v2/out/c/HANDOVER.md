# Handover: attempt C (character first), from the coordinator

Nobody has worked on this attempt yet, unless NOTES.md exists in this directory. If it does not,
you are the first: create it. The checkout is the untouched starting code (commit 2dead80).

This attempt is built as a relay of short legs. NOTES.md is the relay's memory.

## Order of work
1. Design (the first leg). Read section 5 of the brief and the parts of the code it names. Decide
   how the nose (position on the top-front corner, rounded-triangle shape, outline that matches
   the bulge) and the lips (smooth by construction) will be built. Write the design into NOTES.md
   before coding, concretely enough that the next engineer builds the same thing: which functions
   are added or changed, in which file, with the formulas. Then start on step 2.
2. The nose on the 8 key bases (`eval.sh <checkout> <out> quick`): on the top-front corner, a
   rounded triangle, outline on the bulge, the front pole inside it.
3. The lips: two smooth lobes over one clean line (check with `SHADE=curv MESH=fine`).
4. Slider extremes: the sweep to 0 FAIL.
5. All 24 bases: each species' nose and mouth values in `src/presets/*.json` and the Toony
   derivation. This is the heart of this attempt's angle. Look at every base in clay.
6. The real app: screenshots.
7. Tests for the new behaviour; README.
8. Full evaluation and check on the final commit.

## Coordinator's note after leg 4 (which was cut off; its commits d43c5ca and 0c90c99 and its interim notes are in place)

The budget is tight: plan on **at most four more legs** before the reviewers start. In this order:
1. The defaults of all 24 bases, in clay and in the app. That is what the judging panel compares, so that is where this attempt is won or lost: finish the per-species values (presets and toonify), fix what still shows at a default (realistic otter fold, toony rabbit nose lead), look at every sheet after the last change of shape.
2. The app (port 5203): Fur colours zoomed, Fluffy fur, and one base with the moving jaw on and the mouth open. Read the new last section of the brief ("What the reviewers check beyond the gates") first: those checks found the blockers in another attempt.
3. Sliders: `eval.sh ... sweepall` once (all 24 bases). Fix what throws or breaks near a default; explain the far extremes in the notes instead of chasing them (the starting code fails 13 of the 8-base sweep).
4. Tests for the new behaviour, the README, the final full evaluation and check.sh, and the report.
