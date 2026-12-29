#!/bin/zsh
# Run a browser test with a time limit and always close its hidden browser, even if the test is cut off.
# tools/safe.sh seconds deno run -A tools/shot.js ...
L=$1; shift; D=$(mktemp -d /tmp/khadan-test.XXXXXX); export TMPDIR=$D
trap 'pkill -9 -f -- "--user-data-dir=$D" 2>/dev/null; sleep .4; rm -rf "$D"' EXIT INT TERM
perl -e 'alarm shift; exec @ARGV' $L "$@"
