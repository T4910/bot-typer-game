import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import { isWalkable, tileOf } from "../map";
import { dist, vec } from "../vec";
import { spawnEnemy } from "./enemies";
import { groundFor } from "./ground";
import { addPlayer } from "./players";
import { createWorld, drainEvents, type Enemy, type World } from "./state";
import { step } from "./step";
import {
	arena,
	DT,
	deepestOverlap,
	OPEN_ROWS,
	player0,
	quietWorld,
	run,
	submit,
} from "./test-world";
import { titansIn } from "./waves";

const TITAN = CONFIG.enemy.titan;
const only = (world: World) => [...world.enemies.values()][0] as Enemy;

function facingTitan(at = vec(2.5, 5.5), mode: "single" | "coop" = "single") {
	const world = quietWorld(mode);
	const player = addPlayer(world, "p", "P");
	const titan = spawnEnemy(world, "titan", 3, at);
	drainEvents(world);
	return { world, player, titan };
}

function kill(world: World, enemy: Enemy) {
	const player = player0(world);
	for (const word of [...enemy.words]) {
		player.letterBudget = Number.POSITIVE_INFINITY;
		expect(submit(world, player.id, word).ok).toBe(true);
	}
}

describe("a titan's slam", () => {
	const untilWindup = (world: World, titan: Enemy) => {
		while (titan.attack.phase !== "windup") step(world, DT);
	};

	it("hurts everyone in its ring", () => {
		const { world, player, titan } = facingTitan(vec(3.4, 5.5), "coop");
		const mate = addPlayer(world, "q", "Q");
		mate.pos = vec(3.5, 7.8);
		untilWindup(world, titan);
		const events = run(world, TITAN.windup + 2 * DT);
		expect(events).toContainEqual({ type: "slammed", enemyId: titan.id });
		const hits = events.filter((e) => e.type === "playerHit");
		expect(hits).toHaveLength(2);
		expect(hits[0]).toMatchObject({ source: "slam", damage: TITAN.damage });
		for (const { hp } of [player, mate])
			expect(hp).toBe(CONFIG.player.maxHp - TITAN.damage);
	});

	it.each([
		["straight on", vec(8.5, 14.5)],
		["at an angle", vec(2.5, 13.5)],
		["along the wall", vec(2.5, 5.5)],
	])("reaches a player who hugs a wall, coming %s", (_, from) => {
		const rows = Array.from({ length: 18 }, (_, y) =>
			y > 0 && y < 4 ? `....${"B".repeat(10)}....` : ".".repeat(18),
		);
		const slots = [vec(1, 16)];
		const map = { ...arena(rows), spawns: [vec(8, 4)], slots };
		const world = quietWorld("single", map);
		addPlayer(world, "p", "P").hp = Number.POSITIVE_INFINITY;
		spawnEnemy(world, "titan", 3, from);
		expect(run(world, 25)).toContainEqual(
			expect.objectContaining({ type: "playerHit", source: "slam" }),
		);
	});

	it("reaches a player in a nook too narrow for the titan", () => {
		const rows = OPEN_ROWS.map((row, y) => (y === 0 ? "BBBB.BBBBBBB" : row));
		const map = { ...arena(rows), portals: [vec(11, 11)] };
		const world = quietWorld("single", map);
		const player = addPlayer(world, "p", "P");
		player.hp = Number.POSITIVE_INFINITY;
		player.pos = vec(4.5, 0.5);
		spawnEnemy(world, "titan", 3, vec(6.5, 8.5));
		expect(run(world, 25)).toContainEqual(
			expect.objectContaining({ type: "playerHit", source: "slam" }),
		);
	});

	it("doesn't wait for the gun to reload", () => {
		const { world, player, titan } = facingTitan(vec(1.5, 5.5));
		while (!drainEvents(world).some((e) => e.type === "fired")) step(world, DT);
		player.pos = vec(titan.pos.x + 2, titan.pos.y);
		step(world, DT);
		step(world, DT);
		expect(titan.attack.phase).toBe("windup");
	});

	it("leaves the titan standing until it has got up again", () => {
		const { world, titan } = facingTitan(vec(3.4, 5.5));
		untilWindup(world, titan);
		run(world, TITAN.windup + 2 * DT);
		submit(world, "p", titan.words[0]);
		player0(world).pos = vec(10.5, 5.5);
		const before = { ...titan.pos };
		run(world, TITAN.slamRecovery - 0.2);
		expect(titan.pos).toEqual(before);
		run(world, 0.6);
		expect(titan.pos).not.toEqual(before);
	});

	it("misses whoever has left the ring in time", () => {
		const { world, player, titan } = facingTitan(vec(3.4, 5.5));
		untilWindup(world, titan);
		player.pos = vec(titan.pos.x + 3.2, 5.5);
		const types = run(world, TITAN.windup + 2 * DT).map((e) => e.type);
		expect(types).toContain("slammed");
		expect(types).not.toContain("playerHit");
	});
});

describe("titans", () => {
	it("shoot from afar", () => {
		const { world, player } = facingTitan(vec(1.5, 1.5));
		player.pos = vec(6.5, 6.5);
		const types = run(world, 3).map((e) => e.type);
		expect(types.indexOf("aimStart")).toBeGreaterThanOrEqual(0);
		expect(types).toContain("fired");
		expect(player.hp).toBe(CONFIG.player.maxHp - CONFIG.bullet.damage);
	});

	it("start shooting from well off", () => {
		const rows = Array.from({ length: 12 }, () => ".".repeat(20));
		const world = quietWorld("single", arena(rows));
		const player = addPlayer(world, "p", "P");
		player.pos = vec(18.5, 5.5);
		const titan = spawnEnemy(world, "titan", 3, vec(1.5, 5.5));
		titan.stunnedUntil = Number.POSITIVE_INFINITY;
		drainEvents(world);
		titan.stunnedUntil = 0;
		while (titan.attack.phase !== "aiming") step(world, DT);
		expect(dist(titan.pos, player.pos)).toBeGreaterThan(TITAN.gun.maxRange - 1);
	});

	it("keep walking while they shoot", () => {
		const { world, player, titan } = facingTitan(vec(1.5, 1.5));
		player.pos = vec(8.5, 8.5);
		while (titan.attack.phase !== "aiming") step(world, DT);
		const before = { ...titan.pos };
		run(world, 0.5);
		expect(titan.attack.phase).toBe("aiming");
		expect(dist(titan.pos, before)).toBeGreaterThan(0.3);
	});

	it("only slam a player who is near", () => {
		const { world, player } = facingTitan(vec(3.4, 5.5));
		player.hp = Number.POSITIVE_INFINITY;
		const types: string[] = [];
		for (let i = 0; i < 10 * CONFIG.tickRate; i++) {
			player.pos = vec(5.5, 5.5);
			step(world, DT);
			types.push(...drainEvents(world).map((e) => e.type));
		}
		expect(types.filter((t) => t === "slammed").length).toBeGreaterThan(2);
		expect(types).not.toContain("aimStart");
	});

	it("stand firm when shot", () => {
		const { world, titan } = facingTitan();
		const before = { ...titan.pos };
		expect(submit(world, "p", titan.words[0]).ok).toBe(true);
		expect(titan.pos).toEqual(before);
		expect(titan.words).toHaveLength(TITAN.words - 1);
	});

	it("step over cover but not into buildings", () => {
		const rows = OPEN_ROWS.map((row, y) =>
			y < 4 || y > 7 ? `${row.slice(0, 7)}B${row.slice(8)}` : row,
		);
		rows[5] = "...##.......";
		const world = quietWorld("single", arena(rows));
		addPlayer(world, "p", "P").pos = vec(10.5, 5.5);
		const titan = spawnEnemy(world, "titan", 3, vec(1.5, 5.5));
		titan.attack = { phase: "cooldown", until: Number.POSITIVE_INFINITY };
		const { map } = groundFor(world.map, "titan");
		let crossedCover = false;
		for (let i = 0; i < 12 * CONFIG.tickRate; i++) {
			step(world, DT);
			const here = tileOf(titan.pos);
			expect(isWalkable(map, here.x, here.y)).toBe(true);
			crossedCover ||= !isWalkable(world.map, here.x, here.y);
		}
		expect(crossedCover).toBe(true);
		expect(dist(titan.pos, vec(10.5, 5.5))).toBeLessThan(2.5);
	});

	it("break open after a moment and let five others out around the wreck", () => {
		const { world, titan } = facingTitan();
		kill(world, titan);
		expect(run(world, TITAN.opensAfter - 2 * DT)).not.toContainEqual(
			expect.objectContaining({ type: "enemySpawned" }),
		);
		expect(world.enemies.size).toBe(0);
		const released = run(world, 4 * DT).filter(
			(e) => e.type === "enemySpawned",
		);
		expect(released.map((e) => e.releasedFrom)).toEqual(
			TITAN.passengers.map(() => titan.pos),
		);
		const passengers = [...world.enemies.values()];
		expect(passengers.map((e) => e.kind)).toEqual(TITAN.passengers);
		expect(deepestOverlap(world)).toBeLessThan(0.02);
		for (const passenger of passengers) {
			expect(passenger.stunnedUntil).toBeGreaterThan(world.time + 1);
			expect(dist(passenger.pos, titan.pos)).toBeLessThan(5);
		}
	});
});

describe("titans in a wave", () => {
	it("come two at a time from wave 5, one more every other wave, up to six", () => {
		const waves = [4, 5, 6, 7, 9, 11, 13, 20];
		expect(waves.map(titansIn)).toEqual([0, 2, 2, 3, 4, 5, 6, 6]);
	});

	function lastPlace(seed: number, mode: "single" | "coop" = "single") {
		const world = createWorld({ seed, mode });
		addPlayer(world, "p", "P").hp = Number.POSITIVE_INFINITY;
		Object.assign(world.wave, {
			number: 7,
			remaining: 1,
			titansDue: 1,
			nextWaveAt: null,
		});
		step(world, DT);
		return world;
	}

	it("take the last place, and the wave lasts until their passengers are dead", () => {
		const world = lastPlace(3);
		const titan = only(world);
		expect(titan.kind).toBe("titan");
		expect(world.wave).toMatchObject({ remaining: 0, titansDue: 0 });
		kill(world, titan);
		const cleared = () =>
			run(world, 2 * DT).some((e) => e.type === "waveCleared");
		expect(cleared()).toBe(false);
		run(world, TITAN.opensAfter);
		expect(world.enemies.size).toBe(TITAN.passengers.length);
		expect(cleared()).toBe(false);
		for (const enemy of [...world.enemies.values()]) kill(world, enemy);
		expect(cleared()).toBe(true);
	});

	it("come back when outrun", () => {
		const world = lastPlace(3);
		Object.assign(only(world), { follows: false });
		only(world).pos = vec(
			player0(world).pos.x + CONFIG.enemy.recallDistance + 1,
			player0(world).pos.y,
		);
		world.wave.nextSpawnAt = Number.POSITIVE_INFINITY;
		step(world, DT);
		expect(world.enemies.size).toBe(0);
		expect(world.wave).toMatchObject({
			remaining: 1,
			recalled: [{ kind: "titan", tier: 3 }],
		});
		world.wave.nextSpawnAt = world.time;
		step(world, DT);
		expect(only(world).kind).toBe("titan");
	});

	it.each([1, 2, 3, 4, 5, 6])(
		"find a way in and reach the player in city %i",
		(seed) => {
			for (const mode of ["single", "coop"] as const) {
				const world = lastPlace(seed, mode);
				const titan = only(world);
				expect(titan.kind).toBe("titan");
				let reached = false;
				for (let i = 0; i < 60 * CONFIG.tickRate && !reached; i++) {
					step(world, DT);
					const { map } = groundFor(world.map, "titan");
					const { x, y } = tileOf(titan.pos);
					expect(isWalkable(map, x, y)).toBe(true);
					reached = titan.attack.phase === "windup";
				}
				expect(reached).toBe(true);
			}
		},
	);
});
