# Lessons — bugs already solved in the template (read before touching these areas)

| Symptom | Cause | Fix (already in template) |
|---|---|---|
| Lake shows flickering stripes | water plane coincides with the card plane → z-fighting | perch the water level above the plane (`LAKE_LEVEL` clamped ≥ 0.06) and raise a mound around it |
| Flower QR won't scan | modules too sparse / soft; ECC too low | denser modules (each = one big daisy + small umbels), ECC 'M', flat lawn under the QR, high contrast vs grass; verify with blur+threshold (`qr-check.cjs`) |
| Back face looks flat/unlit | fixed sun only lit the front | sun swings to the face the camera sees; `shadow.aim()` re-aims the shadow camera |
| Shader fails to compile with odd error | used a GLSL reserved word (`patch`, `sample`, `input`, `output`, `filter`…) | rename the variable |
| Close-up camera ends up inside grass/trees | target too low / no clearance | clearance check against `height()` (+ blade height) when computing close-up eye; `noClear` only where intentional |
| Animal's neck detaches when it bends | rigid rotation of one part | weighted bend: rotate vertices by an amount that ramps along the neck |
| Portrait layout rotated the wrong way | sign of the quarter-turn | `turn.rotation.z = -Math.PI / 2`; map drag axes through the inverse turn |
| Trim around the name looks like a box | rectangular bounding-box zone | blurred mask copy (`soft`) → smooth length falloff (`trimLen`), slight thinning in the band |
| Hills read as lumpy/too tall | relief amplitude + too many octaves | fewer, broader swells; widen contrast stretch; `reliefFront` ≈ 0.34 |
| Small creature invisible at full view | true-to-life scale | scale up 1.5–3×, add contrast (white birds vs pink bg get grey tips) |
| Screenshot never shows the moving creature where expected | it moved during the slow software render | add a fixed-time debug param (like `?bft=3`) |
| Long-running preview server dies | background job time limit | restart `npx vite preview --port 4173` with a long timeout |
| Copying a reference creator too literally | — | use references for techniques and mood only; original shapes, layout, characters and palette |
