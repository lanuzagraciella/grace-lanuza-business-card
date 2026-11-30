# Template engine — the meadow card

A complete working tiny-world card (Vite 5 + Three.js 0.170, custom GLSL3 shaders).
Copy this folder to start a new card, then re-theme layer by layer.

```bash
cp -r template my-new-card && cd my-new-card
npm install
npm run dev        # local dev server
npm run build      # production build into dist/
```

## Start here: `src/config.js`
- `CONFIG` — name spelled on the front, links, QR target. **Change these first.**
- `CARD` — size (3.5 × 2), thickness, relief heights.
- `LAYOUT` — where everything sits, as 0..1 fractions of each face ("as seen" from that face).
- `LOOK` — every colour, the sun direction, background.
- `COUNTS` — instance counts, scaled by `DETAIL` (phones get 0.45 automatically; `?detail=` overrides).
Also update `index.html` (title, meta description, footer name).

## Files, in pipeline order
| File | What it is |
|---|---|
| `main.js` | scene graph (turn → root → card), renderer, camera, drag/zoom/close-ups/flip, portrait turn, intro timeline `TL`, render loop, debug params |
| `config.js` | all personal + look numbers |
| `terrain.js` | height map: relief, lake basin, flat QR lawn; `height/point/normal` on CPU and `TERRAIN_GLSL` on GPU |
| `noise.js` | value/fbm noise helpers |
| `light.js` | the shared light: `LIGHT_GLSL` + `shade()`, `litMaterial()` (with depth variant), `SunShadow`, contact map, `castsShadow()` |
| `grass.js` | shell-textured turf, ground shadow caster, instanced blades with wind (`WIND_GLSL`) |
| `flowers.js` | canvas masks → name, flower QR, icon trail + click hits, wild flowers, flower meshes |
| `vegetation.js` | forests of instanced alpha-card conifers/broadleaf/shrubs with painted textures |
| `lake.js` | Reflector water, ripples, glints, lily pads |
| `koi.js` · `birds.js` | instanced creatures animated entirely in the vertex shader |
| `deer.js` · `squirrel.js` · `butterfly.js` | creatures with CPU-driven paths/poses + shader animation |
| `balloon.js` | hero object: lathe envelope, wicker basket, tether, sway; exposes `center` |
| `clouds.js` | sprite-puff clouds |
| `ui.css` | minimal footer UI, labels, background colour |

## Re-theming tips
- Change one file at a time; screenshot after each.
- Keep the APIs (`build…() → { mesh/group, update }`, `litMaterial`, `castsShadow`) so `main.js` wiring barely changes.
- Delete creatures you don't need by removing their import + the few wiring lines in `main.js`.
- New theme ideas per slot: `../references/theme-slots.md`.
