import { describe, expect, it } from "vitest";
import { parseName, parseRoomCode, parseSubmission, roomCode } from "./index";

describe("room codes", () => {
	it("reads back the codes it makes", () => {
		for (let seed = 0; seed < 24; seed++) {
			const code = roomCode((n) => (seed * 7) % n);
			expect(code).toHaveLength(6);
			expect(parseRoomCode(code)).toBe(code);
		}
	});

	it("forgives case, spaces and dashes", () => {
		expect(parseRoomCode(" abc-xyz ")).toBe("ABCXYZ");
	});

	it.each(["", "ABCDE", "ABCDEFG", "ABCDE1", "ABCDEO"])(
		"turns down %j",
		(text) => {
			expect(parseRoomCode(text)).toBeNull();
		},
	);
});

describe("parseName", () => {
	it("trims, shortens and strips control characters", () => {
		expect(parseName("  Ada\u0000\n ")).toBe("Ada");
		expect(parseName("x".repeat(40))).toHaveLength(16);
	});

	it.each([undefined, 7, "", "   "])("falls back to a default for %j", (v) => {
		expect(parseName(v)).toBe("Bot");
	});
});

describe("parseSubmission", () => {
	const word = { seq: 1, wordId: "w1", text: "bolt" };

	it("keeps only the fields it knows", () => {
		const keystrokes = { correct: 4, wrong: 1 };
		expect(parseSubmission({ ...word, extra: true })).toEqual(word);
		expect(parseSubmission({ ...word, keystrokes })).toEqual({
			...word,
			keystrokes,
		});
	});

	it.each([
		null,
		"bolt",
		{ ...word, seq: "1" },
		{ ...word, wordId: 4 },
		{ ...word, text: "x".repeat(65) },
		{ ...word, keystrokes: 4 },
		{ ...word, keystrokes: { correct: 4 } },
	])("turns down %j", (value) => {
		expect(parseSubmission(value)).toBeNull();
	});
});
