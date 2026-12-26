#!/bin/bash
# Drive the fleet over both maps, four at a time
cd "$(dirname "$0")/.."; A="deno run -A tools/autopilot.js"
{ for v in six wagon buggy hauler trail trophy monster "Forest runabout" "Desert champion" "Crowd pleaser" "Snow wagon" "Dune runner" "Timber hauler" "Rock crawler"; do echo "frontier|$v|6 700 1.0 0 4.6 1"; done; for v in six wagon buggy hauler trail trophy monster; do echo "valley|$v|6 600 1.0 0 4.2 1"; done; echo "valley|six|560 60 1.8 1 4.2 1"; echo "frontier|six|6 500 1.8 1 4.6 1"; echo "frontier|wagon|6 500 1.8 1 4.6 1"; } | while IFS='|' read m v a; do while [ $(jobs -r | wc -l) -ge 4 ]; do sleep .2; done; $A $m "$v" $a & done; wait
sleep 1; while pgrep -f tools/autopilot.js >/dev/null; do sleep .3; done
