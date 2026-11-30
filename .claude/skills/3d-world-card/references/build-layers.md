# Step 3 — Build layers: technique → template file → what to change

Order matters: each layer sits on the ones below. Screenshot after every layer
(`node scripts/shot.cjs <out> "front,angle,back"`), show the user, adjust, continue.

| # | Layer | Technique | Template file(s) | Re-theme by changing |
|---|---|---|---|---|
| 0 | Config | every number in one place | `src/config.js` | `CONFIG` (name, links, qrUrl), `CARD` (size, relief), `LAYOUT` (positions as 0..1), `LOOK` (all colours, sun dir), `COUNTS` (instance counts, scaled by `DETAIL`) |
| 1 | Card | thin box, two faces in **card space** (z up from each face) | `src/main.js` (scene: turn → root → card), `src/terrain.js` (`toCard`, `HW/HH/HT`) | proportions in `CARD`; object shape if not a card |
| 2 | Ground | **height map**: one CPU function `relief()` baked to a half-float texture; GPU reads it via `TERRAIN_GLSL` (`terrainPos/terrainNormal`), CPU via `height/point/normal` — so both agree | `src/terrain.js` | the relief function (noise octaves, contrast, quantise for blocks), flat zones (name, QR), water basin + perched level, edge falloff |
| 3 | Undercoat | **shell texturing**: N stacked offset layers with noise alpha = fuzz/moss/fur | `src/grass.js` `buildTurf` | colours, height, density; could become wet asphalt, snow, sand |
| 4 | Surface cover | **instancing** + vertex-shader animation (wind gusts, sunlit tips); zones shorten/thin it near the name | `src/grass.js` `buildBlades`, `WIND_GLSL`; zones in `main.js` | blade shape → building/coral/tuft geometry; wind → flicker/sway; colours in `LOOK.grass` |
| 5 | Identity | **canvas masks**: draw text/QR/icons on a hidden 2D canvas, scatter instances where it's inked; soft blurred copy shortens surrounding cover | `src/flowers.js` (`canvasMask`, name, QR via `qrcode` ECC M, icon trail, `hits` for clicks) | the instance that fills the mask (flowers → neon tubes, lanterns, shells); font; icon drawings |
| 6 | Props / landmarks | instanced **alpha cards** with canvas-painted textures, grouped into regions | `src/vegetation.js` `buildForests` | painted textures (needles/leaves → signage, coral, cacti), region layout in `LAYOUT.forests` |
| 7 | Water / mirror | three.js **Reflector** + ripple normal shader, glints, wobbled shadow lookup | `src/lake.js` | tint colours `LOOK.water`, ripple speed; can become puddles/canal/ice |
| 8 | Hero object | procedural geometry (Lathe for the envelope), canvas texture, tether rebuilt per frame; exposes `center` | `src/balloon.js` | the shape + texture; motion amplitudes; tether or not |
| 9 | Life | procedural bodies from spheres/shapes; motion either all in the vertex shader (koi, birds — instanced, paths as functions of time) or CPU path + matrix uniform (squirrel, butterfly — needs terrain/flower positions) | `src/koi.js`, `src/birds.js`, `src/deer.js`, `src/squirrel.js`, `src/butterfly.js` | body shapes, patterns in fragment shader, path functions, sizes (in card units — make them bigger than realistic so they read) |
| 10 | Atmosphere | sprite puffs; background colour in CSS + `LOOK.background` | `src/clouds.js`, `src/ui.css` | clouds → rain/snow/particles/fog |
| 11 | Light & shadow | shared `LIGHT_GLSL`/`shade()`, card-space `SunShadow` map (`aim()` follows the visible face), contact map from `spots`, `castsShadow()` | `src/light.js` | `LOOK.sunDir/sunColor/skyColor/groundColor/shadowFloor`; never fork the formula |
| 12 | Camera & story | drag orbit, `zoomAt` toward pointer, `CLOSEUPS` tour, flip, portrait quarter-turn, intro timeline `TL` growing layers in order | `src/main.js` | close-up targets, intro timings and stage labels, UI text in `index.html` |

## Adding a new creature/object (the pattern used for koi, birds, butterfly)
1. New file `src/<thing>.js` exporting `build<Thing>(...) → { mesh, update }`.
2. Geometry from primitives (`SphereGeometry` squashed, `ShapeGeometry`, `LatheGeometry`), merged; tag parts with an attribute (`aPart`/`aFin`/`aWing`) so one shader can treat them differently.
3. Material via `litMaterial({ vertexShader, fragmentShader, uniforms })`; fragment sets `lightAt`, optionally `lightThrough`, and calls `shade(n, colour, v)` inside `#ifndef DEPTH_PASS`.
4. Wire in `main.js`: `card.add(mesh)`, `castsShadow(mesh, shadow)`, call `update(t, ease('<stage>', introT))` in the loop, register in `stages` so `?hide=` works; push to `reflectHide` if it shouldn't appear in the water mirror.
5. Screenshot + crop it at 2–3× to judge readability; enlarge until it reads at full-card view.

## Debug URL params (built into main.js)
`?shot` (preserve buffer, skip intro) · `detail=0.3` · `front` `back` `angle` `side` `edge` `backangle` ·
`t=<sec>` freeze intro time · `zoom=<n>` · `cu=<n>` close-up · `hide=flowers,forests,...` ·
`freeze` · `instant` · `bft=<sec>` fixed butterfly time
