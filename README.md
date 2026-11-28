# Grace Lanuza — meadow business card

A business card that is a tiny floating meadow, rendered live in the browser with Three.js.
Straight on it reads as a card; drag to look into the little world. Tap the balloon (or "flip")
to turn it over: a flower QR code, Instagram / website / LinkedIn drawn in flowers, and a stag.

On load it grows layer by layer:

1. **a flat card**, as thin as a real one (3.5 × 2)
2. **hills** from a height map (`src/terrain.js`), with a perched lake
3. **the greens** — a shell-textured fuzzy undercoat, then ~330,000 individual blades (`src/grass.js`)
4. **everything else** — flowers on stems, water lilies, shrubs, conifers and broadleaf trees
   made of hundreds of painted alpha cards each (`src/flowers.js`, `src/vegetation.js`, `src/lake.js`)
5. **the hot air balloon and clouds** (`src/balloon.js`, `src/clouds.js`)

One shared light (`src/light.js`) shades everything: sun + sky + light through thin blades and
leaves, a card-space shadow map, and contact shadows under every plant. The sun turns with the
card and always lights the face you are looking at. The lake reflects the shore and its tree
shadows break up along the ripples.

- Edit name, links and the QR target in `src/config.js` (`CONFIG`); look-and-feel numbers live in `LOOK`
- `npm install && npm run dev` to work locally, `npm run build` for production
- `?detail=0.5` lowers counts (phones get this automatically); `?instant` skips the growth intro
