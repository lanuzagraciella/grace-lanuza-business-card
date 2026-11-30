# Theme slots — the same engine, different worlds

Every tiny-world card fills the same slots. Re-theming = filling this table, then changing
each layer's module. The architecture (config, height map, instancing, masks, shared light)
stays the same — that's what makes it a *style*.

| Slot | Meadow (the template) | Cyberpunk | Underwater reef | Desert oasis | Winter village |
|---|---|---|---|---|---|
| Object | paper card | black anodised card | frosted-glass card | sandstone slab | snow-dusted card |
| Ground fn | rolling noise hills + perched lake | noise **quantised** into stepped blocks/towers; canal cut | soft dunes of sand + rock outcrops | long dunes (stretched ridged noise) + a basin | gentle hills, snow drifts on lee sides |
| Undercoat | shell-texture fuzz | wet asphalt (dark + reflective puddles) | sand ripples (normal noise) | sand grain shimmer | snow sparkle (glints in shell layers) |
| Surface cover (instanced) | 330k grass blades | thousands of buildings/windows, flickering | sea-grass + coral polyps | dry grass tufts + pebbles | snow-laden grass tips, footprints |
| Landmarks | lake, two forests | canal, megatower, elevated rail | a giant clam, kelp forest | palm oasis pool, a ruin | frozen pond, pine forest, cabins |
| Identity (canvas mask) | name in flowers; flower QR | name in **neon tubes**; QR as lit windows / rooftop LEDs | name in coral/anemones; QR in shells | name in cacti/stones; QR in tiles | name in lanterns; QR in ice blocks |
| Hero object | tethered hot air balloon | tethered advertising blimp with screen | a submarine / manta ray | a camel caravan / kite | a sleigh / hot-air lantern |
| Small life | koi, stag, squirrel, butterfly, birds | drones, traffic light trails, a cat, holo-koi | fish schools, turtle, jellyfish | lizard, birds, a fox | rabbits, robin, smoke from chimneys |
| Atmosphere | sprite clouds, pale pink bg | rain streaks, fog, steam, deep indigo bg | caustics, floating particles, teal bg | heat haze, dust devils, apricot bg | falling snow, mist, powder-blue bg |
| Light (shared `shade()`) | warm sun · blue sky · olive bounce | magenta/cyan neon keys · navy sky · orange street glow from below; bloom | sun from above through water · caustic pattern · deep blue ambient | low gold sun · pale sky · strong sand bounce | low cool sun · lavender sky · bright snow bounce |
| Slow / mid / fast motion | clouds · wind gusts · chewing | blimp drift · traffic · sign flicker | currents · fish loops · fin flutter | haze · caravan walk · lizard dart | snowfall · smoke · rabbit hops |
| Signature premium effect | shimmering lake reflection | puddle reflections of neon | moving caustics on the sand | heat shimmer distortion | sparkle glints + soft snow shadows |

## How to invent a new column
1. What is this world's *grass* — the small thing there are thousands of? That's your instancing layer.
2. What is its *water* — the one reflective/shiny surface that sells "premium"?
3. What is its *balloon* — one hero shape with its own slow motion, visible from far away?
4. What would its creatures do at three speeds?
5. What material could spell a name, and keep high contrast for a QR?
