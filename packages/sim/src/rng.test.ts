import { describe, expect, it } from "vitest";
import { createRng, hashSeed } from "./rng";
import { distToSegment, vec } from "./vec";

describe("createRng", () => {
	it("repeats the same sequence for the same seed", () => {
		const a = createRng(123);
		const b = createRng(123);
		expect(Array.from({ length: 5 }, a.next)).toEqual(
			Array.from({ length: 5 }, b.next),
		);
	});

	it("stays within range", () => {
		const rng = createRng(7);
		for (let i = 0; i < 1000; i++) {
			const f = rng.next();
			expect(f).toBeGreaterThanOrEqual(0);
			expect(f).toBeLessThan(1);
			const n = rng.int(5);
			expect(Number.isInteger(n) && n >= 0 && n < 5).toBe(true);
		}
	});

	it("shuffles in place into a permutation", () => {
		const items = [1, 2, 3, 4, 5, 6];
		const shuffled = createRng(3).shuffle([...items]);
		expect([...shuffled].sort()).toEqual(items);
	});

	it("refuses to pick from an empty list", () => {
		expect(() => createRng(1).pick([])).toThrow();
	});
});

describe("hashSeed", () => {
	it("is stable and spreads nearby strings", () => {
		expect(hashSeed("ABCDEF")).toBe(hashSeed("ABCDEF"));
		expect(hashSeed("ABCDEF")).not.toBe(hashSeed("ABCDEG"));
	});
});

describe("distToSegment", () => {
	it("measures to the nearest point, clamped to the ends", () => {
		const a = vec(0, 0);
		const b = vec(2, 0);
		expect(distToSegment(vec(1, 1), a, b)).toBe(1);
		expect(distToSegment(vec(-1, 0), a, b)).toBe(1);
		expect(distToSegment(vec(3, 0), a, b)).toBe(1);
		expect(distToSegment(vec(1, 1), a, a)).toBeCloseTo(Math.SQRT2);
	});
});
