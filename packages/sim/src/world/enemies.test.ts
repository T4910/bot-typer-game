import { describe, expect, it } from "vitest";
import { CONFIG, type EnemyKind } from "../config";
import { vec } from "../vec";
import { poolWords } from "../words";
import { spawnEnemy } from "./enemies";
import { addPlayer } from "./players";
import { isJammed, snapshot } from "./snapshot";
import { createWorld, drainEvents, type GameMode, type World } from "./state";
import { step } from "./step";
import {
	arena,
	DT,
	expectPrefixSafeFor,
	OPEN_ROWS,
	quietWorld,
	run,
	submit,
} from "./test-world";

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
		expect(enemy.pos.x).toBeCloseTo(8.5 + CONFIG.enemy.pincer.knockback);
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

describe("runner enemies", () => {
	it("die to one short word", () => {
		const world = quietWorld();
		addPlayer(world, "p", "P");
		const runner = spawnEnemy(world, "runner", 1, vec(10.5, 10.5));
		expect(runner.words).toHaveLength(1);
		expect(runner.words[0]?.text.length).toBeLessThanOrEqual(5);
		expect(submit(world, "p", runner.words[0])).toEqual({
			ok: true,
			kind: "kill",
		});
	});

	it("wear out after their last bite, without scoring for anyone", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const runner = spawnEnemy(world, "runner", 1, vec(0.5, 5.5));
		runner.bitesLeft = 3;
		const { damage } = CONFIG.enemy.runner;
		const events = run(world, 5);
		const bites = events.filter(
			(e) => e.type === "playerHit" && e.source === "bite",
		);
		expect(bites).toHaveLength(3);
		expect(bites[0]).toMatchObject({ damage });
		expect(events).toContainEqual(
			expect.objectContaining({
				type: "enemyDied",
				enemyId: runner.id,
				playerId: null,
			}),
		);
		expect(world.enemies.size).toBe(0);
		expect(player).toMatchObject({ kills: 0, score: 0 });
	});

	it("live on after snapping at a player who got away", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const runner = spawnEnemy(world, "runner", 1, vec(4.8, 5.5));
		const before = runner.bitesLeft;
		while (runner.attack.phase !== "windup") step(world, DT);
		player.pos = vec(9.5, 5.5);
		run(world, 0.2);
		expect(player.hp).toBe(CONFIG.player.maxHp);
		expect(world.enemies.has(runner.id)).toBe(true);
		expect(runner.bitesLeft).toBe(before);
	});
});

describe("exploding runners", () => {
	function crowd() {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		player.pos = vec(1.5, 5.5);
		const runner = spawnEnemy(world, "runner", 1, vec(6.5, 5.5));
		const pincer = spawnEnemy(world, "pincer", 1, vec(7.5, 5.5));
		const titan = spawnEnemy(world, "titan", 3, vec(6.5, 8));
		const other = spawnEnemy(world, "runner", 1, vec(5.5, 5.5));
		for (const e of world.enemies.values())
			e.stunnedUntil = Number.POSITIVE_INFINITY;
		drainEvents(world);
		return { world, player, runner, pincer, titan, other };
	}

	it("blow up when shot, taking a word off every enemy beside them but a titan", () => {
		const { world, player, runner, pincer, titan, other } = crowd();
		expect(submit(world, "p", runner.words[0])).toMatchObject({ ok: true });
		const types = drainEvents(world).map((e) => e.type);
		expect(types.filter((t) => t === "exploded")).toHaveLength(2);
		expect(pincer.words).toHaveLength(CONFIG.enemy.pincer.words - 1);
		expect(titan.words).toHaveLength(CONFIG.enemy.titan.words);
		expect(world.enemies.has(other.id)).toBe(false);
		expect(player.kills).toBe(2);
	});

	it("make the enemies they catch flinch away and drop their attack", () => {
		const { world, runner, pincer } = crowd();
		pincer.stunnedUntil = 0;
		pincer.attack = { phase: "windup", until: world.time + 1 };
		const before = pincer.pos.x;
		submit(world, "p", runner.words[0]);
		expect(drainEvents(world)).toContainEqual({
			type: "blasted",
			enemyId: pincer.id,
		});
		expect(pincer.pos.x).toBeGreaterThan(before);
		expect(pincer.stunnedUntil).toBeGreaterThan(world.time);
		expect(pincer.attack.phase).toBe("cooldown");
	});

	it("take two words off an enemy caught by two of them", () => {
		const { world, runner, pincer, other } = crowd();
		other.pos = vec(7.5, 6.5);
		submit(world, "p", runner.words[0]);
		expect(world.enemies.has(other.id)).toBe(false);
		expect(pincer.words).toHaveLength(CONFIG.enemy.pincer.words - 2);
	});

	it("destroy holograms beside them, and score nothing when worn out", () => {
		const wornOutBlast = (seed: number) => {
			const world = createWorld({ seed, mode: "single", map: arena() });
			world.wave.nextWaveAt = Number.POSITIVE_INFINITY;
			const player = addPlayer(world, "p", "P");
			const runner = spawnEnemy(world, "runner", 1, vec(6.4, 5.5));
			runner.bitesLeft = 1;
			const pincer = spawnEnemy(world, "pincer", 1, vec(7.4, 5.5));
			pincer.words = pincer.words.slice(0, 1);
			const hologram = spawnEnemy(world, "runner", 1, vec(6.4, 6.5), {
				projectedBy: "e0",
			});
			for (const e of [pincer, hologram]) e.stunnedUntil = Infinity;
			while (world.enemies.has(runner.id)) step(world, DT);
			return { world, player, pincer, hologram };
		};
		const blasts = Array.from({ length: 20 }, (_, seed) =>
			wornOutBlast(seed),
		).filter(({ world, pincer }) => !world.enemies.has(pincer.id));
		expect(blasts.length).toBeGreaterThan(0);
		for (const { world, player, hologram } of blasts) {
			expect(world.enemies.has(hologram.id)).toBe(false);
			expect(player).toMatchObject({ kills: 0, score: 0 });
		}
	});

	it("only hurt players when they wear out, and not every time", () => {
		const outcomes = Array.from({ length: 600 }, (_, seed) => {
			const world = createWorld({ seed, mode: "single", map: arena() });
			world.wave.nextWaveAt = Number.POSITIVE_INFINITY;
			addPlayer(world, "p", "P");
			const runner = spawnEnemy(world, "runner", 1, vec(4.5, 5.5));
			runner.bitesLeft = 1;
			return run(world, 2)
				.filter((e) => e.type === "playerHit")
				.map((e) => e.source)
				.join();
		});
		const blasts = outcomes.filter((o) => o === "bite,blast").length;
		const { wornOutChance } = CONFIG.enemy.runner.explosion;
		expect(blasts / outcomes.length).toBeCloseTo(wornOutChance, 1);
		expect(outcomes.every((o) => o === "bite" || o === "bite,blast")).toBe(
			true,
		);
	});
});

describe("how long enemies last", () => {
	const spawnAndForget = (world: World, kind: EnemyKind) => {
		const enemy = spawnEnemy(world, kind, 1, vec(5.5, 5.5));
		world.enemies.delete(enemy.id);
		return enemy;
	};
	const share = <T>(items: readonly T[], value: T) =>
		items.filter((item) => item === value).length / items.length;

	it("give a runner one to four bites, mostly one", () => {
		const world = quietWorld();
		const bites = Array.from(
			{ length: 2000 },
			() => spawnAndForget(world, "runner").bitesLeft,
		);
		CONFIG.enemy.runner.biteOdds.forEach((odds, i) => {
			expect(share(bites, i + 1)).toBeCloseTo(odds, 1);
		});
	});

	it("let some jammers and titans keep following, and nothing else", () => {
		const world = quietWorld();
		const follows = (kind: "jammer" | "titan" | "pincer") =>
			Array.from({ length: 2000 }, () => spawnAndForget(world, kind).follows);
		const { share: followers } = CONFIG.enemy.followers;
		expect(share(follows("jammer"), true)).toBeCloseTo(followers, 1);
		expect(share(follows("titan"), true)).toBeCloseTo(followers, 1);
		expect(follows("pincer")).not.toContain(true);
	});
});

describe("jammer enemies", () => {
	const { zone, standOff, maxHolograms, projectEvery } = CONFIG.enemy.jammer;
	const hologramsIn = (world: World) =>
		[...world.enemies.values()].filter((e) => e.projectedBy !== null);

	function facingJammer(mode: GameMode = "single") {
		const world = quietWorld(mode);
		const player = addPlayer(world, "p", "P");
		const jammer = spawnEnemy(world, "jammer", 1, vec(0.5, 5.5));
		return { world, player, jammer };
	}

	it("jam whoever stands in their zone until they die", () => {
		const { world, player, jammer } = facingJammer();
		const jammed = () => isJammed(snapshot(world, "p"), "p");
		player.pos = vec(jammer.pos.x + zone + 0.1, jammer.pos.y);
		expect(jammed()).toBe(false);
		player.pos = vec(jammer.pos.x + zone - 0.1, jammer.pos.y);
		expect(jammed()).toBe(true);
		for (const word of [...jammer.words]) submit(world, "p", word);
		expect(jammed()).toBe(false);
	});

	it("stop at a distance and never hurt the player", () => {
		const { world, player, jammer } = facingJammer();
		run(world, 20);
		const away = Math.hypot(
			jammer.pos.x - player.pos.x,
			jammer.pos.y - player.pos.y,
		);
		expect(away).toBeGreaterThan(standOff - 0.5);
		expect(away).toBeLessThanOrEqual(standOff + 0.5);
		expect(player.hp).toBe(CONFIG.player.maxHp);
	});

	it("project one hologram at a time, up to a limit", () => {
		const { world } = facingJammer();
		step(world, DT);
		expect(hologramsIn(world)).toHaveLength(1);
		run(world, projectEvery / 2);
		for (const hologram of hologramsIn(world))
			hologram.stunnedUntil = Number.POSITIVE_INFINITY;
		expect(hologramsIn(world).length).toBeLessThanOrEqual(1);
		for (let i = 0; i < 6 * projectEvery * CONFIG.tickRate; i++) {
			step(world, DT);
			for (const hologram of hologramsIn(world))
				hologram.stunnedUntil = Number.POSITIVE_INFINITY;
			expect(hologramsIn(world).length).toBeLessThanOrEqual(maxHolograms);
		}
		expect(hologramsIn(world)).toHaveLength(maxHolograms);
	});

	it("project nothing at a player behind a wall", () => {
		const rows = OPEN_ROWS.map((row) => `${row.slice(0, 3)}#${row.slice(4)}`);
		const world = quietWorld("single", {
			...arena(rows),
			slots: [vec(9, 9)],
			portals: [vec(11, 11)],
		});
		addPlayer(world, "p", "P");
		spawnEnemy(world, "jammer", 1, vec(0.5, 5.5));
		run(world, 2);
		expect(hologramsIn(world)).toEqual([]);
	});

	it("give holograms misspelt words that score nothing", () => {
		const { world, player } = facingJammer();
		step(world, DT);
		const [hologram] = hologramsIn(world);
		drainEvents(world);
		expect(poolWords("misspelt")).toContain(hologram?.words[0]?.text);
		expect(submit(world, "p", hologram?.words[0]).ok).toBe(true);
		expect(player).toMatchObject({ kills: 0, score: 0 });
		expect(drainEvents(world).map((e) => e.type)).toEqual([
			"shot",
			"hologramVanished",
		]);
	});

	it("send holograms that vanish on reaching the player, without harm", () => {
		const { world, player } = facingJammer();
		const events = run(world, 5);
		const types = events.map((e) => e.type);
		expect(types).toContain("hologramVanished");
		expect(types).not.toContain("playerHit");
		expect(types).not.toContain("enemyDied");
		expect(player.hp).toBe(CONFIG.player.maxHp);
	});

	it("take their holograms with them", () => {
		const { world, jammer } = facingJammer();
		const other = spawnEnemy(world, "runner", 1, vec(11.5, 11.5));
		step(world, DT);
		expect(hologramsIn(world)).toHaveLength(1);
		for (const word of [...jammer.words]) submit(world, "p", word);
		expect([...world.enemies.values()]).toEqual([other]);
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
