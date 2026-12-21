import { describe, expect, it } from "vitest";
import { firstCircleHit, pointAlong } from "./sweep";
import { vec } from "./vec";

describe("firstCircleHit", () => {
	it("finds the entry point", () => {
		const t = firstCircleHit(vec(0, 0), vec(4, 0), vec(2, 0), 0.5);
		expect(t).toBeCloseTo(1.5 / 4);
		expect(pointAlong(vec(0, 0), vec(4, 0), t ?? 0)).toEqual(vec(1.5, 0));
	});

	it("is zero when starting inside and null when missing or falling short", () => {
		expect(firstCircleHit(vec(2, 0), vec(4, 0), vec(2, 0), 0.5)).toBe(0);
		expect(firstCircleHit(vec(0, 2), vec(4, 2), vec(2, 0), 0.5)).toBeNull();
		expect(firstCircleHit(vec(0, 0), vec(1, 0), vec(2, 0), 0.5)).toBeNull();
		expect(firstCircleHit(vec(0, 0), vec(0, 0), vec(2, 0), 0.5)).toBeNull();
	});
});
