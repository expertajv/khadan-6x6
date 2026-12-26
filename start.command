#!/bin/zsh
# Double-click to play in the browser: starts a small local server and opens the game.
cd "$(dirname "$0")" && (sleep 1 && open http://localhost:8790) & cd "$(dirname "$0")" && exec deno run --allow-net=127.0.0.1:8790 --allow-read=. tools/serve.js
