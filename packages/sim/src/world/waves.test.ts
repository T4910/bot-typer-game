import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import { tileCenter } from "../map";
import { angleBetween, angleTo, vec } from "../vec";
import { spawnEnemy } from "./enemies";
import type { GameEvent } from "./events";
import { addPlayer } from "./players";
import { createWorld, drainEvents } from "./state";
import { step } from "./step";
import { arena, DT, player0, run, submit } from "./test-world";
import { rollEnemy, swarmSize } from "./waves";

function swarmWorld(
	wave: number,
	portals = [vec(0, 0), vec(39, 0), vec(20, 39)],
) {
	const map = {
		...arena(Array.from({ length: 40 }, () => ".".repeat(40))),
		spawns: [vec(20, 18)],
		slots: [vec(2, 18), vec(20, 2), vec(37, 18), vec(20, 36)],
		portals,
	};
	const world = createWorld({ seed: 3, mode: "single", map });
	addPlayer(world, "p", "P").hp = Number.POSITIVE_INFINITY;
	Object.assign(world.wave, {
		number: wave,
		nextWaveAt: null,
		runnersDue: swarmSize(wave),
	});
	return { world, portals };
}

describe("swarms", () => {
	it("grow with the waves", () => {
		expect([3, 5, 6, 8, 9, 30].map(swarmSize)).toEqual([3, 3, 4, 4, 5, 5]);
	});

	it("only come from wave 3 on, among other enemies", () => {
		const world = createWorld({ seed: 3, mode: "single", map: arena() });
		const kindsIn = (wave: number) => {
			world.wave.number = wave;
			return new Set(Array.from({ length: 200 }, () => rollEnemy(world).kind));
		};
		expect(kindsIn(2)).toEqual(new Set(["pincer", "gunner"]));
		expect(kindsIn(3)).toEqual(new Set(["pincer", "gunner", "runner"]));
	});

	it("come one after another out of different portals", () => {
		const { world, portals } = swarmWorld(3);
		const spawned = run(world, 2 * CONFIG.wave.swarm.spawnInterval + 0.1)
			.filter((e) => e.type === "enemySpawned")
			.map((e) => e.pos);
		expect(spawned).toHaveLength(3);
		expect(spawned).toEqual(
			expect.arrayContaining(portals.map((p) => tileCenter(p))),
		);
	});

	it("still come from three sides where there is only one portal", () => {
		const portal = vec(20, 36);
		const { world } = swarmWorld(3, [portal]);
		const { pos } = player0(world);
		const spawned = run(world, 2 * CONFIG.wave.swarm.spawnInterval + 0.1)
			.filter((e) => e.type === "enemySpawned")
			.map((e) => e.pos);
		expect(spawned).toHaveLength(3);
		expect(spawned).toContainEqual(tileCenter(portal));
		for (const [i, a] of spawned.entries()) {
			for (const b of spawned.slice(i + 1)) {
				const apart = angleBetween(angleTo(pos, a), angleTo(pos, b));
				expect(apart).toBeGreaterThan(CONFIG.wave.swarm.minAngle);
			}
		}
	});

	it("keep the wave going until every runner is gone", () => {
		const { world } = swarmWorld(3);
		step(world, DT);
		world.enemies.clear();
		step(world, DT);
		expect(drainEvents(world).map((e) => e.type)).not.toContain("waveCleared");
	});

	it("send an outrun runner back alone, not as a new swarm", () => {
		const { world } = swarmWorld(3);
		world.wave.runnersDue = 0;
		world.wave.nextRunnerAt = Number.POSITIVE_INFINITY;
		const stray = spawnEnemy(world, "runner", 1, vec(39.5, 39.5));
		player0(world).pos = vec(0.5, 0.5);
		step(world, DT);
		expect(world.enemies.has(stray.id)).toBe(false);
		expect(world.wave).toMatchObject({ runnersDue: 1, remaining: 0 });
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
