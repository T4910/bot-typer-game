# Bot Typer — Design

A 3D browser typing-shooter. You control a low-poly robot by typing: floor words move you, enemy words shoot enemies. Single player and online co-op.

## Core loop

- The map is a grid. Floor words sit on a sparse subset of grid intersections. Typing a floor word walks your bot there.
- Enemy robots walk toward you and damage you on contact. Pincer and gun enemies have **3 words** floating above their heads; each completed word fires a visible shot and removes ⅓ of the health. Words can be typed in any order.
- From wave 3, tiny fast **runners** come in swarms from several sides. Each has one floor-length word, and wears out after one to four bites, usually one.
- From wave 3, at least 2 **jammers** a wave (more every other wave), usually one at a time but now and then two together, each bringing a swarm of real runners in at the edge of its ring. A jammer stops a few tiles away and projects a ring in which nothing clears the typed letters all at once. It also sends hologram runners with misspelt words, which can't hurt you and score nothing.
- From wave 5, at least 2 **titans** a wave, one more every other wave, spread through it: 5 long words, a gun from afar and a body slam up close. When it dies it breaks open and lets out four pincers and a gunner.
- From wave 4, a hurt and surrounded player can type `sticky`, then a sentence, to destroy every enemy around them. A few charges come with each wave.
- Gun enemies keep their distance and shoot. Bullets cannot be typed — you dodge by moving (typing a floor word) or by putting cover between you and them.

## Typing & targeting

- There is **no input box**. Typed characters render directly on the word labels in the world.
- Typing highlights every word matching the current prefix (green typed prefix shown on each candidate).
- **Lock-on** happens when only one active word still matches the prefix; remaining input goes to that word only.
- A word fires the moment the typed buffer exactly equals it — no Enter.
- **Errors:** wrong characters are kept, inserted into the label in **red with an underline** (e.g. target `water`, typed `watttaer` → `wat` green, `ttaer` red/underlined). The word cannot complete until the wrong part is erased with Backspace, or everything is cleared with Space. A "Space clears" reminder shows while there are wrong letters.
  - Wrong char before lock-on: shown red on all candidates still matching; nothing locks.
  - First char matching no word: key ignored, small red flash on your bot, not kept.
  - Target dies or a teammate completes it first: your buffer clears.
- The locked word grows and is drawn in front of every other label, with a red glow while it has wrong letters.
- **Keys:** Space clears the buffer and the lock (no word has a space); Backspace deletes one char; Ctrl/Alt+Backspace also clears the buffer; neither works inside a jammer's ring or in a sticky sentence, where Space is a letter; Esc, or the button under the score, pauses at once and keeps what was typed (in multiplayer it opens a menu with a button that pauses for the whole team); Tab toggles camera. Words are letters only, so digits/F-keys stay free.
- **Menus are typed too:** every button can be typed by the same rules or clicked. Its word is drawn as keycaps, except in the co-op lobby, where it is underlined in a plain label; the words on one screen all start with different letters. `name` and `code` move into the lobby's text fields, and Esc leaves them. In co-op's menu, `pause` pauses for everyone and `resume` resumes for everyone. During play only Esc and the button pause.
- Typing accuracy feeds score (no damage penalty).

## Word generation

- Source: open-licence English top-10k frequency list (e.g. `google-10000-english` / SCOWL-35), letters only, lowercase, profanity-filtered. Shipped as JSON in `packages/sim`.
- Pools: floor words 3–5 letters; enemy tier 1: 4–6, tier 2: 6–9, tier 3: 9+; revive words: 10+.
- Rules, enforced over **all active words in the world** (not just visible):
  1. No active word is a prefix of another (blocks `cat` / `catastrophe`).
  2. Prefer first letters not already used by words near the player.
  3. Floor and enemy pools are separate, except that runners take floor-length words.
  4. Co-op: checked per player against that player's floor words + all shared enemy/revive words.
  5. No word starts like `pause` or `sticky`, which are kept for typed commands.
- A used floor word is replaced with a new word.

## Movement & combat

- Grid A* pathfinding around obstacles. You can keep typing/shooting while walking; a new move command replaces the current one.
- Simulation is **kinematic** (no physics engine in game logic): capsule colliders, separation steering so robots never clip through each other or walls, point-vs-capsule bullet checks. Deterministic and identical on client and server.
- Hits look physical through animation: hit-react clip, hit-stop, knockback tween, sparks, screen shake.
- **Rapier runs client-side only**, for cosmetic effects (death debris, casings).
- Your bot auto-faces whatever it shoots; no mouse aiming.

### Gun enemies

- ~1 s red **aim laser** telegraph, locked at your position when it starts (no tracking during windup).
- Slow, glowing bolts (~6 cells/s). Walls/cover block bullets and aim lines; enemies don't.
- Keep distance; ~3 s cooldown.

### Numbers (initial balance)

- Player: 100 HP. Claw: 10 dmg. Bullet: 15 dmg. Slow HP regen after a few seconds without damage.

## Map

- A street-level city built from seeded 32×32-cell blocks (`packages/sim/src/city`). The same seed and block coordinates always give the same block, so blocks can be dropped and rebuilt freely.
- Every block edge is the middle of a road and is never blocked, so any block joins any other and no floor is walled off. Inside the roads are four 12×12 districts: tower, plaza, park or yard.
- **Spacious:** about 10% of cells are blocked.
- **Single player is endless.** The sim holds a 5×5-block window that moves with the bot. Coordinates stay global; only the window changes.
- **Co-op is bounded.** It is a fixed 2×2-block square (64×64 cells) of the same city, closed off by barriers just outside its edge. The city carries on past them as scenery, without portals or word markers.
- Floor words sit on about one cell in every 4×4. A player has words on the slots within 14 cells, and keeps a word until it is 17 cells behind. In the endless city at least 4 words are within an 8-cell walk of any floor cell, in different directions; near the edge of the co-op map there can be as few as 1.
- Enemies come out of one of the 3 nearest portals that are 9 to 25 cells away; while players run, of the 3 nearest ahead of them, if any. An enemy more than 27 cells from every player goes back into the wave and comes out as the same kind and tier, before any new enemy, through the nearby portal most nearly in front of a player; runners rejoin their swarm instead. 40% of jammers and titans keep following for as long as they can find a way to a player, about 45 cells on foot; one that loses the trail goes back into the wave like the rest. In co-op, while any player types a sticky sentence, followers wait instead of going back. With 5 or more enemies out or waiting to come back, one left more than 13 cells behind every player for 1.5 s while they run away from it goes back too, followers included, so a long trail comes out ahead instead, through a portal ahead of where the players run, with new enemies going first until one is free; nothing moves while the players stand still or type, or when no portal lies ahead. From wave 3, each enemy of a trail sent back brings a runner after the players, up to 6 a wave. Any enemy sent back keeps only the words it had left. A titan with no portal roomy enough lets the enemies behind it go first. A player who stays within 4 cells of a portal for 3 s during a wave draws extra enemies out of it, on top of the wave, about one every two seconds after that, a titan a quarter of the time where one fits; this goes on after the wave's own enemies are all out, and the wave still ends only when every enemy is dead.

## Camera

- Three views, **Tab** cycles:
  - **Isometric** (default): orthographic follow camera, classic iso angle (~35° pitch, 45° yaw). Matches the art references.
  - Angled top-down follow camera (~55°, slight perspective).
  - Third-person chase camera. Off-screen enemies get screen-edge arrows showing their words.
- Labels are HTML elements placed over the canvas each frame, so they stay the same size on screen.

## Modes

### Single player

- Endless waves, escalating enemy tiers and gun-enemy ratio.
- Wave _n_ has 1 + 2 × _n_ enemies, so wave 1 has 3. A swarm of runners counts as one, and may briefly take the crowd over its limit. Enemies come 4.1 s apart in wave 1, and 0.4 s closer together each wave down to 0.5 s.
- Each enemy word scores 10 per letter, and a kill adds 50 × the enemy's tier. Both are multiplied by 0.5 + accuracy. Live WPM.
- Accuracy is the letters of accepted words against typos. Only the browser sees typos, so co-op takes them on trust; every other part of the score is checked by the server.
- Lose at 0 HP → results screen (WPM, accuracy, wave reached).
- Campaign / handcrafted levels: later.

### Co-op multiplayer

- 1–4 players. Join via 6-letter room code or Quick Play matchmaking. Each run gets a random seed.
- Each player has **their own floor words** (only they see them; only they move themselves).
- **Enemy words are shared**; first player to complete gets the kill.
- Enemies target the nearest living player. Enemy count scales with player count.
- Each teammate's name floats over them, and an arrow at the edge of the screen points to them when they're out of view.
- At 0 HP you're **downed**: a teammate who comes close enough (`CONFIG.player.reviveRange`) sees a revive word (10+ letters) over you and types it to revive. Further away they are asked to come closer. The range is wide enough to reach you from a floor word wherever you fall, counting the one you may be lying on. Game over when everyone is down.
- Drop-in: a room starts playing as soon as it exists, and others can join mid-run. After a game over anyone can start the next run, and so does anyone who joins.
- If your connection drops, the game reconnects by itself and your place is kept for 30 s. The game waits while nobody in the room is connected.
- Anyone can pause the game for the whole team from the menu, and anyone can resume it for everyone with the button or Esc. Everyone sees who paused.
- PvP: possible later; keep the protocol general.

## Architecture

- **Server-authoritative.** One pure TypeScript simulation (`packages/sim`) runs in the browser for single player and on the server for multiplayer.
- Clients send **completed-word events** (not keystrokes); the client shows the shot immediately and the server confirms the kill.
- **State:** simulation entities live in plain mutable TS (or `koota`), read in `useFrame` via refs — never via React re-renders. **Zustand** for UI/meta state (menus, HUD, score, settings, lobby). No Effect.ts on the client.
- **Server:** Node + Colyseus (rooms, matchmaking, state sync, reconnection).

### Co-op protocol (`packages/protocol`)

- The server steps the sim at 30 Hz and sends each player their own snapshot at 15 Hz with the events since the last one. Floor words are left out unless they changed.
- The client says `ready` when it is listening, after joining and after every reconnection. The server answers `start` with the full state, and sends `start` again when a new run begins.
- The client plays snapshots back about 0.1 s behind the newest, which hides uneven arrival. It hides a typed word and draws its shot at once. If the server rejects the word, it comes back.
- The client uses `VITE_SERVER_URL`, or port 2567 on the page's own host. The server reads `PORT`.

`pnpm dev` runs the client and server together.

### Repo layout (pnpm workspace)

```
packages/sim     pure TS: typing/lock-on, word gen, map gen, pathfinding, AI, combat (no three.js, no DOM)
packages/protocol   co-op messages, room codes and input checks, shared by client and server
apps/client      Vite + React + R3F + drei + Zustand (+ Rapier for cosmetics)
apps/server      Colyseus
assets/src       Blender Python build scripts
assets/*.blend   editable sources
apps/client/public/models   exported .glb
docs/            this file
```

Tooling: TypeScript strict, Vitest (sim), Biome.

## Assets

- Built with **headless Blender Python scripts** (re-runnable), exported to `.glb`; `.blend` kept for manual edits.
- Hard-surface **rigid-part rigs** (each part follows one bone, no weight painting).
- References live in `assets/refs/` (gitignored — third-party files, inspiration only, never shipped).
- **Robots:** low-poly hard-surface spider bots — faceted dome heads, chunky angular pincer legs, drill arms (`refs/robots/`, incl. `LowPoly_SpiderBot_Rzenn.blend`); boxy bot with a glowing screen face.
- **Environment:** a stylized low-poly **city at street level**, daylit and slightly cool rather than warm, with short towers "for now". A tower fades to 8% only while a bot in view (yours, a teammate or an enemy) is behind it, and every other tower stays solid; plinths never fade, so blocked cells still show. The pieces are in `models/env/city_kit.glb`.
- Exact palette, player bot design and which robot is which enemy are being iterated in the separate assets thread.
- Clips:
  - Player: idle, walk, fire (separate aim node), hit, death.
  - Pincer enemy: idle, walk, claw attack, hit, death.
  - Gun enemy: idle, walk, aim/fire, hit, death.
  - Runner: idle, walk, bite, hit, death.
  - Jammer: idle, walk, hit, death.
- Each model gets a `/models` review page (orbit controls, clip picker) and needs **your approval** before it goes into the game. Nothing is modelled until the user sends inspiration references.

## Audio (v1)

Procedural sound effects: key click, error click, shot, hit, enemy death, gun-enemy aim warning and fire, wave start, wave cleared, downed, revived. The menu and the pause screen have a sound switch, and the browser remembers it. Music later.

## Work order

1. Assets: install Blender → player bot → review → pincer enemy → review → gun enemy → review (blocked on references).
2. In parallel: `packages/sim` — typing/lock-on, word gen + prefix rules, map gen, pathfinding, enemy AI. Tested.
3. Single-player client: R3F scene, both cameras, labels, shooting loop, HUD, results.
4. Multiplayer: Colyseus rooms, completed-word events, server-confirmed kills, reconnection.
5. Polish: Rapier debris, audio, balance.

## Deployment

`render.yaml` describes two services on Render's free plan:

- **`bot-typer`** is a static site on a CDN. It never sleeps, and single player needs nothing else.
- **`bot-typer-server`** runs co-op. It sleeps after 15 minutes without players and takes about a minute to wake. Opening the co-op lobby starts waking it, and joining waits up to two minutes for it.

Both deploy from `main` once the checks in `.github/workflows/checks.yml` pass. A deploy restarts the server and ends every co-op game, so it only deploys when the server or the shared packages change.
