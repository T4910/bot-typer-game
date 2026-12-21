import { describe, expect, it } from "vitest";
import { capViews } from "./caps";

const show = (...args: Parameters<typeof capViews>) =>
	capViews(...args).map((c) => `${c.letter}:${c.state}`);

describe("capViews", () => {
	it("rests until its word is being typed", () => {
		expect(show("ab", null)).toEqual(["a:resting", "b:resting"]);
	});

	it("marks right letters and the one to press next", () => {
		expect(show("abc", { correct: 1, wrong: "" })).toEqual([
			"a:correct",
			"b:next",
			"c:resting",
		]);
	});

	it("shows wrong letters as typed, with nothing to press next", () => {
		expect(show("abcd", { correct: 1, wrong: "x" })).toEqual([
			"a:correct",
			"x:wrong",
			"c:resting",
			"d:resting",
		]);
	});

	it("counts the wrong letters that don't fit", () => {
		expect(show("abc", { correct: 1, wrong: "xyz" })).toEqual([
			"a:correct",
			"x:wrong",
			"+2:wrong",
		]);
	});
});
