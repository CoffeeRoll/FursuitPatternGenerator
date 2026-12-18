# Handover: attempt B (maker-built nose piece), from the coordinator

Two engineers have worked on this attempt, one after the other. Each was cut off when the machine
was restarted; nothing was wrong with their work. You are the third. Continue; do not start over.

## Read first
`NOTES.md` in this directory: the second engineer's running notes (design, what each commit
contains and why, weak points, the to-do list). It is accurate up to about ten minutes before the
cut-off. Trust it; do not re-derive what it already says.
(`HANDOVER_1.md` is the older note for the second engineer; `second_engineer_log.txt` lists every
command the second engineer ran, with times, if you need to see what they were doing at the end.)

## State at the cut-off (21:02)
- Branch `wip/v2-b`, three commits on top of 2dead80; the last is 17f027c (20:49) "Nose: flatter
  snout top under a wide nose, corner radius corrected for the snout's slope, eye beds kept clear
  of the nose". The working tree is clean.
- A full evaluation of exactly that commit finished at 21:01: `e2/` (log `e2.log`). Baseline in
  brackets: nose tilt 33-38 deg (about 2), triangularity median 0.48 (0.18), off-line lip fold p99
  median 13 (23) and max median 22 (37), worst 54; head build time back at baseline level
  (median 109 ms against 107), mesh build faster. Sweep: 440 builds, **0 FAIL**, 117 WARN.
  Patterns: auto-split fur pieces 78 -> 34, but `e2/patdiff.txt` counts 16 new warnings or
  worse cases.
- The second engineer was reading that pattern comparison when they were cut off (which bases
  got a new warning or a clearly worse stretch, and why). That question is open.

## What is left, in this order
1. Patterns: go through the "+ warning" and "(more: worse)" lines of `e2/patdiff.txt`; fix what
   the nose or lip change caused, explain what it did not.
2. Their list: nose lead under 0.5 mm at `nosePosition = 1` on the rabbit and cat; the crease
   where the snout meets the cheek on the toony cat and ferret (see the time-box below).
3. All 24 bases, in clay: look, and tune where a base needs it.
4. The app: screenshots on port 5202 (the first engineer's are older than the nose reshaping:
   retake).
5. Tests for the new behaviour; README.
6. Final full `eval.sh`, `check.sh`, final commit, report.

## One thing to time-box
The crease where the short snout meets the cheek on the toony cat and ferret (lip-zone max
36-54 deg, 116 of the 117 sweep warnings) is partly older than this work. If you have one concrete
idea, give it one bounded try; otherwise write it up under known issues and move on. The reviewer
and the judges look at pictures of all 24 bases first: a finished attempt with a documented
blemish beats an unfinished one.
