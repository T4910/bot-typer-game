# New mechanics — proposal

All of it is built. Numbers are starting points for playtesting.

## Names

| Kind in code       | What it is                                      | Model file         |
| ------------------ | ----------------------------------------------- | ------------------ |
| `runner`           | Tiny, very fast bot that comes in swarms        | `enemy_runner.glb` |
| `jammer`           | Projects the no-reset zone and hologram runners | `enemy_jammer.glb` |
| `titan`            | Very big bot that releases others when it dies  | `enemy_titan.glb`  |
| `pincer`, `gunner` | The existing driller and sniper                 | unchanged          |

A **hologram** is a runner drawn as a projection, not a kind of its own.

## Runner

- One word, from the floor pool (3–5 letters). One hit kills it.
- Speed 2.8 tiles/s. A pincer does 1.4–1.85 and the player 3.2, so you can outrun one but not ignore it.
- 5 damage a bite. It wears out and dies after one bite 85% of the time, two 10%, three 3% and four 2%, for no score. A bite you slip away from doesn't count.
- **Explosions:** a runner you shoot always blows up. Every enemy within 1.5 tiles of it except a titan loses a word and flinches away as if shot, and one left with none dies, as yours, and blows up in turn if it is a runner. A runner that wears out blows up 30% of the time, and then also hurts players within 1.5 tiles for 10. Runners destroyed by a sticky move don't blow up.
- One you outrun comes back alone out of a nearer portal, not as a new swarm, with a fresh roll of bites.
- A swarm takes one place in the wave and enters 0.6 s apart from at least three sides, as seen by the player nearest to each entrance. Where the portals in reach are all on one side, a runner comes out at a word marker instead. While a jammer is about, every real runner comes in at the edge of its zone, from a word marker or portal 6 to 25 tiles from the players, where there is one. A place is a swarm 15% of the time in wave 3 and 25% from wave 4. 3 runners from wave 3, 4 from wave 6, 5 from wave 9.
- Why those sizes: the median portal is 22 tiles away, so the first runner arrives after about 8 s. A swarm of 4 takes about 7 s to clear at 40 wpm and 10 s at 25 wpm.

## Jammer

- 3 words, speed 1.0. It stops about 4 tiles from you. Each wave from wave 3 keeps places for 2 jammers, one more every other wave, up to 6 (wave 5: 3, wave 7: 4), spread through the wave at random. Usually one alive or on its way back at a time, the next waiting for it; but 30% of the time the first one out brings a second, which comes out next, ahead of other new enemies; never a third. Each one that comes out brings a swarm of real runners in at the edge of its zone, besides its holograms. 40% of jammers keep following you for as long as they can find a way to you, about 45 tiles on foot. Any other you outrun, or one that loses your trail, comes back as a jammer from a nearer portal.
- **Zone:** a circle on the ground that reaches 15 tiles, which is most of the screen, so killing the jammer is the usual way out. While you are inside, Space and Ctrl/Alt+Backspace do nothing. Plain Backspace still removes one letter. Leaving the circle also gets them back.
- It has no attack of its own; the zone and the holograms are the threat.
- **Holograms:** one every 4 s while you are in its sight within 12 tiles, at most 3 alive. They are solid like any robot. They don't count towards the wave or the limit on enemies alive. Each has a misspelt word: a real 4–5 letter word with two neighbouring letters swapped (`world` → `wrold`), never a real word itself, and never starting like any other active word.
- Typing a hologram's word destroys it, for no score. If one reaches you it vanishes and does no damage. All of a jammer's holograms vanish when it dies.
- The tell is the spelling first, then the look: see-through, with a thin beam of light back to its jammer.

## Titan

- 5 long words (tier 3), speed 0.8. Each wave from wave 5 keeps places for 2 titans, one more every other wave, up to 6 (wave 7: 3, wave 9: 4), spread through the wave at random. Shots don't push it back.
- **Far from you (3–14 tiles)** it uses only its gun: 1 s of aiming, then a bullet for 15, about every 3.5 s. It keeps walking all the while.
- **Near you** it only slams its body on the ground: a ring 3 tiles from its middle fills for 0.8 s, then everyone still inside takes 25. It needs another second to get up. Finishing a word interrupts the slam, as with any enemy.
- It is 3 tiles wide. It steps over cars and planters but needs a gap that wide between buildings, so a narrow alley keeps it out; its gun still reaches whoever is 3 tiles or more away.
- **Death:** it falls, lies still, and opens 1.55 s after the last word. 4 pincers and 1 gunner jump out around it, all tier 1 and stunned for 1.5 s so you can react.
- The wave is not cleared until those five are dead. They ignore the limit on enemies alive.
- 40% of titans keep following you for as long as they can find a way to you, about 45 tiles on foot. Any other you outrun, or one that loses your trail, comes back from a nearer portal with the words it had left.
- If no portal near you has room for a titan coming back, the enemies behind it come out first and it waits.

## Lingering by a portal

- Stay within 4 tiles of a portal for 3 s during a wave and it starts letting out extra enemies, on top of the wave's own: about one every 2 s, a titan a quarter of the time where one fits (from wave 5), otherwise a rolled enemy. The 3 s count starts again after each one. It goes on after the wave's own enemies are all out, and the wave ends only when every enemy, extras included, is dead. Nothing comes between waves, or while the most enemies allowed are out, counting runners still to come in.

## Trails

- With 5 or more enemies out or waiting to come back, one left more than 13 tiles behind every player, while they all run away from it, for 1.5 s goes back into the wave, followers included. It comes out again, runners too, through a portal ahead of where you run, with only the words it had left; until one is free, new enemies come out first. Nothing moves while a player stands still or types, or when no portal lies ahead. Ahead means where you run, not where a shot turns you. A trail doesn't start or carry on in the last tile before you stop.
- From wave 3, each enemy of a trail moved ahead sends a runner after you, up to 6 a wave.
- While you run, new enemies come out of the nearest portals ahead of you, picked at random, if any are free; the last tile before you stop still counts as running. Word markers stand in only where no portal is in range at all, as before.

## Sticky

A special move that gets you out of trouble.

- **Charges:** none in waves 1–3, one per wave in 4–6, two in 7–9, and so on: `floor((wave - 1) / 3)`. They refill each wave and don't carry over.
- **When:** with a charge left, 40 HP or less, and at least 3 real enemies within 5 tiles. The popup then flickers in at the side like a failing light: "In a sticky situation?" with **sticky** as keys at the bottom. It goes away when any of these stops being true. Only then can the word be typed.
- **What it does:** you type `sticky`, then a sentence of about 25–35 letters. Finishing it destroys every enemy within 12 tiles of you, and each real one scores as a kill. The typing itself doesn't count towards your speed, accuracy or score.
- **While you type the sentence:** Space is an ordinary key, mistakes need Backspace one letter at a time, and the zone has no effect.
  - Single player: the world stands still, with no time limit.
  - Co-op: only you stop. The others play on, enemies can't hurt, chase or push you, bullets fly past, and you have 12 s. The others see that you are "typing a way out". If time runs out the charge is spent and nothing explodes.
- A titan destroyed this way still releases its five.

## Typed navigation

- Every button is also a word you can type; the mouse and Esc keep working.
- Esc or the button pauses play, and `resume` can be typed on the pause screen. Text fields (name and room code) keep ordinary typing while focused.
- `sticky` works during play, so it is reserved: no word that starts like it is ever picked for a floor tile or an enemy.

## How it fits the code

- `EnemyKind` gains the three kinds, and per-kind behaviour moves out of the `if` in `updateEnemies` into a table.
- `Enemy` gains `projectedBy: string | null`, which is set only on holograms.
- Charges and the sentence live on `Player`; the server decides both, so co-op can't be cheated.
- The jammed Space key lives in the client, because typing does. `Snapshot` already carries the positions it needs.
- `step` gets a rule for who is standing still, used by the single-player freeze.

## Build order

1. Reserved words, and the enemy behaviour table with no change in play
2. Runner and its swarms
3. Jammer: the zone, then holograms
4. Titan
5. Sticky in single player, then co-op

Each step is playable by itself and reviewed before the next.
