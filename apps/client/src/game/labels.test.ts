import type { Snapshot } from "@bot-typer/sim";
import { describe, expect, it } from "vitest";
import { groupsSignature, labelGroups } from "./labels";

const player = (id: string, state: "alive" | "downed") => ({
	id,
	name: id,
	x: 0,
	y: 0,
	facing: 0,
	moving: false,
	hp: state === "alive" ? 100 : 0,
	state,
	reviveWord:
		state === "downed" ? { id: `r-${id}`, text: "resuscitation" } : null,
	score: 0,
	kills: 0,
	accuracy: 1,
	wpm: 0,
});

const view = (me: "alive" | "downed"): Snapshot => ({
	time: 0,
	mode: "coop",
	phase: "playing",
	wave: 1,
	players: [player("me", me), player("ally", "downed")],
	enemies: [
		{
			id: "e1",
			kind: "pincer",
			tier: 2,
			x: 1,
			y: 1,
			facing: 0,
			words: [
				{ id: "w1", text: "alpha" },
				{ id: "w2", text: "bravo" },
			],
			attack: "ready",
			aimAt: null,
			stunned: false,
		},
	],
	bullets: [],
	floor: { version: 1, words: [{ id: "f1", text: "cat", x: 2, y: 2 }] },
});

describe("labelGroups", () => {
	it("stacks enemy words, and names teammates above their revive word", () => {
		const groups = labelGroups(view("alive"), "me");
		expect(groups.map((g) => g.key)).toEqual([
			"floor:f1",
			"enemy:e1",
			"mate:ally",
		]);
		expect(groups[1]?.words).toHaveLength(2);
		expect(groups[1]?.tier).toBe(2);
		expect(groups[2]).toMatchObject({
			title: "ally",
			words: [{ text: "resuscitation" }],
		});
	});

	it("hides your floor words and your own revive word while you are down", () => {
		const keys = labelGroups(view("downed"), "me").map((g) => g.key);
		expect(keys).toEqual(["enemy:e1", "mate:ally"]);
	});

	it("changes signature when a word is replaced", () => {
		const before = labelGroups(view("alive"), "me");
		const after = before.map((g) =>
			g.key === "enemy:e1" ? { ...g, words: g.words.slice(1) } : g,
		);
		expect(groupsSignature(after)).not.toBe(groupsSignature(before));
	});
});
