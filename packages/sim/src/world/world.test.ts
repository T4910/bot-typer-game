import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import { type GameMap, isWalkable } from "../map";
import { gridMap } from "../test-grid";
import { vec } from "../vec";
import { prefixConflict } from "../words";
import { PENETRATION_TOLERANCE } from "./bodies";
import { submitWord } from "./commands";
import { spawnEnemy } from "./enemies";
import type { GameEvent } from "./events";
import { addPlayer, removePlayer } from "./players";
import { snapshot, typableWords } from "./snapshot";
import { createWorld, drainEvents, type GameMode, type World } from "./state";
import { step } from "./step";

const DT = 1 / CONFIG.tickRate;
const OPEN_ROWS = Array.from({ length: 12 }, () => ".".repeat(12));

function arena(rows: readonly string[] = OPEN_ROWS): GameMap {
	return {
		...gridMap(rows),
		spawns: [vec(5, 5), vec(6, 5)],
		portals: [vec(0, 0), vec(11, 11)],
		slots: [vec(1, 1), vec(5, 1), vec(9, 1), vec(1, 9), vec(9, 9), vec(5, 9)],
	};
}

function quietWorld(mode: GameMode = "single", map = arena()): World {
	const world = createWorld({ seed: 7, mode, map });
	world.wave.nextWaveAt = Number.POSITIVE_INFINITY;
	return world;
}

function run(world: World, seconds: number): GameEvent[] {
	const events: GameEvent[] = [];
	for (let t = 0; t < seconds; t += DT) {
		step(world, DT);
		events.push(...drainEvents(world));
	}
	return events;
}

function submit(
	world: World,
	playerId: string,
	word: { id: string; text: string } | undefined,
	typos = 0,
) {
	if (!word) throw new Error("missing word");
	const seq = (world.players.get(playerId)?.lastSeq ?? 0) + 1;
	return submitWord(world, playerId, {
		seq,
		wordId: word.id,
		text: word.text,
		typos,
	});
}

function deepestOverlap(world: World): number {
	const bodies = [
		...[...world.players.values()]
			.filter((p) => p.state === "alive")
			.map((p) => ({ pos: p.pos, r: CONFIG.player.radius })),
		...[...world.enemies.values()].map((e) => ({
			pos: e.pos,
			r: CONFIG.enemy[e.kind].radius,
		})),
	];
	let deepest = 0;
	for (const [i, a] of bodies.entries()) {
		for (const b of bodies.slice(i + 1)) {
			const gap = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
			deepest = Math.max(deepest, a.r + b.r - gap);
		}
		for (let ty = Math.floor(a.pos.y) - 1; ty <= a.pos.y + 1; ty++) {
			for (let tx = Math.floor(a.pos.x) - 1; tx <= a.pos.x + 1; tx++) {
				if (isWalkable(world.map, tx, ty)) continue;
				const nx = Math.min(Math.max(a.pos.x, tx), tx + 1);
				const ny = Math.min(Math.max(a.pos.y, ty), ty + 1);
				const gap = Math.hypot(a.pos.x - nx, a.pos.y - ny);
				deepest = Math.max(deepest, a.r - gap);
			}
		}
	}
	return deepest;
}

function player0(world: World) {
	const [player] = world.players.values();
	if (!player) throw new Error("no player");
	return player;
}

function downPlayer(world: World, id: string) {
	const player = world.players.get(id);
	if (!player) throw new Error("no player");
	player.hp = 5;
	const enemy = spawnEnemy(
		world,
		"pincer",
		1,
		vec(player.pos.x - 1, player.pos.y),
	);
	while (player.state === "alive") step(world, DT);
	world.enemies.delete(enemy.id);
	drainEvents(world);
}

const sharedTexts = (world: World) => [
	...[...world.enemies.values()].flatMap((e) => e.words.map((w) => w.text)),
	...[...world.players.values()].flatMap((p) =>
		p.reviveWord ? [p.reviveWord.text] : [],
	),
];

function expectPrefixSafeFor(world: World, playerId: string) {
	const player = world.players.get(playerId);
	const visible = [
		...(player?.floorWords.map((w) => w.text) ?? []),
		...sharedTexts(world),
	];
	for (const [i, a] of visible.entries()) {
		for (const b of visible.slice(i + 1))
			expect(prefixConflict(a, b)).toBe(false);
	}
}

describe("world creation", () => {
	it.each<[string, Partial<GameMap>]>([
		["no spawns", { spawns: [] }],
		["no portals", { portals: [] }],
		["a spawn inside a wall", { spawns: [vec(3, 3)] }],
		["no area", { width: 0, height: 0, tiles: new Uint8Array() }],
	])("rejects a map with %s", (_, override) => {
		const rows = [...OPEN_ROWS];
		rows[3] = "...#........";
		const map = { ...arena(rows), ...override };
		expect(() => createWorld({ seed: 1, mode: "single", map })).toThrow(
			/Unplayable map/,
		);
	});
});

describe("players and floor words", () => {
	it("gives each player a prefix-safe word on every slot in reach", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		expect(a.floorWords.map((w) => w.slot)).toEqual(world.map.slots);
		expectPrefixSafeFor(world, "a");
		expectPrefixSafeFor(world, "b");
	});

	it("keeps a late joiner's floor words prefix-safe against existing enemy words", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		for (let i = 0; i < 6; i++) spawnEnemy(world, "pincer", 1, vec(10.5, 10.5));
		addPlayer(world, "late", "Late");
		expectPrefixSafeFor(world, "late");
	});

	it("walks to a typed floor word and replaces that word", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const target = player.floorWords[0];
		expect(submit(world, "p", target)).toEqual({ ok: true, kind: "move" });
		expect(player.floorWords[0]?.slot).toEqual(target?.slot);
		expect(player.floorWords[0]?.id).not.toBe(target?.id);
		run(world, 3);
		expect(player.pos).toEqual(vec(1.5, 1.5));
	});

	it("re-centres on a floor word in the tile the player already stands in", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		player.pos = vec(1.2, 1.5);
		submit(world, "p", player.floorWords[0]);
		run(world, 1);
		expect(player.pos).toEqual(vec(1.5, 1.5));
	});

	it("refuses an unreachable floor word without using it up", () => {
		const rows = [...OPEN_ROWS];
		rows[0] = "...#........";
		rows[1] = "...#........";
		rows[2] = "####........";
		const world = quietWorld("single", arena(rows));
		const player = addPlayer(world, "p", "P");
		const walledOff = player.floorWords[0];
		expect(submit(world, "p", walledOff)).toEqual({
			ok: false,
			reason: "unreachable",
		});
		expect(player.floorWords[0]).toBe(walledOff);
	});

	it("rejects unknown, mismatched, stale and replayed submissions", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const word = player.floorWords[0];
		if (!word) throw new Error("no word");
		expect(
			submitWord(world, "p", {
				seq: 1,
				wordId: word.id,
				text: "nope",
				typos: 0,
			}),
		).toEqual({
			ok: false,
			reason: "unknown-word",
		});
		expect(
			submitWord(world, "p", {
				seq: 1,
				wordId: word.id,
				text: word.text,
				typos: 0,
			}),
		).toEqual({
			ok: false,
			reason: "stale",
		});
		expect(submit(world, "p", word).ok).toBe(true);
		expect(submit(world, "p", word)).toEqual({
			ok: false,
			reason: "unknown-word",
		});
		expect(submit(world, "ghost", word)).toEqual({
			ok: false,
			reason: "not-playing",
		});
	});

	it("measures accuracy by the letters of accepted words against typos within reason", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		submit(world, "p", { id: "nope", text: "nope" }, 9);
		expect(player).toMatchObject({ lettersTyped: 0, typos: 0 });
		const [first, second] = player.floorWords;
		submit(world, "p", first, -5);
		expect(player).toMatchObject({
			lettersTyped: first?.text.length,
			typos: 0,
		});
		submit(world, "p", second, 1e9);
		expect(player.typos).toBe(CONFIG.input.maxTyposPerWord);
	});

	it("caps how fast a player can complete words, refilling over time", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const words = [0, 1, 2].flatMap(
			() => spawnEnemy(world, "pincer", 3, vec(10.5, 10.5)).words,
		);
		const results = words.map((w) => submit(world, "p", w));
		expect(results[0]?.ok).toBe(true);
		expect(results.at(-1)).toEqual({ ok: false, reason: "too-fast" });
		const refused = words[results.findIndex((r) => !r.ok)];
		run(world, CONFIG.input.burstLetters / CONFIG.input.lettersPerSecond);
		expect(submit(world, "p", refused).ok).toBe(true);
		expect(player.lettersTyped).toBeLessThanOrEqual(
			CONFIG.input.burstLetters * 2 + (refused?.text.length ?? 0),
		);
	});

	it("regenerates only after going unhurt for a while", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		player.hp = 50;
		player.lastHurtAt = 0;
		run(world, CONFIG.player.regenDelay - 0.5);
		expect(player.hp).toBe(50);
		run(world, 1.5);
		expect(player.hp).toBeGreaterThan(50);
	});
});

describe("shooting enemies", () => {
	it("takes three words to kill, awarding score and a kill", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const enemy = spawnEnemy(world, "pincer", 1, vec(10.5, 10.5));
		const [first, second, third] = enemy.words;
		expect(submit(world, "p", first)).toEqual({ ok: true, kind: "shot" });
		expect(submit(world, "p", second)).toEqual({ ok: true, kind: "shot" });
		expect(submit(world, "p", third)).toEqual({ ok: true, kind: "kill" });
		expect(world.enemies.size).toBe(0);
		expect(player.kills).toBe(1);
		expect(player.score).toBeGreaterThan(0);
		const types = drainEvents(world).map((e) => e.type);
		expect(types.filter((t) => t === "shot")).toHaveLength(3);
		expect(types).toContain("enemyDied");
	});

	it("keeps enemy words prefix-safe against every player's floor words", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		for (let i = 0; i < 5; i++) spawnEnemy(world, "pincer", 2, vec(10.5, 10.5));
		expectPrefixSafeFor(world, "a");
		expectPrefixSafeFor(world, "b");
	});

	it("gives a shared enemy word to whoever finishes first", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		const word = spawnEnemy(world, "pincer", 1, vec(10.5, 10.5)).words[0];
		expect(submit(world, "a", word).ok).toBe(true);
		expect(submit(world, "b", word)).toEqual({
			ok: false,
			reason: "unknown-word",
		});
	});

	it("stuns and knocks an enemy back when hit", () => {
		const world = quietWorld();
		addPlayer(world, "p", "P");
		const enemy = spawnEnemy(world, "pincer", 1, vec(8.5, 5.5));
		submit(world, "p", enemy.words[0]);
		expect(enemy.pos.x).toBeCloseTo(8.5 + CONFIG.enemy.knockback);
		expect(snapshot(world, "p").enemies[0]?.stunned).toBe(true);
	});

	it("scales score with typing accuracy", () => {
		const scoreFor = (wrong: number) => {
			const world = quietWorld();
			const player = addPlayer(world, "p", "P");
			const word = spawnEnemy(world, "pincer", 1, vec(10.5, 10.5)).words[0];
			submit(world, "p", word, wrong);
			return player.score;
		};
		expect(scoreFor(0)).toBeGreaterThan(scoreFor(5));
	});
});

describe("pincer enemies", () => {
	it("chase the player and claw after a windup", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		spawnEnemy(world, "pincer", 1, vec(0.5, 5.5));
		const events = run(world, 6);
		expect(events.some((e) => e.type === "clawStart")).toBe(true);
		expect(events.find((e) => e.type === "playerHit")).toMatchObject({
			source: "claw",
			damage: CONFIG.enemy.pincer.damage,
		});
		expect(player.hp).toBeLessThan(CONFIG.player.maxHp);
	});

	it("route around walls instead of through them", () => {
		const rows = [...OPEN_ROWS];
		for (let y = 2; y < 10; y++) rows[y] = `...#${".".repeat(8)}`;
		const world = quietWorld("single", arena(rows));
		addPlayer(world, "p", "P");
		const enemy = spawnEnemy(world, "pincer", 1, vec(0.5, 5.5));
		for (let i = 0; i < 300; i++) {
			step(world, DT);
			expect(deepestOverlap(world)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
		}
		expect(enemy.pos.x).toBeGreaterThan(4);
	});

	it.each([
		["in the open", OPEN_ROWS, vec(5, 5)],
		[
			"against a wall",
			[...OPEN_ROWS.slice(0, 6), "#".repeat(12), ...OPEN_ROWS.slice(7)],
			vec(5, 5),
		],
	])(
		"keep every body clear of each other and walls on every tick (%s)",
		(_, rows, at) => {
			const world = quietWorld("single", { ...arena(rows), spawns: [at] });
			addPlayer(world, "p", "P").hp = Number.POSITIVE_INFINITY;
			for (let i = 0; i < 6; i++)
				spawnEnemy(world, "pincer", 1, vec(at.x + 0.5, at.y + 0.5));
			for (let i = 0; i < 8 * CONFIG.tickRate; i++) {
				step(world, DT);
				expect(deepestOverlap(world)).toBeLessThanOrEqual(
					PENETRATION_TOLERANCE,
				);
			}
		},
	);

	it("settles two players pinned against a wall", () => {
		const rows = [...OPEN_ROWS];
		rows[3] = ".#..........";
		const world = quietWorld("coop", arena(rows));
		addPlayer(world, "a", "A").pos = vec(2.2, 3.5);
		addPlayer(world, "b", "B").pos = vec(2.95, 3.5);
		step(world, DT);
		expect(deepestOverlap(world)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
	});

	function expectClearCache(world: World) {
		const radiusOf = (key: string) =>
			key.startsWith("player:")
				? CONFIG.player.radius
				: CONFIG.enemy[world.enemies.get(key.slice(6))?.kind ?? "pincer"]
						.radius;
		const cached = [...world.clearPositions.entries()];
		for (const [i, [keyA, a]] of cached.entries()) {
			for (const [keyB, b] of cached.slice(i + 1)) {
				const gap = Math.hypot(a.x - b.x, a.y - b.y);
				expect(radiusOf(keyA) + radiusOf(keyB) - gap).toBeLessThanOrEqual(
					PENETRATION_TOLERANCE,
				);
			}
		}
	}

	function corridorWorld() {
		const rows = Array.from({ length: 12 }, () => "#####.#####");
		const map = {
			...gridMap(rows),
			spawns: [vec(5, 10), vec(5, 5)],
			portals: [vec(5, 0)],
			slots: [vec(5, 0), vec(5, 11)],
		};
		const world = quietWorld("coop", map);
		addPlayer(world, "a", "A").hp = Number.POSITIVE_INFINITY;
		for (let i = 0; i < 10; i++) {
			spawnEnemy(world, "pincer", 1, vec(5.5, 2 + i * 0.84)).stunnedUntil =
				Number.POSITIVE_INFINITY;
		}
		step(world, DT);
		return world;
	}

	it("finds room for a player who joins inside a packed corridor", () => {
		const world = corridorWorld();
		expect(deepestOverlap(world)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
		addPlayer(world, "b", "B").hp = Number.POSITIVE_INFINITY;
		for (let i = 0; i < 30; i++) {
			step(world, DT);
			expect(deepestOverlap(world)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
			expectClearCache(world);
		}
	});

	it("re-plans a walking player's route after the crowd relocates them", () => {
		const rows = [
			"###...#####",
			...Array.from({ length: 11 }, () => "###.#.#####"),
		];
		const map = {
			...gridMap(rows),
			spawns: [vec(5, 11), vec(5, 5)],
			portals: [vec(5, 0)],
			slots: [vec(5, 10), vec(3, 11)],
		};
		const world = quietWorld("coop", map);
		addPlayer(world, "a", "A").hp = Number.POSITIVE_INFINITY;
		const crowd = [
			...Array.from({ length: 13 }, (_, i) => vec(5.5, 0.5 + i * 0.84)),
			vec(3.5, 0.5),
			vec(4.5, 0.5),
		];
		for (const at of crowd) {
			spawnEnemy(world, "pincer", 1, at).stunnedUntil =
				Number.POSITIVE_INFINITY;
		}
		step(world, DT);
		const b = addPlayer(world, "b", "B");
		b.hp = Number.POSITIVE_INFINITY;
		const target = b.floorWords.find((w) => w.slot.x === 5 && w.slot.y === 10);
		expect(submit(world, "b", target).ok).toBe(true);
		step(world, DT);
		expect(Math.floor(b.pos.x)).toBe(3);
		world.enemies.clear();
		for (let i = 0; i < 20 * CONFIG.tickRate; i++) {
			step(world, DT);
			expect(deepestOverlap(world)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
		}
		expect(b.path).toEqual([]);
		expect(b.pos).toEqual(vec(5.5, 10.5));
	});

	it("finds room for a player revived inside a crowd", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		const b = addPlayer(world, "b", "B");
		downPlayer(world, "a");
		for (let i = 0; i < 4; i++) {
			const angle = (i * Math.PI) / 2;
			spawnEnemy(
				world,
				"pincer",
				1,
				vec(a.pos.x + Math.cos(angle) * 0.5, a.pos.y + Math.sin(angle) * 0.5),
			).stunnedUntil = Number.POSITIVE_INFINITY;
		}
		step(world, DT);
		b.pos = vec(a.pos.x + 2, a.pos.y);
		step(world, DT);
		expect(submit(world, "b", a.reviveWord ?? undefined).ok).toBe(true);
		for (let i = 0; i < 30; i++) {
			step(world, DT);
			expect(deepestOverlap(world)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
			expectClearCache(world);
		}
	});

	it("keeps four moving co-op players and the horde clear on a generated map", () => {
		const world = createWorld({ seed: 11, mode: "coop" });
		const ids = ["a", "b", "c", "d"];
		for (const id of ids)
			addPlayer(world, id, id).hp = Number.POSITIVE_INFINITY;
		for (let tick = 0; tick < 1500; tick++) {
			step(world, DT);
			if (tick % 30 === 0) {
				ids.forEach((id, i) => {
					const words = world.players.get(id)?.floorWords ?? [];
					submit(world, id, words[(tick / 30 + i * 7) % words.length]);
				});
			}
			expect(deepestOverlap(world)).toBeLessThanOrEqual(PENETRATION_TOLERANCE);
			expectClearCache(world);
		}
		expect(world.enemies.size).toBeGreaterThan(4);
	});
});

describe("gunner enemies", () => {
	it("aim for a second, then fire a bullet that hurts a player who stays put", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		spawnEnemy(world, "gunner", 1, vec(0.5, 5.5));
		const events = run(world, 3);
		const aim = events.findIndex((e) => e.type === "aimStart");
		const fired = events.findIndex((e) => e.type === "fired");
		expect(aim).toBeGreaterThanOrEqual(0);
		expect(fired).toBeGreaterThan(aim);
		expect(events).toContainEqual(
			expect.objectContaining({ type: "bulletEnded", hitPlayerId: "p" }),
		);
		expect(player.hp).toBe(CONFIG.player.maxHp - CONFIG.bullet.damage);
	});

	it("can be dodged by moving after the aim starts", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		spawnEnemy(world, "gunner", 1, vec(0.5, 5.5));
		while (!drainEvents(world).some((e) => e.type === "aimStart"))
			step(world, DT);
		submit(
			world,
			"p",
			player.floorWords.find((w) => w.slot.y === 9),
		);
		run(world, 3);
		expect(player.hp).toBe(CONFIG.player.maxHp);
	});

	it("cannot shoot through cover", () => {
		const rows = [...OPEN_ROWS];
		rows[5] = `...#${".".repeat(8)}`;
		const world = quietWorld("single", arena(rows));
		const player = addPlayer(world, "p", "P");
		const gunner = spawnEnemy(world, "gunner", 1, vec(0.5, 5.5));
		gunner.attack = { phase: "aiming", until: 0, aimAt: vec(5.5, 5.5) };
		const events = run(world, 2);
		expect(events).toContainEqual(
			expect.objectContaining({ type: "bulletEnded", hitPlayerId: null }),
		);
		expect(player.hp).toBe(CONFIG.player.maxHp);
	});

	it("lets cover win when a bullet would clip a player just behind it", () => {
		const rows = [...OPEN_ROWS];
		rows[2] = "..#.........";
		const world = quietWorld("single", arena(rows));
		const player = addPlayer(world, "p", "P");
		player.pos = vec(1.89, 1.626);
		const speed = CONFIG.bullet.speed / Math.SQRT2;
		world.bullets.set("b", {
			id: "b",
			ownerId: "e",
			pos: vec(1.99, 2.14),
			velocity: vec(speed, -speed),
			expiresAt: 10,
		});
		const events = run(world, DT);
		expect(player.hp).toBe(CONFIG.player.maxHp);
		const ended = events.find((e) => e.type === "bulletEnded");
		expect(ended).toMatchObject({ hitPlayerId: null });
		expect(ended?.type === "bulletEnded" && ended.pos.x).toBeCloseTo(2);
	});

	it("never fire after being killed mid-aim", () => {
		const world = quietWorld();
		addPlayer(world, "p", "P");
		const gunner = spawnEnemy(world, "gunner", 1, vec(0.5, 5.5));
		gunner.attack = {
			phase: "aiming",
			until: world.time + 0.5,
			aimAt: vec(5.5, 5.5),
		};
		for (const word of [...gunner.words]) submit(world, "p", word);
		expect(run(world, 2).some((e) => e.type === "fired")).toBe(false);
	});

	it("lose their aim when shot", () => {
		const world = quietWorld();
		addPlayer(world, "p", "P");
		const gunner = spawnEnemy(world, "gunner", 1, vec(0.5, 5.5));
		gunner.attack = { phase: "aiming", until: 10, aimAt: vec(5.5, 5.5) };
		submit(world, "p", gunner.words[0]);
		expect(gunner.attack.phase).toBe("cooldown");
	});
});

describe("downed, revive, leaving and game over", () => {
	it("ends a single-player game when the player goes down", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		player.hp = 5;
		spawnEnemy(world, "pincer", 1, vec(6.5, 5.5));
		const events = run(world, 3);
		expect(player.state).toBe("downed");
		expect(player.reviveWord).toBeNull();
		expect(world.phase).toBe("over");
		expect(events.at(-1)).toEqual({ type: "gameOver" });
	});

	it("lets a nearby teammate revive a downed player with a long word", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		const revive = a.reviveWord;
		expect(revive?.text.length).toBeGreaterThanOrEqual(10);
		expect(typableWords(snapshot(world, "b"), "b")).toContainEqual(revive);
		expect(submit(world, "b", revive ?? undefined)).toEqual({
			ok: true,
			kind: "revive",
		});
		expect(a.state).toBe("alive");
		expect(a.hp).toBe(CONFIG.player.reviveHp);
		expect(world.phase).toBe("playing");
	});

	it("refuses a revive from out of range without spending the reviver's budget", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		const b = addPlayer(world, "b", "B");
		downPlayer(world, "a");
		b.pos = vec(10.5, 10.5);
		const budget = b.letterBudget;
		expect(typableWords(snapshot(world, "b"), "b")).not.toContainEqual(
			a.reviveWord,
		);
		expect(submit(world, "b", a.reviveWord ?? undefined)).toEqual({
			ok: false,
			reason: "out-of-range",
		});
		expect(b.letterBudget).toBe(budget);
	});

	it("ends a co-op game only when everyone is down", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		expect(world.phase).toBe("playing");
		downPlayer(world, "b");
		step(world, DT);
		expect(world.phase).toBe("over");
	});

	it("ends the game when the last standing teammate leaves", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		removePlayer(world, "b");
		expect(world.phase).toBe("over");
		expect(drainEvents(world).at(-1)).toEqual({ type: "gameOver" });
	});

	it("idles safely with no players: no waves, no game over", () => {
		const world = createWorld({ seed: 1, mode: "coop", map: arena() });
		addPlayer(world, "a", "A");
		removePlayer(world, "a");
		const events = run(world, CONFIG.wave.firstWaveDelay + 5);
		expect(events).toEqual([]);
		expect(world.phase).toBe("playing");
		expect(world.enemies.size).toBe(0);
	});
});

describe("waves", () => {
	it("starts after a delay, spawns the wave, and starts the next once cleared", () => {
		const world = createWorld({ seed: 3, mode: "single", map: arena() });
		addPlayer(world, "p", "P");
		expect(run(world, CONFIG.wave.firstWaveDelay + 0.1)).toContainEqual({
			type: "waveStarted",
			wave: 1,
		});
		const cleared: GameEvent[] = [];
		for (let i = 0; i < 40 * CONFIG.tickRate && cleared.length === 0; i++) {
			step(world, DT);
			for (const enemy of [...world.enemies.values()]) {
				for (const word of [...enemy.words]) submit(world, "p", word);
			}
			cleared.push(
				...drainEvents(world).filter((e) => e.type === "waveCleared"),
			);
		}
		expect(cleared).toEqual([{ type: "waveCleared", wave: 1 }]);
		expect(run(world, CONFIG.wave.breakTime + 0.1)).toContainEqual({
			type: "waveStarted",
			wave: 2,
		});
	});
});

describe("the endless city", () => {
	/** Keeps typing the floor word farthest to the east. */
	function runEast(world: World, seconds: number, onTick = () => {}) {
		const player = addPlayer(world, "p", "P");
		player.hp = Number.POSITIVE_INFINITY;
		for (let t = 0; t < seconds; t += DT) {
			if (player.path.length === 0) {
				const [east] = [...player.floorWords].sort(
					(a, b) => b.slot.x - a.slot.x,
				);
				submit(world, "p", east);
			}
			step(world, DT);
			onTick();
		}
		return player;
	}

	it("never runs out of map or of words to walk to", () => {
		const world = createWorld({ seed: 4, mode: "single" });
		world.wave.nextWaveAt = Number.POSITIVE_INFINITY;
		const { reach, keepReach } = CONFIG.floorWords;
		const player = runEast(world, 60, () => {
			const { pos, floorWords } = player0(world);
			const { origin, width } = world.map;
			expect(origin.x + width - pos.x).toBeGreaterThan(reach);
			expect(floorWords.length).toBeGreaterThan(10);
			for (const { slot } of floorWords) {
				const away = Math.hypot(slot.x + 0.5 - pos.x, slot.y + 0.5 - pos.y);
				expect(away).toBeLessThanOrEqual(keepReach);
			}
		});
		expect(player.pos.x).toBeGreaterThan(100);
		expectPrefixSafeFor(world, "p");
	});

	it("keeps a word on its slot for as long as it stays in reach", () => {
		const world = createWorld({ seed: 4, mode: "single" });
		const player = addPlayer(world, "p", "P");
		const before = [...player.floorWords];
		player.pos.x += 3;
		step(world, DT);
		const kept = before.filter((w) => player.floorWords.includes(w));
		expect(kept.length).toBeGreaterThan(before.length / 2);
		expect(player.floorWords.length).toBeGreaterThan(kept.length);
	});

	it("brings outrun enemies back through nearer portals without losing any", () => {
		const world = createWorld({ seed: 4, mode: "single" });
		const { recallDistance } = CONFIG.enemy;
		let started = 0;
		let recalled = 0;
		let alive = 0;
		runEast(world, 60, () => {
			const { pos } = player0(world);
			for (const enemy of world.enemies.values()) {
				const away = Math.hypot(enemy.pos.x - pos.x, enemy.pos.y - pos.y);
				expect(away).toBeLessThanOrEqual(recallDistance);
			}
			for (const event of drainEvents(world)) {
				if (event.type === "waveStarted")
					started = world.enemies.size + world.wave.remaining;
				if (event.type === "enemySpawned") alive++;
			}
			recalled += alive - world.enemies.size;
			alive = world.enemies.size;
			expect(world.enemies.size + world.wave.remaining).toBe(started);
		});
		expect(recalled).toBeGreaterThan(0);
	});

	it.each([
		["too far away", vec(59, 59)],
		["right beside the player", vec(7, 5)],
	])("spawns on a word slot when the only portal is %s", (_, portal) => {
		const open = gridMap(Array.from({ length: 60 }, () => ".".repeat(60)));
		const map = {
			...open,
			spawns: [vec(5, 5)],
			portals: [portal],
			slots: [vec(5, 8), vec(5, 20)],
		};
		const world = createWorld({ seed: 4, mode: "single", map });
		addPlayer(world, "p", "P");
		const spawned = run(world, CONFIG.wave.firstWaveDelay + 0.1).find(
			(e) => e.type === "enemySpawned",
		);
		expect(spawned).toMatchObject({ pos: vec(5.5, 20.5) });
	});

	it("holds still in co-op", () => {
		const world = createWorld({ seed: 4, mode: "coop" });
		const { map } = world;
		const player = addPlayer(world, "p", "P");
		player.pos = vec(map.origin.x + map.width - 1, 0.5);
		step(world, DT);
		expect(world.map).toBe(map);
	});
});

describe("determinism and snapshots", () => {
	it("replays identically through joins, departures, revives and contested words", () => {
		const play = () => {
			const world = createWorld({ seed: 99, mode: "coop" });
			addPlayer(world, "a", "A");
			addPlayer(world, "b", "B");
			const log: string[] = [];
			for (let i = 0; i < 900; i++) {
				step(world, DT);
				if (i === 200) addPlayer(world, "c", "C");
				if (i === 600) removePlayer(world, "b");
				const a = world.players.get("a");
				if (i === 300 && a) {
					a.hp = 1;
					spawnEnemy(world, "pincer", 1, vec(a.pos.x + 0.8, a.pos.y));
				}
				if (a?.state === "downed") {
					const reviver = world.players.get("c");
					if (reviver) reviver.pos = vec(a.pos.x, a.pos.y + 1);
				}
				const word = [...world.enemies.values()][0]?.words[0];
				if (i % 30 === 0 && word) {
					for (const id of ["a", "b", "c"]) {
						const r = world.players.has(id) ? submit(world, id, word) : null;
						log.push(`${i}:${id}:${JSON.stringify(r)}`);
					}
				}
				for (const p of world.players.values()) {
					const revive = p.reviveWord;
					if (revive)
						for (const id of ["a", "b", "c"]) submit(world, id, revive);
				}
				log.push(...drainEvents(world).map((e) => JSON.stringify(e)));
			}
			return { log, view: snapshot(world, "a") };
		};
		const first = play();
		const happened = (type: string) =>
			first.log.some((line) => line.includes(`"type":"${type}"`));
		expect(happened("playerDowned")).toBe(true);
		expect(happened("playerRevived")).toBe(true);
		expect(
			first.log.some((line) => line.includes('"reason":"unknown-word"')),
		).toBe(true);
		expect(first).toEqual(play());
	});

	it("only shows a player their own floor words", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		const b = addPlayer(world, "b", "B");
		const view = snapshot(world, "a");
		expect(view.floor.words.map((w) => w.id)).toEqual(
			a.floorWords.map((w) => w.id),
		);
		const bIds = new Set(b.floorWords.map((w) => w.id));
		expect(typableWords(view, "a").some((w) => bIds.has(w.id))).toBe(false);
	});

	it("offers no words to a downed player", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		expect(typableWords(snapshot(world, "a"), "a")).toEqual([]);
	});
});
