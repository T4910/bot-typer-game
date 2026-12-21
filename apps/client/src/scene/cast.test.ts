import { describe, expect, it } from "vitest";
import { applyEvent } from "../game/events";
import { markAction } from "../game/runtime";
import { testRuntime } from "../game/test-runtime";
import { castOf, robotPose, sameCast } from "./cast";
import { VANISH_TIME } from "./hologram";

describe("castOf", () => {
	it("lists a dying enemy once, as dying, even while the snapshot still has it", () => {
		const runtime = testRuntime();
		const enemy = {
			id: "e1",
			kind: "pincer" as const,
			tier: 1 as const,
			projectedBy: null,
			x: 3,
			y: 3,
			facing: 0,
			words: [],
			attack: "ready" as const,
			aimAt: null,
			stunned: false,
		};
		runtime.views = {
			...runtime.views,
			snapshot: { ...runtime.views.snapshot, enemies: [enemy] },
		};
		runtime.dying.set("e1", {
			kind: "pincer",
			projectedBy: null,
			pose: { x: 3, y: 3, facing: 0 },
			born: 0,
		});
		expect(castOf(runtime).map((m) => m.id)).toEqual(["you", "e1"]);
	});
});

describe("sameCast", () => {
	it("matches casts with the same members in the same order", () => {
		const you = { id: "you", kind: "player" as const, projectedBy: null };
		const a = [you];
		expect(sameCast(a, [{ ...you }])).toBe(true);
		expect(sameCast(a, [{ ...you, id: "e1", kind: "gunner" }])).toBe(false);
		expect(sameCast(a, [])).toBe(false);
	});
});

describe("robotPose", () => {
	it("shows a dying robot downed and fully damaged", () => {
		const runtime = testRuntime();
		runtime.dying.set("e1", {
			kind: "gunner",
			projectedBy: null,
			pose: { x: 0, y: 0, facing: 0 },
			born: 0,
		});
		expect(robotPose(runtime, "e1")).toMatchObject({
			downed: true,
			vanish: 0,
			damage: 1,
			moving: false,
		});
	});

	it("aims a player at what they just shot", () => {
		const runtime = testRuntime();
		applyEvent(runtime, {
			type: "shot",
			playerId: "you",
			enemyId: "e1",
			wordId: "w1",
			from: { x: 0, y: 0 },
			to: { x: 4, y: 6 },
		});
		expect(robotPose(runtime, "you").aimAt).toEqual({ x: 4, y: 6 });
		expect(robotPose(runtime, "mate").aimAt).toBeNull();
	});

	it("passes the exact time of the last action of each kind", () => {
		const runtime = testRuntime();
		runtime.clock = 2.5;
		markAction(runtime, "you", "fire");
		runtime.clock = 3;
		expect(robotPose(runtime, "you")).toMatchObject({
			clock: 3,
			fireAt: 2.5,
			hitAt: null,
			attackAt: null,
		});
	});

	it("scales damage from intact to one word left", () => {
		const runtime = testRuntime();
		const enemy = (words: number) => ({
			id: "e1",
			kind: "pincer" as const,
			tier: 1 as const,
			projectedBy: null,
			x: 0,
			y: 0,
			facing: 0,
			words: Array.from({ length: words }, (_, i) => ({
				id: `w${i}`,
				text: `word${i}`,
			})),
			attack: "ready" as const,
			aimAt: null,
			stunned: false,
		});
		const damageWith = (words: number) => {
			runtime.views = {
				...runtime.views,
				enemies: new Map([["e1", enemy(words)]]),
			};
			return robotPose(runtime, "e1").damage;
		};
		expect([damageWith(3), damageWith(2), damageWith(1)]).toEqual([0, 0.5, 1]);
	});

	it("shows a one-word enemy intact until it dies", () => {
		const runtime = testRuntime();
		const runner = {
			id: "e1",
			kind: "runner" as const,
			tier: 1 as const,
			projectedBy: null,
			x: 0,
			y: 0,
			facing: 0,
			words: [{ id: "w1", text: "word" }],
			attack: "ready" as const,
			aimAt: null,
			stunned: false,
		};
		runtime.views = { ...runtime.views, enemies: new Map([["e1", runner]]) };
		expect(robotPose(runtime, "e1").damage).toBe(0);
	});

	it("fades a hologram in, and out again without a death", () => {
		const runtime = testRuntime();
		applyEvent(runtime, {
			type: "enemySpawned",
			enemyId: "h1",
			projectedBy: "e1",
			releasedFrom: null,
			pos: { x: 1, y: 1 },
		});
		const vanish = () => robotPose(runtime, "h1").vanish;
		expect(vanish()).toBe(1);
		runtime.clock += VANISH_TIME;
		expect(vanish()).toBe(0);
		applyEvent(runtime, {
			type: "hologramVanished",
			enemyId: "h1",
			projectedBy: "e1",
			pos: { x: 1, y: 1 },
		});
		runtime.clock += VANISH_TIME / 2;
		expect(vanish()).toBeCloseTo(0.5);
		expect(robotPose(runtime, "h1").downed).toBe(false);
	});
});
