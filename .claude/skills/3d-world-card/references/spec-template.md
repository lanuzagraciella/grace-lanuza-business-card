# Step 2 — Product spec template

Write this as a short doc the user can approve. Numbers beat adjectives.

```
# <Project name> — spec

## Concept
<one paragraph: the world, the object, the feeling>

## The reveal
<straight-on read · tilted read · flip · intro sequence (what builds in what order)>

## Object
Shape + size in card units (business card: 3.5 × 2, thickness 0.006) · relief height front/back

## Layout map (fractions of each face, 0..1 across, 0..1 up — becomes LAYOUT in config.js)
Front: name at [x, y] width w · landmark A at … · forest/cluster regions … · hero anchor at …
Back:  QR at [x, y] side s · icon trail … · secondary feature …
Keep the name and QR on calm, flat ground; frame with dense masses in corners; leave breathing room.

## Scale ladder
Far: <silhouette>   Mid: <landmarks>   Close: <3+ hidden details worth zooming for>

## Identity
Name: <material, font feel>   QR: <material; contrast plan so it scans>   Links: <icons made of …>

## Look
Palette (hex) · sun colour + direction · sky colour · ground bounce · background · signature effect

## Life & motion
Slow: …   Medium: …   Fast: …   Creatures/vehicles: <list with size in card units + behaviour>

## Interaction
Drag to orbit · zoom to pointer (min distance) · close-up tour (which spots) · flip trigger ·
hit targets for links · mobile: portrait layout (card turned a quarter) + touch

## Constraints
Phones: DETAIL 0.45, target 30+ fps · load < 3 s on 4G · links reachable without 3D (footer)

## Out of scope
<what we're explicitly not doing>
```

## Mockups & prototypes
- **Mockup**: quick static images (front, tilted, back) — palettes and composition only.
- **Prototype**: the template with `COUNTS` cut way down and props replaced by coloured
  boxes/cones at their LAYOUT positions, so the user can drag it and judge layout + reveal.
Offer 2–3 variations that differ meaningfully (layout, palette, or hero object).
