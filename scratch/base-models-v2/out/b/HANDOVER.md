# Handover: attempt B (maker-built nose piece), from the coordinator

This attempt is being finished as a relay of short legs. NOTES.md (this directory) is the relay's
memory: the design, what each commit contains and why, diagnoses, and how far things are. This
file only lists what was left when the relay started; where the two differ, NOTES.md is newer.
(Older material, only if you need it: HANDOVER_1.md, HANDOVER_2.md, and the earlier engineers'
command logs previous_engineer_log.txt, second_engineer_log.txt, third_engineer_log.txt.)

## What was left, in order (relay start: four commits on wip/v2-b, last e6cfab3, plus one uncommitted change)
1. The uncommitted change in `client/src/model/noseShape.ts` (it type-checks). The last line of
   NOTES.md explains it: from the front the nose read as a concave-sided "bat", because its
   widest part lay on top of the snout, foreshortened; the third engineer was trying a more
   arched top edge so that the widest point sits at the fold. Finish that: judge it in the clay
   front and three-quarter views against the fursuit reference. Keep it if the nose now reads as a
   soft rounded triangle; otherwise undo it with a targeted edit. Commit.
2. Nose lead under 0.5 mm at nosePosition = 1 on the rabbit and the cat (two sweep warnings).
3. All 24 bases in clay after the last change of shape: look at the four sheets; tune where a base
   needs it.
4. The real app: screenshots on port 5202 (the ones under `app/` are older than the nose
   reshaping: retake).
5. Tests for the new behaviour, including the foam change recorded in NOTES.md (the foam is cut
   to the snout without the nose and lip pads); README, and the guide sentence the notes mention.
6. Full evaluation and check on the final commit. The pattern comparison must be re-read after
   the lip and foam changes (`patdiff.txt`: new warnings, pieces that stretch more).

## One thing to time-box
The crease where a short snout meets the cheek (toony cat, ferret) is partly older than this
work and has already been improved (cat 53 -> 35 deg). Do not go back into it unless you have one
concrete idea that fits in a few steps; it belongs under known issues. The reviewers and the
judges look at pictures of all 24 bases first: a finished attempt with a documented blemish beats
an unfinished one.
