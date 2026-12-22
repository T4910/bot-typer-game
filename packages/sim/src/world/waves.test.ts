import { describe, expect, it } from "vitest";
import { CONFIG, type EnemyKind } from "../config";
import { Tile, tileCenter } from "../map";
import { angleBetween, angleTo, dist, vec } from "../vec";
import { spawnEnemy } from "./enemies";
import type { GameEvent } from "./events";
import { addPlayer, faceTowards, routeTo } from "./players";
import { createWorld, drainEvents, type GameMode, type World } from "./state";
import { step } from "./step";
import { arena, DT, player0, quietWorld, run, submit } from "./test-world";
import {
	jammersIn,
	rollEnemy,
	spawnInterval,
	startSwarm,
	swarmSize,
	titansIn,
	updateWaves,
} from "./waves";

function swarmWorld(
	wave: number,
	portals = [vec(4, 10), vec(36, 10), vec(20, 36)],
	seed = 3,
) {
	const map = {
		...arena(Array.from({ length: 40 }, () => ".".repeat(40))),
		spawns: [vec(20, 18)],
		slots: [vec(2, 18), vec(20, 2), vec(37, 18), vec(20, 36)],
		portals,
	};
	const world = createWorld({ seed, mode: "single", map });
	addPlayer(world, "p", "P").hp = Number.POSITIVE_INFINITY;
	Object.assign(world.wave, {
		number: wave,
		nextWaveAt: null,
	});
	startSwarm(world);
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

	it("take one place in the wave", () => {
		const { world } = swarmWorld(3);
		const { wave } = world;
		Object.assign(wave, { runnersDue: 0, remaining: 100 });
		let before = wave.remaining;
		for (let i = 0; i < 200 && wave.runnersDue === 0; i++) {
			before = wave.remaining;
			world.enemies.clear();
			wave.nextSpawnAt = world.time;
			step(world, DT);
		}
		expect(wave.remaining).toBe(before - 1);
		expect([...world.enemies.values()].map((e) => e.kind)).toEqual(["runner"]);
		expect(wave.runnersDue).toBe(swarmSize(3) - 1);
	});

	it("leave a gap between one runner and the next", () => {
		const { world } = swarmWorld(3);
		const spawnedAt: number[] = [];
		while (world.wave.runnersDue > 0) {
			const events = run(world, DT);
			if (events.some((e) => e.type === "enemySpawned"))
				spawnedAt.push(world.time);
		}
		const [first = 0, second = 0, third = 0] = spawnedAt;
		expect(spawnedAt).toHaveLength(3);
		for (const gap of [second - first, third - second])
			expect(Math.abs(gap - CONFIG.wave.swarm.spawnInterval)).toBeLessThan(
				2 * DT,
			);
	});

	it("come out of different portals", () => {
		const { world, portals } = swarmWorld(3);
		const spawned = run(world, 2 * CONFIG.wave.swarm.spawnInterval + 0.1)
			.filter((e) => e.type === "enemySpawned")
			.map((e) => e.pos);
		expect(spawned).toHaveLength(3);
		expect(spawned).toEqual(
			expect.arrayContaining(portals.map((p) => tileCenter(p))),
		);
	});

	it.each([
		["on their own", 0],
		["while an earlier swarm is still about", 3],
	])(
		"come from three sides where there is only one portal, %s",
		(_, earlier) => {
			const portal = vec(20, 36);
			const { world } = swarmWorld(3, [portal]);
			const { pos } = player0(world);
			for (let i = 0; i < earlier; i++)
				spawnEnemy(world, "runner", 1, vec(8.5 + i * 12, 10.5));
			drainEvents(world);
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
		},
	);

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

describe("jammers in a wave", () => {
	it("come two a wave from wave 3, one more every other wave, up to six", () => {
		const waves = [2, 3, 4, 5, 7, 11, 20];
		expect(waves.map(jammersIn)).toEqual([0, 2, 2, 3, 4, 6, 6]);
	});

	function jammerWave(jammersDue: number, seed = 3) {
		const { world } = swarmWorld(3, undefined, seed);
		Object.assign(world.wave, {
			runnersDue: 0,
			nextRunnerAt: Number.POSITIVE_INFINITY,
			remaining: jammersDue,
			jammersDue,
		});
		const letOutNext = () => {
			world.wave.nextSpawnAt = world.time;
			step(world, DT);
			return [...world.enemies.values()].filter((e) => e.kind === "jammer");
		};
		return { world, letOutNext };
	}

	it("each bring a swarm of real runners", () => {
		const { world, letOutNext } = jammerWave(2);
		expect(letOutNext()).toHaveLength(1);
		expect(world.wave).toMatchObject({
			jammersDue: 1,
			runnersDue: swarmSize(3),
		});
	});

	it("come one at a time, or two when the first rolled a partner, never three", () => {
		const { world, letOutNext } = jammerWave(3);
		letOutNext();
		world.wave.jammerMayPair = false;
		expect(letOutNext()).toHaveLength(1);
		world.wave.jammerMayPair = true;
		expect(letOutNext()).toHaveLength(2);
		expect(world.wave.jammerMayPair).toBe(false);
		world.wave.jammerMayPair = true;
		expect(letOutNext()).toHaveLength(2);
		expect(world.wave.jammersDue).toBe(1);
	});

	it("bring a rolled partner next, ahead of other new enemies", () => {
		const { world, letOutNext } = jammerWave(1);
		Object.assign(world.wave, { remaining: 10, jammerMayPair: true });
		spawnEnemy(world, "jammer", 1, vec(30.5, 30.5));
		expect(letOutNext()).toHaveLength(2);
	});

	it("roll a partner for about a third of first jammers", () => {
		const pairs = Array.from({ length: 300 }, (_, seed) => {
			const { world, letOutNext } = jammerWave(1, seed);
			letOutNext();
			return world.wave.jammerMayPair;
		});
		const share = pairs.filter(Boolean).length / pairs.length;
		expect(share).toBeCloseTo(CONFIG.wave.jammer.pairChance, 1);
	});

	it("count one on its way back as out", () => {
		const { world, letOutNext } = jammerWave(1);
		world.wave.recalled.push({ kind: "jammer", tier: 1, wordsLeft: 1 });
		world.wave.remaining++;
		world.wave.jammerMayPair = false;
		letOutNext();
		expect(world.wave).toMatchObject({ recalled: [], jammersDue: 1 });
		expect(letOutNext()).toHaveLength(1);
	});

	it("come out with the wave's titans, spread through it", () => {
		const wave = 7;
		const { world } = swarmWorld(wave - 1);
		Object.assign(world.wave, { nextWaveAt: world.time });
		step(world, DT);
		const kinds: string[] = [];
		while (world.wave.remaining > 0 && kinds.length < 100) {
			world.enemies.clear();
			Object.assign(world.wave, { runnersDue: 0, nextSpawnAt: world.time });
			step(world, DT);
			for (const e of drainEvents(world))
				if (e.type === "enemySpawned" && e.projectedBy === null)
					kinds.push(world.enemies.get(e.enemyId)?.kind ?? "");
		}
		const count = (kind: string) => kinds.filter((k) => k === kind).length;
		expect(count("jammer")).toBe(jammersIn(wave));
		expect(count("titan")).toBe(titansIn(wave));
		const firstKept = kinds.findIndex((k) => k === "jammer" || k === "titan");
		expect(firstKept).toBeLessThan(kinds.length / 2);
	});

	it("leave room for other enemies however many holograms are about", () => {
		const { world } = swarmWorld(4);
		Object.assign(world.wave, { runnersDue: 0, remaining: 1 });
		for (let i = 0; i < 20; i++)
			spawnEnemy(world, "runner", 1, vec(30.5, 20.5), { projectedBy: "e0" });
		world.wave.nextSpawnAt = world.time;
		step(world, DT);
		expect(world.wave.remaining).toBe(0);
	});

	it("come back as jammers when outrun, without their holograms", () => {
		const { world } = swarmWorld(5);
		Object.assign(world.wave, {
			runnersDue: 0,
			nextSpawnAt: Number.POSITIVE_INFINITY,
		});
		const jammer = spawnEnemy(world, "jammer", 1, vec(39.5, 39.5), {
			follows: false,
		});
		spawnEnemy(world, "runner", 1, vec(38.5, 39.5), {
			projectedBy: jammer.id,
		});
		player0(world).pos = vec(0.5, 0.5);
		step(world, DT);
		expect(world.enemies.size).toBe(0);
		expect(world.wave).toMatchObject({ remaining: 1, runnersDue: 0 });
		player0(world).pos = vec(20.5, 20.5);
		world.wave.nextSpawnAt = world.time;
		step(world, DT);
		expect([...world.enemies.values()].map((e) => e.kind)).toEqual(["jammer"]);
	});
});

describe("a trail of enemies", () => {
	const { crowd, distance, after } = CONFIG.enemy.trail;

	interface Setup {
		readonly portalsAt?: number[];
		readonly mode?: GameMode;
		readonly kinds?: EnemyKind[];
	}

	/** A player at x = 12.5 and `count` stunned enemies in a line `gap` tiles behind; portals at the given x along the row. */
	function trail(
		count: number,
		gap: number,
		{ portalsAt = [2, 45], mode = "single", kinds = ["pincer"] }: Setup = {},
	) {
		const rows = Array.from({ length: 12 }, () => ".".repeat(70));
		const map = { ...arena(rows), portals: portalsAt.map((x) => vec(x, 5)) };
		const world = quietWorld(mode, map);
		const player = addPlayer(world, "p", "P");
		player.pos = vec(12.5, 5.5);
		world.wave.nextSpawnAt = Number.POSITIVE_INFINITY;
		for (let i = 0; i < count; i++)
			spawnEnemy(
				world,
				kinds[i % kinds.length] ?? "pincer",
				1,
				vec(12.5 - gap + i * 0.01, 5.5 + i),
				{ follows: false },
			).stunnedUntil = Number.POSITIVE_INFINITY;
		const runAhead = () => {
			player.path = routeTo(world, player, { x: 60, y: 5 }) ?? [];
		};
		return { world, player, runAhead };
	}

	it("sends a crowd left off-screen behind a running player back, to come out ahead", () => {
		const { world, runAhead } = trail(crowd, distance - 2, {
			portalsAt: [2, 30],
			kinds: ["pincer", "runner"],
		});
		runAhead();
		run(world, after);
		expect(world.enemies.size).toBe(crowd);
		run(world, 1);
		expect(world.enemies.size).toBe(0);
		expect(world.wave.recalled).toHaveLength(crowd);
		expect(world.wave.runnersDue).toBe(0);
	});

	it("leaves them while the player stands still, or the crowd is small", () => {
		const still = trail(crowd, distance + 1);
		run(still.world, after + 1);
		expect(still.world.enemies.size).toBe(crowd);
		const small = trail(crowd - 1, distance - 2);
		small.runAhead();
		run(small.world, after + 2);
		expect(small.world.enemies.size).toBe(crowd - 1);
	});

	it("leaves them, and the wave drains, when no portal lies ahead", () => {
		const { world, runAhead } = trail(crowd, distance - 2, {
			portalsAt: [2],
		});
		const wave = 5;
		Object.assign(world.wave, {
			number: wave,
			remaining: 2,
			nextSpawnAt: world.time,
		});
		runAhead();
		run(world, spawnInterval(wave) + 0.2);
		expect(world.wave).toMatchObject({ remaining: 0, recalled: [] });
		const trailing = [...world.enemies.values()].filter(
			(e) => e.stunnedUntil === Number.POSITIVE_INFINITY,
		);
		expect(trailing).toHaveLength(crowd);
	});

	it("judge ahead by where the players run, not where a shot turns them", () => {
		const { world, player, runAhead } = trail(crowd, distance - 2, {
			portalsAt: [8],
		});
		runAhead();
		run(world, after + 1);
		faceTowards(world, player, vec(0.5, 5.5));
		run(world, DT * 3);
		expect(world.enemies.size).toBe(crowd);
	});

	it("leaves them in co-op while anyone types a sticky sentence, even mid-walk", () => {
		const { world, runAhead } = trail(crowd, distance - 2, {
			mode: "coop",
			portalsAt: [2, 30],
		});
		const typist = addPlayer(world, "q", "Q");
		typist.pos = vec(20.5, 6.5);
		typist.path = routeTo(world, typist, { x: 60, y: 6 }) ?? [];
		const [word] = typist.floorWords;
		if (!word) throw new Error("no floor word");
		typist.sticky = { phase: "sentence", word, endsAt: null };
		runAhead();
		run(world, after + 1);
		expect(world.enemies.size).toBe(crowd);
	});

	it("keep a recalled enemy back while the players run from every portal, letting new ones pass", () => {
		const { world, runAhead } = trail(0, 0, { portalsAt: [2] });
		Object.assign(world.wave, {
			remaining: 2,
			recalled: [{ kind: "pincer", tier: 1, wordsLeft: 1 }],
			nextSpawnAt: world.time,
		});
		runAhead();
		run(world, DT);
		expect(world.wave).toMatchObject({
			remaining: 1,
			recalled: [{ kind: "pincer" }],
		});
	});

	it("judge where the players run from further along the route, so a nudge doesn't swing it", () => {
		const rows = Array.from({ length: 12 }, () => ".".repeat(70));
		const map = { ...arena(rows), portals: [vec(5, 0)] };
		const world = quietWorld("single", map);
		const player = addPlayer(world, "p", "P");
		player.pos = vec(20.5, 5.5);
		player.path = [
			{ x: 20, y: 5 },
			...(routeTo(world, player, { x: 60, y: 5 }) ?? []),
		];
		player.pos = vec(20.49, 5.54);
		Object.assign(world.wave, {
			remaining: 1,
			recalled: [{ kind: "pincer", tier: 1, wordsLeft: 1 }],
			nextSpawnAt: world.time,
		});
		updateWaves(world);
		expect(world.wave.recalled).toHaveLength(1);
	});

	it("send a runner after the players for each enemy of a trail moved, up to a limit each wave", () => {
		const { runnersPerWave } = CONFIG.enemy.trail;
		const moveTrail = (runnersLeft: number, wave = 3) => {
			const { world, runAhead } = trail(crowd, distance - 2, {
				portalsAt: [2, 30],
			});
			Object.assign(world.wave, {
				number: wave,
				trailRunnersLeft: runnersLeft,
				nextRunnerAt: Number.POSITIVE_INFINITY,
			});
			runAhead();
			run(world, after + 1);
			return world.wave;
		};
		expect(moveTrail(runnersPerWave)).toMatchObject({
			runnersDue: crowd,
			trailRunnersLeft: runnersPerWave - crowd,
		});
		expect(moveTrail(1)).toMatchObject({ runnersDue: 1, trailRunnersLeft: 0 });
		expect(moveTrail(runnersPerWave, 2)).toMatchObject({ runnersDue: 0 });
	});

	it("give each wave its own runners for trails", () => {
		const world = quietWorld();
		addPlayer(world, "p", "P");
		world.wave.nextWaveAt = world.time;
		step(world, DT);
		expect(world.wave.trailRunnersLeft).toBe(CONFIG.enemy.trail.runnersPerWave);
	});

	it("use a portal behind rather than a word slot ahead, and leave the trail where it is", () => {
		const { world, runAhead } = trail(crowd, distance - 2);
		const behind = vec(2, 10);
		world.map = { ...world.map, portals: [behind], slots: [vec(30, 5)] };
		Object.assign(world.wave, { remaining: 1, nextSpawnAt: world.time });
		drainEvents(world);
		runAhead();
		const [spawned] = run(world, DT).filter((e) => e.type === "enemySpawned");
		expect(spawned?.pos).toEqual(tileCenter(behind));
		run(world, after + 1);
		expect(world.wave.recalled).toEqual([]);
	});

	it("let new enemies out ahead of a running player when a portal there is free", () => {
		const { world, runAhead } = trail(0, 0, { portalsAt: [2, 30] });
		const behind = [1, 5, 9].map((y) => vec(2, y));
		world.map = { ...world.map, portals: [...behind, vec(30, 5)] };
		Object.assign(world.wave, { remaining: 1, nextSpawnAt: world.time });
		runAhead();
		const [spawned] = run(world, DT).filter((e) => e.type === "enemySpawned");
		expect(spawned?.pos).toEqual(tileCenter(vec(30, 5)));
	});

	it("count a player in the last tile of their route as still running", () => {
		const rows = Array.from({ length: 12 }, () => ".".repeat(70));
		const world = quietWorld("single", arena(rows));
		world.map = { ...world.map, portals: [vec(5, 5)] };
		const player = addPlayer(world, "p", "P");
		Object.assign(player, {
			pos: vec(20.2, 5.5),
			facing: 0,
			path: [{ x: 20, y: 5 }],
		});
		Object.assign(world.wave, {
			remaining: 1,
			recalled: [{ kind: "pincer", tier: 1, wordsLeft: 1 }],
			nextSpawnAt: world.time,
		});
		updateWaves(world);
		expect(world.wave.recalled).toHaveLength(1);
	});

	it("bring them back with only the words they had left", () => {
		const world = quietWorld();
		addPlayer(world, "p", "P");
		Object.assign(world.wave, {
			remaining: 1,
			recalled: [{ kind: "pincer", tier: 1, wordsLeft: 1 }],
			nextSpawnAt: world.time,
		});
		const [spawned] = run(world, DT).filter((e) => e.type === "enemySpawned");
		expect(world.enemies.get(spawned?.enemyId ?? "")?.words).toHaveLength(1);
	});
});

describe("followers", () => {
	const staysAt = (distance: number, follows: boolean) => {
		const rows = Array.from({ length: 12 }, () => ".".repeat(70));
		const world = quietWorld("single", arena(rows));
		const player = addPlayer(world, "p", "P");
		const jammer = spawnEnemy(world, "jammer", 1, vec(68.5, 5.5), { follows });
		player.pos = vec(68.5 - distance, 5.5);
		step(world, DT);
		return world.enemies.has(jammer.id);
	};

	it("keep coming after others go back into the wave, until they lose the trail", () => {
		const { recallDistance, chaseWalk } = CONFIG.enemy;
		expect(staysAt(recallDistance + 2, false)).toBe(false);
		expect(staysAt(recallDistance + 2, true)).toBe(true);
		expect(staysAt(chaseWalk + 2, true)).toBe(false);
	});

	it("wait in co-op while the player they follow types a sticky sentence", () => {
		const rows = Array.from({ length: 12 }, () => ".".repeat(70));
		const world = quietWorld("coop", arena(rows));
		const player = addPlayer(world, "p", "P");
		const jammer = spawnEnemy(world, "jammer", 1, vec(68.5, 5.5), {
			follows: true,
		});
		player.pos = vec(68.5 - CONFIG.enemy.chaseWalk - 2, 5.5);
		const word = player.floorWords[0];
		if (!word) throw new Error("no floor word");
		player.sticky = { phase: "sentence", word, endsAt: null };
		step(world, DT);
		expect(world.enemies.has(jammer.id)).toBe(true);
	});
});

describe("runners near a jammer", () => {
	it("come in at the edge of its zone, but never out of reach", () => {
		const open = Array.from({ length: 60 }, () => ".".repeat(60));
		const slots = Array.from({ length: 15 * 15 }, (_, i) =>
			vec(2 + (i % 15) * 4, 2 + Math.floor(i / 15) * 4),
		);
		const map = { ...arena(open), spawns: [vec(30, 30)], slots };
		const world = createWorld({ seed: 5, mode: "single", map });
		addPlayer(world, "p", "P").hp = Number.POSITIVE_INFINITY;
		Object.assign(world.wave, { number: 5, nextWaveAt: null });
		const jammer = spawnEnemy(world, "jammer", 1, vec(30.5, 26.5));
		jammer.stunnedUntil = Number.POSITIVE_INFINITY;
		const { zone } = CONFIG.enemy.jammer;
		const { band } = CONFIG.wave.swarm.rim;
		let atRim = 0;
		let spawned = 0;
		jammer.pos = vec(30.5, 10.5);
		drainEvents(world);
		for (let swarm = 0; swarm < 6; swarm++) {
			startSwarm(world);
			while (world.wave.runnersDue > 0) {
				step(world, DT);
				for (const e of drainEvents(world)) {
					const away = e.type === "enemySpawned" && dist(e.pos, jammer.pos);
					if (away && Math.abs(away - zone) <= band) atRim++;
					if (e.type === "enemySpawned") spawned++;
				}
			}
			for (const e of [...world.enemies.values()])
				if (e.kind === "runner") world.enemies.delete(e.id);
		}
		expect(spawned).toBe(6 * swarmSize(5));
		expect(atRim).toBe(spawned);
	});
});

describe("outrun enemies", () => {
	it("come back through the portal the players are facing", () => {
		const portals = [vec(4, 18), vec(36, 18), vec(20, 36)];
		for (const [facing, expected] of [
			[0, vec(36, 18)],
			[Math.PI, vec(4, 18)],
			[Math.PI / 2, vec(20, 36)],
		] as const) {
			const { world } = swarmWorld(5, [...portals]);
			Object.assign(world.wave, {
				runnersDue: 0,
				remaining: 1,
				recalled: [{ kind: "pincer", tier: 1, wordsLeft: 1 }],
				nextSpawnAt: world.time,
			});
			Object.assign(player0(world), { pos: vec(20.5, 18.5), facing });
			const [spawned] = run(world, DT).filter((e) => e.type === "enemySpawned");
			expect(spawned?.pos).toEqual(tileCenter(expected));
		}
	});
});

describe("portals", () => {
	const { after } = CONFIG.wave.linger;

	/** A wave-7 player standing beside the portal at (20, 14), with the wave's own enemies held back. */
	function lingering(seed = 3) {
		const { world } = swarmWorld(7, [vec(20, 14), vec(0, 39)], seed);
		Object.assign(world.wave, {
			runnersDue: 0,
			remaining: 3,
			nextSpawnAt: Number.POSITIVE_INFINITY,
		});
		player0(world).pos = vec(20.5, 18.5);
		drainEvents(world);
		return world;
	}

	const spawnedIn = (world: World, seconds: number) =>
		run(world, seconds).flatMap((e) =>
			e.type === "enemySpawned" && e.projectedBy === null ? [e] : [],
		);

	it("punish a player who lingers beside one with extra enemies, besides the wave", () => {
		const world = lingering();
		expect(spawnedIn(world, after - 0.5)).toEqual([]);
		const spawned = spawnedIn(world, 8);
		expect(spawned.length).toBeGreaterThan(0);
		expect(spawned[0]?.pos).toEqual(tileCenter(vec(20, 14)));
		expect(world.wave.remaining).toBe(3);
	});

	it("start the wait again for a teammate who was downed beside one", () => {
		const world = lingering();
		const player = player0(world);
		const teammate = addPlayer(world, "q", "Q");
		Object.assign(teammate, {
			pos: vec(30.5, 30.5),
			hp: Number.POSITIVE_INFINITY,
		});
		run(world, after - 1);
		player.state = "downed";
		run(world, after);
		expect(player.nearPortalSince).toBeNull();
		player.state = "alive";
		expect(spawnedIn(world, after - 0.5)).toEqual([]);
	});

	it("leave a player alone between waves", () => {
		const world = lingering();
		world.wave.nextWaveAt = world.time + 100;
		expect(spawnedIn(world, after + 8)).toEqual([]);
	});

	it("sometimes send a titan where one fits, and never where it doesn't", () => {
		const kindsFrom = (world: World) =>
			spawnedIn(world, 30).map((e) => world.enemies.get(e.enemyId)?.kind);
		const roomy = Array.from({ length: 4 }, (_, seed) =>
			kindsFrom(lingering(seed)),
		).flat();
		expect(roomy).toContain("titan");
		const tight = lingering();
		tight.map = {
			...tight.map,
			tiles: tight.map.tiles.map((tile, i) =>
				i === 13 * 40 + 21 ? Tile.Building : tile,
			),
		};
		expect(kindsFrom(tight)).not.toContain("titan");
	});

	it("keep the wave on until the extra enemies are dead too", () => {
		const world = lingering();
		world.wave.remaining = 0;
		const last = spawnEnemy(world, "pincer", 1, vec(30.5, 30.5));
		last.stunnedUntil = Number.POSITIVE_INFINITY;
		while (world.enemies.size === 1 && world.time < 60) step(world, DT);
		world.enemies.delete(last.id);
		const [extra] = world.enemies.values();
		if (!extra) throw new Error("no extra enemy");
		extra.stunnedUntil = Number.POSITIVE_INFINITY;
		player0(world).pos = vec(20.5, 30.5);
		expect(run(world, DT)).not.toContainEqual(
			expect.objectContaining({ type: "waveCleared" }),
		);
		world.enemies.clear();
		expect(run(world, DT)).toContainEqual(
			expect.objectContaining({ type: "waveCleared" }),
		);
	});

	it("let no more out than the crowd allows", () => {
		const { world } = swarmWorld(7, [vec(20, 14), vec(0, 39)]);
		const { maxAliveBase, maxAlivePerPlayer } = CONFIG.wave;
		for (let i = 0; i < maxAliveBase + maxAlivePerPlayer; i++)
			spawnEnemy(
				world,
				"pincer",
				1,
				vec(14.5 + (i % 6) * 2, 22.5 + Math.floor(i / 6) * 2),
			).stunnedUntil = Number.POSITIVE_INFINITY;
		Object.assign(world.wave, {
			runnersDue: 0,
			remaining: 3,
			nextSpawnAt: Number.POSITIVE_INFINITY,
		});
		player0(world).pos = vec(20.5, 18.5);
		drainEvents(world);
		expect(run(world, 6)).not.toContainEqual(
			expect.objectContaining({ type: "enemySpawned" }),
		);
	});

	it("let others out while a titan waits for a portal with room for it", () => {
		const { world } = swarmWorld(7, [vec(20, 14), vec(0, 39)]);
		world.map = {
			...world.map,
			tiles: world.map.tiles.map((tile, i) =>
				i === 13 * 40 + 21 ? Tile.Building : tile,
			),
			slots: [],
		};
		Object.assign(world.wave, {
			runnersDue: 0,
			remaining: 2,
			recalled: [
				{ kind: "titan", tier: 3, wordsLeft: 1 },
				{ kind: "pincer", tier: 1, wordsLeft: 1 },
			],
			nextSpawnAt: world.time,
		});
		player0(world).pos = vec(20.5, 18.5);
		const spawned = run(world, DT).filter((e) => e.type === "enemySpawned");
		expect(spawned.map((e) => world.enemies.get(e.enemyId)?.kind)).toEqual([
			"pincer",
		]);
		expect(world.wave).toMatchObject({
			remaining: 1,
			recalled: [{ kind: "titan", tier: 3 }],
		});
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
