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

## Automatic pick-up after each usage reset (the user approved this on Dec 18, about 13:30 UTC)
The user's words: "Yes, keep scheduling it after each reset until the work is complete."
- At the start of every new usage window (the first turn after a reset, time T0), schedule the next pick-up with
  send_later at T0 + 5 h + about 8 min, and a backup 30 min after that; cancel a backup once the main one has worked.
- Scheduled now: NOTHING. On Friday Dec 18 (about 18:20 UTC) the user said their weekly usage was 92% used and that the work will probably be finished next Thursday (Dec 24). The 22:30 / 23:00 UTC pick-ups were deleted and the workflow was not relaunched. The approval above is about the 5-hour resets; while the weekly limit is the constraint, do not schedule a pick-up and do not relaunch the workflow until the user says to continue (or gives the weekly reset time). The state at the freeze is in STATE.json (heads, what is done, what is next).
- Stop scheduling when the work is complete (winner merged, verified, pushed, comparison sent to the user).

## Restoring everything on a fresh machine (after a long pause the container and the scratch folder are gone)

Everything needed is on GitHub, repository CoffeeRoll/FursuitPatternGenerator:
- `claude/base-models-v2-wip-tools`: the tooling, the brief, the notes, reviews and reports of all three attempts, the workflow
  scripts and journals, and STATE.json, all under `scratch/base-models-v2/` (this file is its README.md).
- `claude/base-models-v2-wip-a`, `-b`, `-c`: each attempt's working tree. The tip is a snapshot commit whose SECOND parent is the
  attempt's own last commit, so the real history (the hashes the notes mention) comes along.
- `claude/base-models-v2`: the deliverable branch, still at 2dead80 until the winner is merged.

Steps
1. Run the restore script (it recreates the scratch folder at its old absolute path, the three worktrees on local branches
   wip/v2-a|b|c, the hard-linked node_modules and the snapshot refs):
   `cd /home/user/FursuitPatternGenerator && git fetch origin claude/base-models-v2-wip-tools && git show origin/claude/base-models-v2-wip-tools:scratch/base-models-v2/tools/restore.sh > /tmp/restore.sh && bash /tmp/restore.sh`
   If `client/node_modules` is missing in the main checkout: `cd client && npm ci` first (never npm install inside a worktree).
2. Recreate `$S/snap.trailer` (it is kept out of the repository on purpose): two blank lines followed by the two commit-trailer
   lines this session uses (Co-Authored-By and Claude-Session). Then start the backup loop:
   `rm -f $S/snap.stop; (setsid nohup $S/tools/snap.sh loop 300 >> $S/snap.err 2>&1 &)`.
3. Baseline material. Only the numbers are stored (base/clay/metrics.json, base/patstat.json, base/sweep, base/sweep24); the
   renders and app screenshots are regenerated from commit 2dead80, about 40 minutes of machine time and no agent time:
   with a checkout of 2dead80 (the main checkout while it is on claude/base-models-v2 before the merge, otherwise
   `git worktree add $S/wt/base 2dead80` plus `cp -al` of node_modules):
   `tools/eval.sh <checkout> $S/base` (full), `tools/eval.sh <checkout> $S/base sweepall`, then
   `tools/wt.sh serve <checkout> 5199 && tools/appshots.sh 5199 $S/base/app; tools/wt.sh stop <checkout> 5199`.
   Needed only for the blind judging (the baseline is one of the four candidates), not for the relay.
4. Where things stand: `python3 $S/tools/state.py` (it starts from STATE.json, because the old journals are not on the new
   machine; the saved copies are in `$S/workflow/`). Launch `tools/workflow_relay3.js` as a new run with the args it prints
   (Workflow tool, scriptPath; the script has no dependency on its location).
5. After the relay: blind judging (tools/judgeprep.sh for a, b, c; tools/blind.py twice with different label keys;
   tools/workflow_judges.js), then the merge onto claude/base-models-v2, review and verification, as planned.
