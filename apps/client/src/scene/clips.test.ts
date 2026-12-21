import {
	AnimationClip,
	AnimationMixer,
	Object3D,
	VectorKeyframeTrack,
} from "three";
import { describe, expect, it } from "vitest";
import {
	chooseClip,
	DEFAULT_ONE_SHOT,
	layerShot,
	needsRestart,
	type PlayingClip,
	stepClips,
} from "./clips";
import type { RobotPose } from "./robot";

const lengths = new Map([
	["fire", 0.3],
	["hit", 0.33],
]);

const pose = (overrides: Partial<RobotPose> = {}): RobotPose => ({
	moving: false,
	downed: false,
	damage: 0,
	aimAt: null,
	clock: 10,
	fireAt: null,
	hitAt: null,
	attackAt: null,
	openAt: null,
	emptied: false,
	vanish: 0,
	...overrides,
});

describe("chooseClip", () => {
	it("prefers death, then hit, then the strike, then locomotion", () => {
		expect(
			chooseClip("player", pose({ downed: true, hitAt: 10 }), lengths).name,
		).toBe("death");
		expect(
			chooseClip("gunner", pose({ hitAt: 9.9, fireAt: 10 }), lengths).name,
		).toBe("hit");
		expect(chooseClip("gunner", pose({ fireAt: 9.9 }), lengths).name).toBe(
			"fire",
		);
		expect(
			chooseClip("pincer", pose({ attackAt: 9.9, fireAt: 10 }), lengths).name,
		).toBe("attack");
		expect(chooseClip("pincer", pose({ moving: true }), lengths).name).toBe(
			"walk",
		);
		expect(chooseClip("pincer", pose(), lengths).name).toBe("idle");
	});

	it("lets a dead titan lie before it breaks open", () => {
		const fallen = pose({ downed: true, openAt: 10.5 });
		expect(chooseClip("titan", fallen, lengths).name).toBe("death");
		expect(
			chooseClip("titan", { ...fallen, clock: 10.6 }, lengths),
		).toMatchObject({ name: "open", startedAt: 10.5 });
	});

	it("keeps a titan walking while it fires", () => {
		const firing = pose({ fireAt: 9.9, moving: true });
		expect(chooseClip("titan", firing, lengths).name).toBe("walk");
	});

	it("ends a one-shot when its own clip ends, falling back to a default length", () => {
		expect(
			chooseClip("player", pose({ fireAt: 9.71, moving: true }), lengths).name,
		).toBe("fire");
		expect(
			chooseClip("player", pose({ fireAt: 9.69, moving: true }), lengths).name,
		).toBe("walk");
		expect(
			chooseClip(
				"pincer",
				pose({ attackAt: 10 - DEFAULT_ONE_SHOT + 0.01 }),
				lengths,
			).name,
		).toBe("attack");
		expect(
			chooseClip("pincer", pose({ attackAt: 10 - DEFAULT_ONE_SHOT }), lengths)
				.name,
		).toBe("idle");
	});

	it("starts a one-shot exactly at its event time", () => {
		expect(
			chooseClip(
				"player",
				pose({ clock: 0.30000000000000004, hitAt: 0.1 }),
				lengths,
			).startedAt,
		).toBe(0.1);
	});
});

describe("needsRestart", () => {
	it("restarts a one-shot for a newer event, even one on the very next tick", () => {
		const first = chooseClip("player", pose({ clock: 1, hitAt: 1 }), lengths);
		const same = chooseClip("player", pose({ clock: 1.02, hitAt: 1 }), lengths);
		const next = chooseClip(
			"player",
			pose({ clock: 1.033, hitAt: 1.033 }),
			lengths,
		);
		expect(needsRestart(first, same)).toBe(false);
		expect(needsRestart(first, next)).toBe(true);
	});

	it("keeps looping and held clips running", () => {
		const walk = chooseClip("player", pose({ moving: true }), lengths);
		expect(
			needsRestart(
				walk,
				chooseClip("player", pose({ moving: true, clock: 11 }), lengths),
			),
		).toBe(false);
		expect(needsRestart(walk, chooseClip("player", pose(), lengths))).toBe(
			true,
		);
		const death = chooseClip("player", pose({ downed: true }), lengths);
		expect(
			needsRestart(
				death,
				chooseClip("player", pose({ downed: true, clock: 12 }), lengths),
			),
		).toBe(false);
	});
});

describe("layerShot", () => {
	it("starts a shot once, and drops it when the robot loses its aim", () => {
		const mixer = new AnimationMixer(new Object3D());
		const clips = [new AnimationClip("fire", 0.3, [])];
		const first = layerShot(mixer, clips, null, pose({ fireAt: 9.9 }));
		expect(first?.action.time).toBeCloseTo(0.1);
		expect(layerShot(mixer, clips, first, pose({ fireAt: 9.9 }))).toBe(first);
		expect(layerShot(mixer, clips, first, pose())).toBeNull();
		expect(first?.action.isRunning()).toBe(false);
	});
});

describe("stepClips", () => {
	const REST = 5;
	const hold = (name: string, y: number, duration: number) =>
		new AnimationClip(name, duration, [
			new VectorKeyframeTrack(".position", [0, duration], [0, y, 0, 0, y, 0]),
		]);
	const clips = [hold("idle", 1, 2), hold("fire", 2, 0.3)];
	const clipLengths = new Map(clips.map((c) => [c.name, c.duration]));

	it("never drops back to the rest pose between a one-shot and the next clip", () => {
		const bot = new Object3D();
		bot.position.y = REST;
		const mixer = new AnimationMixer(bot);
		let playing: PlayingClip | null = null;
		const dt = 1 / 60;
		const heights: number[] = [];
		for (let frame = 0; frame < 120; frame++) {
			const clock = frame * dt;
			const fireAt = clock >= 0.5 ? 0.5 : null;
			const choice = chooseClip("player", pose({ clock, fireAt }), clipLengths);
			playing = stepClips(
				mixer,
				clips,
				playing,
				choice,
				clock,
				frame === 0 ? 0 : dt,
			);
			heights.push(bot.position.y);
		}
		expect(Math.max(...heights)).toBeLessThanOrEqual(2 + 1e-9);
		expect(heights.some((y) => y > 1.5)).toBe(true);
		expect(heights.at(-1)).toBeCloseTo(1);
	});
});
