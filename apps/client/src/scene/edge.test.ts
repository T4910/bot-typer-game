import { describe, expect, it } from "vitest";
import { ENEMY_INSET, MATE_INSET, pinToEdge } from "./edge";

const SIZE = { width: 1000, height: 600 };
const INSET = { x: 50, y: 50 };
const DIRECTIONS = Array.from({ length: 72 }, (_, i) => (i * Math.PI) / 36);

const towards = (angle: number, size: typeof SIZE) => ({
	x: size.width / 2 + Math.cos(angle) * 5000,
	y: size.height / 2 + Math.sin(angle) * 5000,
});

describe("pinning to the edge", () => {
	it("stops at the side nearest the point", () => {
		const right = pinToEdge({ x: 2000, y: 300 }, SIZE, INSET);
		expect(right.x).toBeCloseTo(950);
		expect(right.y).toBeCloseTo(300);
		expect(right.angle).toBeCloseTo(0);

		const above = pinToEdge({ x: 500, y: -900 }, SIZE, INSET);
		expect(above.x).toBeCloseTo(500);
		expect(above.y).toBeCloseTo(50);
	});

	it.each([
		{ width: 800, height: 600 },
		{ width: 1000, height: 600 },
		{ width: 1280, height: 720 },
		{ width: 1920, height: 1080 },
	])(
		"keeps labels their full inset from a $width×$height screen's edges",
		(size) => {
			for (const inset of [ENEMY_INSET, MATE_INSET])
				for (const angle of DIRECTIONS) {
					const pin = pinToEdge(towards(angle, size), size, inset);
					const fromSide = Math.min(pin.x, size.width - pin.x);
					const fromTop = Math.min(pin.y, size.height - pin.y);
					expect(fromSide).toBeGreaterThan(inset.x - 0.001);
					expect(fromTop).toBeGreaterThan(inset.y - 0.001);
				}
		},
	);

	it("leaves room for the widest labels the stylesheet allows", () => {
		const halfLabel = { x: 73.1, y: 32.3 };
		expect(ENEMY_INSET.x).toBeGreaterThan(halfLabel.x);
		expect(ENEMY_INSET.y).toBeGreaterThan(halfLabel.y);
		expect(MATE_INSET.x).toBeGreaterThan(ENEMY_INSET.x + 2 * halfLabel.x);
		expect(MATE_INSET.y).toBeGreaterThan(ENEMY_INSET.y + 2 * halfLabel.y);
	});

	it.each([
		{ width: 300, height: 300 },
		{ width: 200, height: 120 },
		{ width: 60, height: 40 },
	])("still points the right way on a $width×$height screen", (size) => {
		for (const inset of [ENEMY_INSET, MATE_INSET])
			for (const angle of DIRECTIONS) {
				const pin = pinToEdge(towards(angle, size), size, inset);
				const dx = pin.x - size.width / 2;
				const dy = pin.y - size.height / 2;
				expect(Math.hypot(dx, dy)).toBeGreaterThan(5);
				expect(Math.cos(Math.atan2(dy, dx) - angle)).toBeCloseTo(1);
				expect(Math.abs(dx)).toBeLessThanOrEqual(size.width / 2);
				expect(Math.abs(dy)).toBeLessThanOrEqual(size.height / 2);
			}
	});
});
