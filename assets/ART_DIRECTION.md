# Bot Typer — Art direction (assets)

Decided with the user on 2026-12-08. Gameplay rules are in `docs/DESIGN.md`. This file only covers how things look.

## Robot cast
- **Player:** a **screen-face spider**. A boxy head with a glowing **cyan** screen face (eyes and a smile) and two antennas sits on a low octagonal hub. It has four chunky pincer-blade legs (cream blades, slate femurs) in a trot gait, and a twin blaster slung under the screen on the `aim` node. Based on `screen-face-bot.png` + `dome-pincer-spider.png` + the Rzenn SpiderBot. Every robot reference the user sent was for this bot; the user rejected an earlier humanoid version on 2026-12-08.
- **Pincer enemy:** a dome-headed 4-leg spider. A big faceted **rust** dome carries a cluster of **red** eyes (one large, two small). Its two front legs end in chunky crab pincers (a rust hand, a fixed steel prong and a hinged `jaw`) that it walks on, then rears up with jaws open and lunges to snap shut. The back legs are rust blades. Based on `dome-pincer-spider.png`.
- **Gun enemy:** a tall 4-leg walker with a gun barrel mounted on its back and a **red** screen-eye, which the aim laser comes from. Based on `spider-walker-legs.png`.
- All robots are spider-like. Rig pattern: rigid parts, each bone-parented, with no weights (the same pattern as `LowPoly_SpiderBot_Rzenn.blend`: root → body/head, legs as hip → thigh → tip). Bots are scaled so their footprint fits a 1-unit grid cell.

## Palette: soft daylight
- The user found the first golden-hour version too warm (2026-12-17). It's now a nearly neutral afternoon: grey-beige paving, grey roads, muted green parks, and a pale sky and haze.
- Light values, also used in `viewer/src/City.tsx`: sky `#cfd8d9`, fog `#d3d8d5`, sun `#ffeacd` at 2.9, hemisphere `#e8eaea` over `#93908a` at 1.8.
- Buildings keep their sand, terracotta and cream, mixed with stone, slate and glass.
- Emissive accents: the player is cyan, enemy eyes and lasers are red, and portals are purple. Floor-word markers are flat amber.
- Cover uses cool and neutral colours (slate, gunmetal, sand, concrete). Never rust, terracotta or olive bodies, because the enemies would blend in.
- Most "lit" windows use flat amber. Only a few use the glowing swatch, because bloom turns it near white.

## Budgets
| Asset | Triangles |
|---|---|
| Player | ≤ 3k |
| Enemy (each) | ≤ 2k (about 30 on screen) |
| Cover block (1 cell) | ≤ 150 |
| Building / skyscraper | 300–1.5k |
| Whole loaded city (25 blocks) | ≤ 200k |
- No painted textures. One shared **64×64 palette atlas** (UVs snap to colour swatches, PolyDesert style), plus emissive swatches. Meshes reuse it, so they instance well and draw calls stay low.

## World layout
Decided by the user on 2026-12-17, replacing the 24×24 rooftop island:
- The arena is the **street level** of a city, not the top of a building.
- In single player the world is **endless**: new blocks are generated as the bot moves.
- It should feel **spacious**: wide roads, open plazas and parks, with about 10% of cells blocked.
- Towers of 5 to 15 units stand among the streets, kept short for now. A tower turns almost fully see-through (8% opacity) only while the bot is behind it, leaving its solid base. All others stay solid.
- The endless world is for **single player only** (user, 2026-12-17). Co-op is a fixed 64×64-cell map (2×2 blocks) with barriers at its edge (user, 2026-12-21).
- Every asset has to read clearly in iso view (orthographic, 35° pitch, 45° yaw), in top-down view, and in third-person chase view.

## Reference findings
- Rzenn SpiderBot: about 2.9k triangles, 11 parts, 14 bones, no IK, 3 flat materials.
- Niko city: about 219k triangles across 81 objects, 2k–11k per building, flat materials plus an emissive "lights" material. We keep the look but not the density.
- PolyDesert: one tiny palette atlas.
