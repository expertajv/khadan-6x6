# Khadan 6x6

A realistic 3D off-road driving game that runs in the browser. Read the ground, pick a line, set up the truck and get it through.

**Play it:** https://expertajv.github.io/khadan-6x6/

It needs a desktop browser with WebGL 2 (Chrome, Edge, Brave, Safari or Firefox) and an internet connection. Phones get touch buttons, but the game is built for a computer.

## What's in it
- **Seven vehicles:** 6x6 pickup, 4x4 wagon, dune buggy, 8x8 hauler, small trail 4x4, desert racer and monster truck
- **Two maps:** The Valley (forest, deep mud, boulders, ledges) and The Frontier (river, dunes, rock stairs, snow and ice)
- **Career:** 14 missions with medals, money and parts to buy, or free drive with everything unlocked
- **Garage:** bodies, tyres, engines, suspension, paint, cabin and driver
- **Light and particles:** sun shafts through trees and dust, headlight beams, mud, sand, spray, leaves and fireflies
- **Mechanics:** four-tyre grip model, turbo and torque converter, engine braking, anti-lock brakes, brake and engine heat, drive-shaft twist
- **Crash damage:** bent panels, broken glass, lost parts and mechanical wear

## Controls
| Key | Action |
|---|---|
| W A S D or arrows | Drive |
| Space | Handbrake |
| C | Change camera |
| Q, E | Look left, right |
| G | Low range |
| 1 2 3 4 | Diff locks |
| Z, X | Tyre pressure down, up |
| F | Winch |
| R, H | Recover, repair |
| L, N | Lights, horn |
| B, P | Garage, menu |

Stuck in mud or sand? Use low range, lock the diffs and drop the tyres to about 1.0 bar.

## Run it on your computer
There is no build step. With [Deno](https://deno.com) installed:

```sh
deno run --allow-net=127.0.0.1:8790 --allow-read=. tools/serve.js
```

Then open http://localhost:8790. Any other static file server works too.

## How it's made
Plain JavaScript modules and [Three.js](https://threejs.org), with a custom vehicle simulation running 240 times a second. Vehicles, terrain, sounds and the driver are generated in code. The ground, rock and bark textures in `tex/` come from [Poly Haven](https://polyhaven.com) and are CC0.

| Folder | Contents |
|---|---|
| `src/` | The game |
| `tex/` | Ground, rock and bark textures |
| `tools/` | Local server, driving tests and performance checks |
