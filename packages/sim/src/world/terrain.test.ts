import { describe, expect, it } from "vitest";
import { CHUNK } from "../city";
import { CONFIG } from "../config";
import { gridMap } from "../test-grid";
import { vec } from "../vec";
import { spawnEnemy } from "./enemies";
import { addPlayer } from "./players";
import { createWorld, drainEvents, type World } from "./state";
import { step } from "./step";
import { DT, expectPrefixSafeFor, player0, run, submit } from "./test-world";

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

	it("keeps a far follower where it is when the player crosses into the next chunk", () => {
		const world = createWorld({ seed: 4, mode: "single" });
		world.wave.nextWaveAt = Number.POSITIVE_INFINITY;
		const player = addPlayer(world, "p", "P");
		const behind = CONFIG.enemy.chaseWalk - 5;
		const titan = spawnEnemy(world, "titan", 3, vec(31.5 - behind, 0.5), {
			follows: true,
		});
		titan.stunnedUntil = Number.POSITIVE_INFINITY;
		player.pos = vec(31.5, 0.5);
		step(world, DT);
		const before = { ...titan.pos };
		player.pos = vec(32.5, 0.5);
		step(world, DT);
		expect(world.map.origin.x).toBe(-CHUNK);
		expect(world.enemies.has(titan.id)).toBe(true);
		expect(titan.pos.x - before.x).toBeCloseTo(0, 3);
	});

	it("sends back a follower that has lost the trail instead of leaving it stuck", () => {
		const world = createWorld({ seed: 4, mode: "single" });
		world.wave.nextWaveAt = Number.POSITIVE_INFINITY;
		const player = addPlayer(world, "p", "P");
		const titan = spawnEnemy(world, "titan", 3, vec(-51.5, 16.5), {
			follows: true,
		});
		run(world, 100);
		const isStuckFar =
			world.enemies.has(titan.id) &&
			Math.hypot(titan.pos.x - player.pos.x, titan.pos.y - player.pos.y) >
				CONFIG.enemy.recallDistance;
		expect(isStuckFar).toBe(false);
		const titans = [...world.enemies.values(), ...world.wave.recalled].filter(
			(e) => e.kind === "titan",
		);
		expect(titans).toHaveLength(1);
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
