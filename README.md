# Khadan 6x6

A realistic 3D off-road driving game that runs in the browser. Read the ground, pick a line, set up the truck and get it through.

**Play it:** https://expertajv.github.io/khadan-6x6/

It needs a desktop browser with WebGL 2 (Chrome, Edge, Brave, Safari or Firefox) and an internet connection. On an iPad, tablet or phone touch controls appear by themselves: a steering slider, pedals that press harder the higher you touch them, handbrake, gears and buttons for lights, horn, repair and the drive systems. Drag to look around, pinch to zoom.

## What's in it
- **Seven vehicles:** Nomad 4x4 (a long-distance wagon), Desert racer (650 hp and half a metre of wheel travel), 6x6 pickup, 8x8 hauler, monster truck, Ridge 4x4 (an open jeep) and Titan 6x6 (21 tonnes of armour on tyres as tall as a door), each with its own parts, cabin and records
- **Fifteen maps:** four of them are Ladakh: Zoji La to Leh, Khardung La and Nubra, Pangong and Umling La, and Tso Moriri to the Gata Loops, with the real places in their real order and the distances shortened; The Valley (forest, deep mud, boulders, ledges), The Frontier (river, dunes, rock stairs, snow and ice), The High Range (a 2.5 km mountain climb with a lake ford, bog, boulder chute, shelf roads and a snow ridge, plus three side tracks and ten hidden cairns), three hard trails: Black Lake (a mountain lake with a drowned shore, cliff ledge and sunken causeway), Red Mesa (slot canyon, red dunes, cliff road and a stone bridge) and Fire Mountain (a live volcano with lava to stay out of), and five extreme trails: Northern Lights (a cracked frozen sea, crevasses, an ice canyon and the aurora at night), Cloud Pillars (a riverbed, a red swamp and two stone bridges between jungle towers above the mist), Cape Storm (a causeway washed by real waves, sea cliffs and a lighthouse), Mirror Salt (a flooded salt flat that mirrors the sky, below striped hills) and Blossom Terraces (rice fields, blossom trees, a mountain village and a snow ridge)
- **Hard mode:** less grip, softer ground, harder crashes, three recoveries, one repair and no direction arrow, on every map, with its own records and 1.5 times the pay
- **Career:** 55 missions with medals, money and parts to buy, or free drive with everything unlocked
- **Garage:** bodies, tyres, engines, suspension, paint, styling, cabin and driver
- **Light and particles:** sun shafts through trees and dust, headlight beams, mud, sand, spray, leaves and fireflies
- **Saving:** trucks, career, records and the drive in progress are kept in the browser, and a progress code moves them to another one
- **Mechanics:** a grip model for every tyre, automatic and manual gearboxes, hill start and hill descent, turbo and torque converter, engine braking, anti-lock brakes, brake and engine heat, drive-shaft twist
- **Crash damage:** bent panels, broken glass, lost parts and mechanical wear

## Controls
| Key | Action |
|---|---|
| W A S D or arrows | Drive |
| Space | Handbrake |
| C | Change camera |
| Q, E | Look left, right |
| G, Y | Low range, hill descent |
| K, J | Gear up, down (also in Automatic) |
| V | Automatic, manual, or manual with clutch |
| Shift, I | Clutch, start the engine |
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
