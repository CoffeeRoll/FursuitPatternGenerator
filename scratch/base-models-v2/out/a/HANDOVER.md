# Handover: attempt A (conforming geometry), from the coordinator

Two engineers have worked on this attempt, one after the other. Each was cut off when the machine
was restarted; nothing was wrong with their work. You are the third. Continue; do not start over.

## Read first
`NOTES.md` in this directory: the second engineer's running notes (design, what each commit
contains, diagnoses, things tried and dropped, the to-do list). It is accurate up to about ten
minutes before the cut-off. Trust it; do not re-derive what it already says.
(`HANDOVER_1.md` is the older note for the second engineer; `second_engineer_log.txt` lists every
command the second engineer ran, with times, if you need to see what they were doing at the end.)

## State at the cut-off (21:02)
- Branch `wip/v2-a`, three commits on top of 2dead80; the last is 4fce531 (20:53) "Nose pad as a
  smooth dome, default tilt 36 degrees, small fillets left at the snout tip".
- One uncommitted change: `client/src/render/headGeometry.ts` (+28 -7), an experiment started at
  20:58: cut skewed mesh cells along their shorter diagonal, to tame the sliver triangles where a
  short snout meets the cheek. It had not been evaluated yet. Decide quickly: keep it only if it
  measurably helps and nothing that reads the mesh index buffer breaks (they had started checking
  the users of `buildHeadMesh`); otherwise undo that one file with `git checkout -- <that file>`.
- Last quick evaluation (`q8/metrics.txt`, 8 key bases; baseline in brackets): nose tilt 33-44 deg
  (about 4), triangularity median 0.48 (0.19), off-line lip fold p99 median 12 (24) and max median
  20 (37), worst 72 on the toony cat; build and mesh times at baseline level.
- Last sweep they recorded: 3 FAIL ("lip crosses itself" at `muzzleVertical = -110` on the toony
  ferret, wolf and generic base), about 116 WARN. Not re-run since the lip and dome changes.
- The `dbgNose` debug hook is still in the constructor: remove it before the final commit.

## What is left, in this order
1. The uncommitted experiment: keep or undo (above).
2. Slider sweep: get the 3 FAILs to 0, or explain exactly why one cannot go.
3. All 24 bases, in clay: look, and tune presets / `toonify` where a base needs it (their note:
   `toonify` and `lipCurve`).
4. The app: screenshots (none taken so far for this attempt).
5. Tests for the new behaviour; README.
6. Full `eval.sh`, `check.sh`, final commit, report.

## One thing to time-box
The fold where the short snout meets the cheek on the toony cat and rabbit (lip-zone max
80-120 deg) has now had most of an hour from two engineers. It is partly older than this work
(the code you started from measures 86 deg on the toony cat). If you have one concrete idea, give
it one bounded try; otherwise write it up under known issues and move on. The reviewer and the
judges look at pictures of all 24 bases first: a finished attempt with a documented blemish beats
an unfinished one.
