import type { Snapshot } from "@bot-typer/sim";
import { describe, expect, it } from "vitest";
import { lerpAngle, poses } from "./interpolate";

const view = (players: Snapshot["players"]): Snapshot => ({
	time: 0,
	mode: "single",
	phase: "playing",
	wave: 0,
	players,
	enemies: [],
	bullets: [],
	floor: { version: 0, words: [] },
	sticky: { charges: 0, offer: null, sentence: null },
});

const player = (id: string, x: number, facing: number) => ({
	id,
	name: id,
	x,
	y: 0,
	facing,
	moving: false,
	hp: 100,
	state: "alive" as const,
	stuck: false,
	reviveWord: null,
	score: 0,
	kills: 0,
	accuracy: 1,
	wpm: 0,
});

describe("lerpAngle", () => {
	it("turns the short way across ±π", () => {
		expect(lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5)).toBeCloseTo(Math.PI);
	});
});

describe("poses", () => {
	it("blends between snapshots and places newcomers at their current spot", () => {
		const prev = view([player("a", 0, 0)]);
		const curr = view([player("a", 2, 1), player("b", 5, 0)]);
		const out = poses({ prev, curr, alpha: 0.25 });
		expect(out.get("a")).toEqual({ x: 0.5, y: 0, facing: 0.25 });
		expect(out.get("b")).toEqual({ x: 5, y: 0, facing: 0 });
	});
});
