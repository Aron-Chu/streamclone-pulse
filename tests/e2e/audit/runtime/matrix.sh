#!/bin/bash
# Runs run.sh for each fixture, throttle and run. Logs go to /tmp.
D="$(cd "$(dirname "$0")" && pwd)"
for t in 4 1; do for f in long short; do for r in 1 2 3; do
  echo "START $f t$t r$r $(date +%T)"
  bash "$D/run.sh" $f $t $r > /tmp/rt-$f-$t-$r.log 2>&1; echo "END $f t$t r$r rc=$?"
done; done; done
echo ALLDONE
