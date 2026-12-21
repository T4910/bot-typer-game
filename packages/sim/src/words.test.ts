import { describe, expect, it } from "vitest";
import { CONFIG } from "./config";
import { createRng } from "./rng";
import {
	pickWord,
	poolWords,
	prefixConflict,
	RESERVED_WORDS,
	STICKY_SENTENCES,
	type WordPool,
} from "./words";

describe("word pools", () => {
	it.each<[WordPool, number, number]>([
		["floor", 3, 5],
		["tier1", 4, 6],
		["tier2", 6, 9],
		["tier3", 9, 16],
		["revive", 10, 16],
		["misspelt", 4, 5],
	])("%s words are %i-%i lowercase letters", (pool, min, max) => {
		const words = poolWords(pool);
		expect(words.length).toBeGreaterThan(100);
		for (const w of words) {
			expect(w).toMatch(/^[a-z]+$/);
			expect(w.length).toBeGreaterThanOrEqual(min);
			expect(w.length).toBeLessThanOrEqual(max);
			expect(RESERVED_WORDS.some((r) => prefixConflict(r, w))).toBe(false);
		}
	});
});

describe("misspelt words", () => {
	const real = new Set(
		(["floor", "tier1"] as const).flatMap((pool) => poolWords(pool)),
	);

	it("are never real words, even ones the game doesn't use itself", () => {
		const unused = ["eats", "fried", "stain", "clam", "cola", "warp", "spilt"];
		const wrong = poolWords("misspelt").filter(
			(w) => real.has(w) || unused.includes(w),
		);
		expect(wrong).toEqual([]);
	});

	it("are one swap of neighbouring letters away from a real word", () => {
		const swapped = (w: string, i: number) =>
			w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2);
		const strays = poolWords("misspelt").filter(
			(w) =>
				![1, 2, 3].some((i) => i < w.length - 1 && real.has(swapped(w, i))),
		);
		expect(strays).toEqual([]);
		expect(poolWords("misspelt")).toContain("wrold");
	});
});

describe("sticky sentences", () => {
	it("are 25-35 letters long, lowercase words with single spaces, and all different", () => {
		expect(new Set(STICKY_SENTENCES).size).toBe(STICKY_SENTENCES.length);
		for (const sentence of STICKY_SENTENCES) {
			expect(sentence).toMatch(/^[a-z]+( [a-z]+)+$/);
			expect(sentence.length).toBeGreaterThanOrEqual(25);
			expect(sentence.length).toBeLessThanOrEqual(35);
		}
	});

	it("can be typed at any speed, as their budget is not refilled while the world stands still", () => {
		const longest = Math.max(...STICKY_SENTENCES.map((s) => s.length));
		expect(longest).toBeLessThanOrEqual(CONFIG.input.burstLetters);
	});
});

describe("pickWord", () => {
	it("never picks a word that is a prefix of, or prefixed by, a taken word", () => {
		const rng = createRng(1);
		const taken: string[] = [];
		for (let i = 0; i < 150; i++) {
			const pool: WordPool = i % 3 === 0 ? "tier2" : "floor";
			const word = pickWord(rng, pool, { taken });
			expect(taken.some((t) => prefixConflict(t, word))).toBe(false);
			taken.push(word);
		}
	});

	it("blocks cat / catastrophe style pairs", () => {
		expect(prefixConflict("cat", "catastrophe")).toBe(true);
		expect(prefixConflict("catastrophe", "cat")).toBe(true);
		expect(prefixConflict("car", "cat")).toBe(false);
	});

	it("prefers first letters not used nearby", () => {
		const rng = createRng(5);
		const nearby = ["apple", "bread", "cloud", "dream", "eagle"];
		const picks = Array.from({ length: 30 }, () =>
			pickWord(rng, "floor", { taken: nearby, nearby }),
		);
		const clashes = picks.filter((w) =>
			nearby.some((n) => n[0] === w[0]),
		).length;
		expect(clashes).toBeLessThan(3);
	});

	it("is deterministic for a seed", () => {
		const a = createRng(9);
		const b = createRng(9);
		for (let i = 0; i < 10; i++) {
			expect(pickWord(a, "tier1", { taken: [] })).toBe(
				pickWord(b, "tier1", { taken: [] }),
			);
		}
	});
});
