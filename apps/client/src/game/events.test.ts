import { CONFIG, type PlayerView } from "@bot-typer/sim";
import { describe, expect, it } from "vitest";
import { robotPose } from "../scene/cast";
import { VANISH_TIME } from "../scene/hologram";
import {
	applyEvent,
	BURST_LIFE,
	DEATH_TIME,
	expireEffects,
	LASER_LIFE,
	settleDying,
	WRECK_LIFE,
} from "./events";
import { pruneActions, toScene } from "./runtime";
import { testRuntime } from "./test-runtime";

const runtime = () => {
	const r = testRuntime();
	r.clock = 10;
	return r;
};

describe("applyEvent", () => {
	it("draws a laser and cues the shooter and target animations for a shot", () => {
		const r = runtime();
		applyEvent(r, {
			type: "shot",
			playerId: "you",
			enemyId: "e1",
			wordId: "w1",
			from: { x: 1, y: 2 },
			to: { x: 4, y: 6 },
		});
		expect(r.lasers).toHaveLength(1);
		expect(r.lasers[0]?.to.toArray()).toEqual([4, 0.8, 6]);
		expect(r.actions.get("you")?.fire).toBe(10);
		expect(r.actions.get("e1")?.hit).toBe(10);
	});

	it("starts a gunner's fire clip with its aim, and drops it when the gunner is hit", () => {
		const r = runtime();
		const at = { x: 1, y: 1 };
		applyEvent(r, { type: "aimStart", enemyId: "e1", from: at, to: at });
		expect(r.actions.get("e1")?.fire).toBe(10);
		r.clock = 10.5;
		applyEvent(r, {
			type: "shot",
			playerId: "you",
			enemyId: "e1",
			wordId: "w1",
			from: at,
			to: at,
		});
		expect(r.actions.get("e1")).toEqual({ hit: 10.5 });
	});

	it("plays the hit clip on an enemy a blast takes a word off", () => {
		const r = runtime();
		applyEvent(r, { type: "blasted", enemyId: "e1" });
		expect(r.actions.get("e1")).toEqual({ hit: 10 });
	});

	it("shakes the camera only when you are the one hit", () => {
		const r = runtime();
		const hit = {
			type: "playerHit",
			damage: 10,
			source: "claw",
			from: { x: 0, y: 0 },
		} as const;
		applyEvent(r, { ...hit, playerId: "someone" });
		expect(r.shakeUntil).toBe(0);
		applyEvent(r, { ...hit, playerId: "you" });
		expect(r.shakeUntil).toBeGreaterThan(10);
	});

	it("plays the death out before a destroyed enemy becomes debris", () => {
		const r = runtime();
		applyEvent(r, {
			type: "enemyDied",
			enemyId: "e1",
			kind: "gunner",
			tier: 1,
			pos: { x: 3, y: 3 },
			playerId: "you",
		});
		expect(r.dying.get("e1")?.kind).toBe("gunner");
		settleDying(r);
		expect(r.wrecks).toHaveLength(0);
		r.clock += DEATH_TIME;
		settleDying(r);
		expect(r.dying.size).toBe(0);
		expect(r.wrecks.map((w) => w.at.toArray())).toEqual([[3, 0, 3]]);
	});

	it("keeps a titan's shell until after its passengers have jumped out", () => {
		const r = runtime();
		applyEvent(r, {
			type: "enemyDied",
			enemyId: "t1",
			kind: "titan",
			tier: 3,
			pos: { x: 3, y: 3 },
			playerId: "you",
		});
		r.clock += CONFIG.enemy.titan.opensAfter;
		settleDying(r);
		expect(r.dying.has("t1")).toBe(true);
		expect(robotPose(r, "t1").emptied).toBe(true);
		applyEvent(r, {
			type: "enemySpawned",
			enemyId: "e2",
			projectedBy: null,
			releasedFrom: { x: 3, y: 3 },
			pos: { x: 5, y: 3 },
		});
		expect(r.leaps.get("e2")).toEqual({ from: { x: 3, y: 3 }, born: r.clock });
		r.clock += 2;
		settleDying(r);
		expect(r.dying.size).toBe(0);
		expect(r.wrecks.map((w) => w.kind)).toEqual(["titan"]);
	});

	it("lets a vanished hologram go without debris", () => {
		const r = runtime();
		applyEvent(r, {
			type: "hologramVanished",
			enemyId: "h1",
			projectedBy: "e1",
			pos: { x: 3, y: 3 },
		});
		settleDying(r);
		expect(r.dying.has("h1")).toBe(true);
		r.clock += VANISH_TIME;
		settleDying(r);
		expect(r.dying.size).toBe(0);
		expect(r.wrecks).toHaveLength(0);
	});

	it("forgets the cues of robots that are gone, but not of one still dying", () => {
		const r = runtime();
		const at = { x: 1, y: 1 };
		applyEvent(r, { type: "strikeStart", enemyId: "outrun" });
		applyEvent(r, { type: "strikeStart", enemyId: "dying" });
		applyEvent(r, {
			type: "enemyDied",
			enemyId: "dying",
			kind: "pincer",
			tier: 1,
			pos: at,
			playerId: "you",
		});
		r.actions.set("you", { fire: 10 });
		pruneActions(r);
		expect([...r.actions.keys()].sort()).toEqual(["dying", "you"]);
	});

	it("reports banners", () => {
		const r = runtime();
		expect(applyEvent(r, { type: "waveStarted", wave: 3 }).banner).toBe(
			"Wave 3",
		);
	});

	it("tells you which teammate went down", () => {
		const r = runtime();
		const you = r.views.players.get("you") as PlayerView;
		const players = new Map(r.views.players).set("ally", {
			...you,
			id: "ally",
			name: "Bo",
		});
		r.views = { ...r.views, players };
		const down = (playerId: string) =>
			applyEvent(r, { type: "playerDowned", playerId }).banner;
		expect(down("ally")).toBe("Bo is down");
		expect(down("you")).toBe("Downed — hold on");
	});

	it("counts a rejected word as a miss", () => {
		const r = runtime();
		applyEvent(r, { type: "rejected", wordId: "w1", reason: "unreachable" });
		expect(r.labels.getState().misses).toBe(1);
	});

	it("expires each effect after its own lifetime", () => {
		const r = runtime();
		const at = r.clock;
		applyEvent(r, {
			type: "shot",
			playerId: "you",
			enemyId: "e1",
			wordId: "w1",
			from: { x: 0, y: 0 },
			to: { x: 1, y: 1 },
		});
		r.wrecks.push({ id: "e1", kind: "pincer", at: toScene(1, 1), born: at });
		r.bursts.push({ at: toScene(1, 1), born: at, color: "red" });
		r.clock = at + LASER_LIFE + 0.01;
		expireEffects(r);
		expect([r.lasers.length, r.bursts.length, r.wrecks.length]).toEqual([
			0, 1, 1,
		]);
		r.clock = at + BURST_LIFE + 0.01;
		expireEffects(r);
		expect([r.bursts.length, r.wrecks.length]).toEqual([0, 1]);
		r.clock = at + WRECK_LIFE + 0.01;
		expireEffects(r);
		expect(r.wrecks).toHaveLength(0);
	});
});
