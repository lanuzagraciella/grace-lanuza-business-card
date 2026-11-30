# Step 4 — Premium pass

"Nice demo" becomes "wow" here. Work top to bottom; show before/after crops for each.

## Light (biggest impact)
- [ ] **One lighting model** — every material calls `shade()`; no MeshStandard/Lambert stragglers
      that look different (the balloon envelope is an exception only if it's tuned to match).
- [ ] Key light colour is warm/cool on purpose; sky and ground-bounce colours tint the shadows
      (shadows are never grey-black — they're sky-tinted).
- [ ] `shadowFloor` lifts shade enough to keep detail.
- [ ] The sun follows the face being viewed (`shadow.aim()`), so the back is never flat and unlit.
- [ ] **Translucency**: thin things (blades, leaves, wings, fins) glow when backlit (`lightThrough`).
- [ ] Sunlit tips: the top of each blade/instance catches extra light.

## Shadows
- [ ] Cast shadows from every tall thing (trees, hero object, creatures) via `castsShadow`.
- [ ] **Contact shadows** — soft dark pools where things meet the ground (`buildContactMap(spots)`);
      this is what makes objects *sit* rather than float.
- [ ] Shadow map resolution high enough on desktop (2048), lower on phones.
- [ ] Moving shadows (balloon, birds) sweep the ground — a cheap "alive" signal.

## Reflections & shine
- [ ] One reflective surface (lake / puddle / ice) with a mirror (Reflector), animated ripples,
      sun **glints**, and shadows that wobble with the ripples.
- [ ] Specular sparkle on special materials (gold koi, wet asphalt, snow).
- [ ] Keep the reflective surface perched above the card plane (no z-fighting stripes).

## Variation (kills the CG look)
- [ ] Every instance differs: size, tilt, hue, brightness, phase (random per instance, seeded).
- [ ] Colour drifts across the world in big patches (low-frequency noise), not uniform.
- [ ] Clusters and gaps — nature and cities both clump.

## Motion polish
- [ ] Wind/flicker arrives in **gusts** that roll across the world, not uniform sine sway.
- [ ] Creatures pause (rest, chew, glide) — constant motion reads as mechanical.
- [ ] Everything eased (smoothstep), no linear starts/stops; intro layers overlap slightly.
- [ ] Three speeds present (slow, medium, fast).

## Composition & finish
- [ ] Name and QR sit on calm, low, flat ground with shortened cover around them, with a **soft**
      falloff — never a hard rectangle.
- [ ] Hills/relief modest enough that the card silhouette still reads as a card from the side.
- [ ] Restrained palette; background a single soft colour; UI tiny and quiet.
- [ ] Edges: the card edge shows a cross-section (soil/strata/metal) or a clean trim — decided on purpose.
- [ ] Close-up tour lands on the best details, camera never clips into geometry.
