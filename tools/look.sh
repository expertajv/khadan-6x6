#!/bin/bash
# Take screenshots and tile them: tools/look.sh outdir sheet.png 'name|js|frames' ...
cd "$(dirname "$0")/.."; O=$1; S=$2; shift 2; mkdir -p $O; deno run -A tools/serve.js >/dev/null 2>&1 & P=$!; sleep 1; N=(); for j in "$@"; do N+=("${j%%|*}"); done
caffeinate -i deno run -A tools/shot.js $O "$@" 2>&1 | grep -v Download | cut -c1-500; kill $P 2>/dev/null
i=0; rm -f $O/t_*.png; for n in "${N[@]}"; do [ -f $O/$n.jpg ] && ffmpeg -v error -y -i $O/$n.jpg -vf "scale=960:540:force_original_aspect_ratio=decrease,pad=960:540,format=rgb24" $O/t_$i.png && i=$((i+1)); done
ffmpeg -v error -y -start_number 0 -i $O/t_%d.png -vf "tile=2x$(( (i+1)/2 ))" -frames:v 1 $S
