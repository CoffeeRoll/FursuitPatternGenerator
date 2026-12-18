# Base models v2: work-in-progress backup

This folder is a backup of scratch material for the "base models v2" round (nose shape, nose
position, smooth lips). It is **not part of the product and not for merging**; the branch can be
deleted once the round is finished.

- `BRIEF.md` : the shared brief every attempt works from.
- `tools/` : evaluation tooling (clay renderer + metrics, slider sweep, pattern statistics,
  app screenshots, comparison sheets). The scripts expect to live in a scratch directory; the
  absolute paths at the top of the shell scripts and in the brief need to point at wherever this
  folder is restored to.
- `ref/` : the two reference photos.
- `base/` : metrics of the code the round started from (commit 2dead80).
- `workflow/` : the orchestration script and its run journal.
- `out/`, `scratch-tests/` : the attempts' own prototypes and scratch tests.

The attempts themselves are on the sibling branches `claude/base-models-v2-wip-a`, `-b` and `-c`
(each a snapshot of that attempt's whole working tree, on top of commit 2dead80).

## Picking the round up again on a fresh machine

1. Copy this folder to a scratch directory and point the absolute paths at it (the top of
   `tools/*.sh`, `tools/snap.sh`, and the paths quoted in `BRIEF.md`).
2. For each attempt, create a working copy from its snapshot branch:
   `git worktree add <scratch>/wt/a origin/claude/base-models-v2-wip-a` (same for b, c), then give
   each a `client/node_modules` (hard-link copy of an installed one: `cp -al`).
3. Rebuild the baseline outputs from commit 2dead80 with `tools/eval.sh <checkout-at-2dead80> <scratch>/base`
   (the comparison scripts read `base/clay/metrics.json`, `base/patstat.json`, `base/sweep/sweep.txt`).
4. The orchestration script in `workflow/` runs three stages per attempt (implement, critique,
   refine); its journal shows which stages had finished. A stage that was cut off should continue
   from the files in its working copy (the brief tells it to).

## After a usage limit or a machine restart (relay, second form)
1. `uptime`; if the machine restarted: `rm -f $S/snap.stop; (setsid nohup $S/tools/snap.sh loop 300 >> $S/snap.err 2>&1 &)`.
2. `python3 $S/tools/state.py --write` : prints which stages are finished, saves their results under out/<k>/
   (REPORT.json, REVIEW_look.json, REVIEW_code.json, FINAL_REPORT.json) and prints the args for the next launch.
3. Launch tools/workflow_relay3.js (the copy under the session's workflows/scripts) as a NEW run with those args
   (no resumeFromRunId: finished stages are skipped through the args, unfinished legs carry on from NOTES.md).
