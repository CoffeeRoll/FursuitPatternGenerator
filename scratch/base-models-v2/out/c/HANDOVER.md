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
