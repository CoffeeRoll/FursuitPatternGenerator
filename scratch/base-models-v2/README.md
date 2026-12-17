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
