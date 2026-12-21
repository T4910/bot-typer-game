import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import { gridMap } from "../test-grid";
import { vec } from "../vec";
import { PENETRATION_TOLERANCE } from "./bodies";
import { spawnEnemy } from "./enemies";
import { addPlayer } from "./players";
import { createWorld, type World } from "./state";
import { step } from "./step";
import {
	arena,
	DT,
	deepestOverlap,
	downPlayer,
	OPEN_ROWS,
	quietWorld,
	run,
	submit,
} from "./test-world";

describe("pincer enemies", () => {
	it("chase the player and claw after a windup", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		spawnEnemy(world, "pincer", 1, vec(0.5, 5.5));
		const events = run(world, 6);
		expect(events.some((e) => e.type === "strikeStart")).toBe(true);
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
