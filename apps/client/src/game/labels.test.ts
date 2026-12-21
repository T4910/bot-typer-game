import { CONFIG, type Snapshot } from "@bot-typer/sim";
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
	stuck: false,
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
			projectedBy: null,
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
	sticky: { charges: 0, offer: null, sentence: null },
});

const REACH = CONFIG.player.reviveRange;

const withAllyAt = (x: number): Snapshot => {
	const base = view("alive");
	return {
		...base,
		players: base.players.map((p) => (p.id === "ally" ? { ...p, x } : p)),
	};
};

const allyLabel = (snapshot: Snapshot) =>
	labelGroups(snapshot, "me").find((g) => g.key === "mate:ally");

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

	it("asks you to come closer until the revive word can be typed", () => {
		expect(allyLabel(withAllyAt(REACH + 0.1))).toMatchObject({
			hint: "come closer to revive",
			words: [],
		});
		expect(allyLabel(withAllyAt(REACH))).toMatchObject({
			hint: null,
			words: [{ text: "resuscitation" }],
		});
	});

	it("says when a teammate is typing a sticky sentence", () => {
		const base = view("alive");
		const ally = { ...player("ally", "alive"), stuck: true };
		const players = [player("me", "alive"), ally];
		expect(allyLabel({ ...base, players })?.hint).toBe("typing a way out");
	});

	it("offers no revive while you are down yourself", () => {
		expect(allyLabel(view("downed"))).toMatchObject({ hint: null, words: [] });
	});

	it("changes signature when a downed teammate comes into reach", () => {
		const far = labelGroups(withAllyAt(REACH + 0.1), "me");
		const near = labelGroups(withAllyAt(REACH), "me");
		expect(groupsSignature(far)).not.toBe(groupsSignature(near));
	});

	it("changes signature when a word is replaced", () => {
		const before = labelGroups(view("alive"), "me");
		const after = before.map((g) =>
			g.key === "enemy:e1" ? { ...g, words: g.words.slice(1) } : g,
		);
		expect(groupsSignature(after)).not.toBe(groupsSignature(before));
	});
});
