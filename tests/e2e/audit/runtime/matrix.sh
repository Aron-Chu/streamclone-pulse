#!/bin/bash
D=/c/Users/Aron/release-worktrees/pulse-str-83-chrome-preview-20261126/tests/e2e/audit/runtime
for t in 4 1; do for f in long short; do for r in 1 2 3; do
  echo "START $f t$t r$r $(date +%T)"
  $D/run.sh $f $t $r > /tmp/rt-$f-$t-$r.log 2>&1; echo "END $f t$t r$r rc=$?"
done; done; done
echo ALLDONE
