import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import { dist, vec } from "../vec";
import { fireBullet } from "./bullets";
import { spawnEnemy } from "./enemies";
import { addPlayer } from "./players";
import { isJammed, isStandingStill, snapshot, typableWords } from "./snapshot";
import {
	chargesIn,
	drainEvents,
	type Enemy,
	type GameMode,
	type Player,
	type World,
} from "./state";
import { step } from "./step";
import { arena, DT, quietWorld, run, submit } from "./test-world";

const { sticky: STICKY } = CONFIG;

const WIDE = Array.from({ length: 30 }, () => ".".repeat(30));

/** Three pincers around a hurt player who has one charge. */
function cornered(mode: GameMode = "single") {
	const world = quietWorld(mode, arena(WIDE));
	const player = addPlayer(world, "p", "P");
	player.hp = STICKY.maxHp;
	player.lastHurtAt = Number.POSITIVE_INFINITY;
	player.stickyCharges = 1;
	const enemies = [vec(2, 5.5), vec(9, 5.5), vec(5.5, 9)].map((at) =>
		spawnEnemy(world, "pincer", 1, at),
	);
	step(world, DT);
	drainEvents(world);
	return { world, player, enemies };
}

const view = (world: World, id = "p") => snapshot(world, id);
const offer = (world: World) => view(world).sticky.offer;

function typePrompt(world: World, { id, sticky }: Player) {
	if (sticky.phase === "idle") throw new Error("nothing to type");
	return submit(world, id, sticky.word);
}

describe("sticky charges", () => {
	it("grow by one every three waves", () => {
		expect([0, 1, 3, 4, 6, 7, 9, 10].map(chargesIn)).toEqual([
			0, 0, 0, 1, 1, 2, 2, 3,
		]);
	});

	it("are refilled by a new wave without carrying over, also for a newcomer", () => {
		const { world, player } = cornered();
		player.stickyCharges = 5;
		Object.assign(world.wave, { number: 3, nextWaveAt: world.time });
		step(world, DT);
		expect(player.stickyCharges).toBe(1);
		expect(addPlayer(world, "q", "Q").stickyCharges).toBe(1);
	});
});

describe("the sticky offer", () => {
	it("is made to a hurt, surrounded player with a charge", () => {
		const { world } = cornered();
		expect(offer(world)?.text).toBe("sticky");
		expect(typableWords(view(world), "p")).toContainEqual(offer(world));
	});

	it.each<[string, (player: Player, enemy: Enemy, world: World) => void]>([
		[
			"healthy",
			(player) => {
				player.hp = STICKY.maxHp + 1;
			},
		],
		[
			"out of charges",
			(player) => {
				player.stickyCharges = 0;
			},
		],
		[
			"less crowded",
			(_, enemy) => {
				enemy.pos = vec(20, 20);
			},
		],
		[
			"crowded only with a hologram's help",
			(_, enemy, world) => {
				world.enemies.delete(enemy.id);
				spawnEnemy(world, "runner", 1, vec(6.5, 7), { projectedBy: "none" });
			},
		],
	])("ends once the player is %s", (_, change) => {
		const { world, player, enemies } = cornered();
		change(player, enemies[0] as Enemy, world);
		step(world, DT);
		expect(offer(world)).toBeNull();
	});

	it("keeps the same word while it lasts", () => {
		const { world } = cornered();
		const before = offer(world);
		step(world, DT);
		expect(offer(world)).toEqual(before);
	});
});

describe("a sticky sentence", () => {
	it("destroys every enemy in reach, and scores them", () => {
		const { world, player } = cornered();
		const far = spawnEnemy(world, "pincer", 1, vec(25, 25));
		const jammer = spawnEnemy(world, "jammer", 1, vec(12, 12));
		spawnEnemy(world, "runner", 1, vec(13, 13), { projectedBy: jammer.id });
		expect(typePrompt(world, player)).toEqual({ ok: true, kind: "sticky" });
		expect(player.stickyCharges).toBe(0);
		expect(typePrompt(world, player).ok).toBe(true);
		expect([...world.enemies.keys()]).toEqual([far.id]);
		expect(player.kills).toBe(4);
		expect(player.score).toBeGreaterThan(0);
		const types = drainEvents(world).map((e) => e.type);
		expect(types).toEqual(
			expect.arrayContaining(["stickyStarted", "stickyBlast", "enemyDied"]),
		);
	});

	it("lets a titan's passengers out", () => {
		const { world, player } = cornered();
		spawnEnemy(world, "titan", 3, vec(12, 12));
		typePrompt(world, player);
		typePrompt(world, player);
		run(world, CONFIG.enemy.titan.opensAfter + DT);
		expect(world.enemies.size).toBe(CONFIG.enemy.titan.passengers.length);
	});

	it("is all that can be typed, and ignores the jammer's zone", () => {
		const { world, player } = cornered();
		spawnEnemy(world, "jammer", 1, vec(9, 9));
		const [floorWord] = player.floorWords;
		expect(isJammed(view(world), "p")).toBe(true);
		typePrompt(world, player);
		expect(isJammed(view(world), "p")).toBe(false);
		const words = typableWords(view(world), "p");
		expect(words.map((w) => w.text)).toEqual([
			view(world).sticky.sentence?.text,
		]);
		expect(submit(world, "p", floorWord)).toEqual({
			ok: false,
			reason: "unknown-word",
		});
	});

	it("doesn't count towards speed or accuracy", () => {
		const { world, player } = cornered();
		typePrompt(world, player);
		typePrompt(world, player);
		expect(player.lettersTyped).toBe(0);
	});

	it("stops the world without a limit when playing alone", () => {
		const { world, player } = cornered();
		typePrompt(world, player);
		drainEvents(world);
		const before = view(world);
		expect(isStandingStill(before)).toBe(true);
		expect(before.sticky.sentence?.timeLeft).toBeNull();
		expect(run(world, 60)).toEqual([]);
		expect(view(world)).toEqual(before);
	});
});

describe("a sticky sentence in co-op", () => {
	it("stops only its player, whom nothing hurts or follows", () => {
		const { world, player, enemies } = cornered("coop");
		const mate = addPlayer(world, "q", "Q");
		mate.pos = vec(18.5, 18.5);
		mate.hp = Number.POSITIVE_INFINITY;
		submit(world, "p", player.floorWords[0]);
		typePrompt(world, player);
		const { players, sticky } = view(world, "q");
		expect(players.map((p) => p.stuck)).toEqual([true, false]);
		expect(sticky.sentence).toBeNull();
		const before = { ...player.pos };
		run(world, 5);
		expect(player.hp).toBe(STICKY.maxHp);
		expect(dist(player.pos, before)).toBeLessThan(0.1);
		for (const { pos } of enemies)
			expect(dist(pos, mate.pos)).toBeLessThan(dist(before, mate.pos) - 3);
		expect(typableWords(view(world, "q"), "q").length).toBeGreaterThan(1);
	});

	it("lets bullets fly past its player", () => {
		const { world, player, enemies } = cornered("coop");
		const [gunner] = enemies as [Enemy];
		typePrompt(world, player);
		fireBullet(world, gunner, player.pos);
		const events = run(world, 1.5);
		expect(events.map((e) => e.type)).not.toContain("playerHit");
		expect([...world.bullets.values()][0]?.pos.x).toBeGreaterThan(
			player.pos.x + 1,
		);
	});

	it("runs out after its time, with the charge spent and nothing destroyed", () => {
		const { world, player } = cornered("coop");
		typePrompt(world, player);
		const events = run(world, STICKY.coopTimeLimit - 0.1);
		expect(events.map((e) => e.type)).not.toContain("stickyFailed");
		expect(view(world).sticky.sentence?.timeLeft).toBeCloseTo(0.1, 1);
		expect(run(world, 0.2)).toContainEqual({
			type: "stickyFailed",
			playerId: "p",
		});
		expect(world.enemies.size).toBe(3);
		expect(player).toMatchObject({ stickyCharges: 0 });
		expect(offer(world)).toBeNull();
	});

	it("calls off strikes that were about to land, so none hits as it ends", () => {
		const { world, player, enemies } = cornered("coop");
		const [enemy] = enemies as [Enemy];
		enemy.attack = { phase: "windup", until: world.time + 0.1 };
		typePrompt(world, player);
		step(world, DT);
		expect(enemy.attack.phase).toBe("ready");
	});
});
