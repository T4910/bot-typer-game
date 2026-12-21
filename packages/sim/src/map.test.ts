import { describe, expect, it } from "vitest";
import { boundedCity } from "./city";
import {
	firstBlockedAlong,
	hasLineOfSight,
	isWalkable,
	tileAt,
	tileIndex,
} from "./map";
import { findPath } from "./path";
import { createRng } from "./rng";
import { gridMap } from "./test-grid";
import { vec } from "./vec";

describe("a map away from the world origin", () => {
	const map = { ...gridMap(["..#", "..."]), origin: vec(-10, 20) };

	it("is addressed in world coordinates", () => {
		expect(isWalkable(map, -10, 20)).toBe(true);
		expect(isWalkable(map, -8, 20)).toBe(false);
		expect(isWalkable(map, 0, 0)).toBe(false);
		expect(tileIndex(map, vec(-9, 21))).toBe(4);
		expect(tileAt(map, 4)).toEqual(vec(-9, 21));
	});

	it("is walked in world coordinates", () => {
		expect(findPath(map, vec(-9, 20), vec(-8, 21))).toEqual([
			vec(-9, 21),
			vec(-8, 21),
		]);
	});
});

describe("hasLineOfSight", () => {
	const map = gridMap([
		"....", //
		".#..",
		"....",
		"..#.",
	]);

	it("sees across open floor in both directions", () => {
		expect(hasLineOfSight(map, vec(0.5, 0.5), vec(3.5, 0.5))).toBe(true);
		expect(hasLineOfSight(map, vec(3.5, 0.5), vec(0.5, 0.5))).toBe(true);
	});

	it("catches a segment that only clips a wall's corner", () => {
		expect(hasLineOfSight(map, vec(0.5, 1.501), vec(1.501, 0.5))).toBe(false);
		expect(hasLineOfSight(map, vec(1.501, 0.5), vec(0.5, 1.501))).toBe(false);
	});

	it("catches very short segments that enter a wall", () => {
		expect(hasLineOfSight(map, vec(0.98, 1.5), vec(1.02, 1.5))).toBe(false);
	});

	it("blocks a segment threading exactly between two diagonal walls", () => {
		const diagonal = gridMap(["#.", ".#"]);
		expect(hasLineOfSight(diagonal, vec(1.5, 0.5), vec(0.5, 1.5))).toBe(false);
	});

	it("agrees in both directions when an endpoint sits on a tile corner", () => {
		const corner = gridMap(["#.", ".."]);
		const a = vec(0.5, 1.5);
		const b = vec(1, 1);
		expect(hasLineOfSight(corner, a, b)).toBe(hasLineOfSight(corner, b, a));
		expect(hasLineOfSight(corner, a, b)).toBe(true);
	});

	it("is symmetric for many random segments on a generated map", () => {
		const generated = boundedCity(5);
		const rng = createRng(11);
		const point = () =>
			vec(
				generated.origin.x + Math.round(rng.next() * generated.width * 4) / 4,
				generated.origin.y + Math.round(rng.next() * generated.height * 4) / 4,
			);
		for (let i = 0; i < 3000; i++) {
			const a = point();
			const b = point();
			expect(hasLineOfSight(generated, a, b)).toBe(
				hasLineOfSight(generated, b, a),
			);
		}
	});

	it("blocks an endpoint just inside cover", () => {
		const row = gridMap(["#."]);
		const a = vec(0.9999999, 0.5);
		const b = vec(1.5, 0.5);
		expect(hasLineOfSight(row, a, b)).toBe(false);
		expect(hasLineOfSight(row, b, a)).toBe(false);
	});

	it("stays symmetric right beside grid lines", () => {
		const nearLine = gridMap(["...", "...", ".#."]);
		const a = vec(1.5, 2);
		const b = vec(0.25, 1.9999999999);
		expect(hasLineOfSight(nearLine, a, b)).toBe(hasLineOfSight(nearLine, b, a));

		const generated = boundedCity(9);
		const rng = createRng(17);
		const offsets = [0, 1e-12, -1e-12, 1e-7, -1e-7, 0.5];
		const { origin, width, height } = generated;
		const coordinate = (start: number, size: number) =>
			start + rng.int(size + 1) + rng.pick(offsets);
		for (let i = 0; i < 5000; i++) {
			const p = vec(coordinate(origin.x, width), coordinate(origin.y, height));
			const q = vec(coordinate(origin.x, width), coordinate(origin.y, height));
			expect(hasLineOfSight(generated, p, q)).toBe(
				hasLineOfSight(generated, q, p),
			);
		}
	});

	it("treats a ray running exactly along a wall face as blocked, from either side", () => {
		const wallBelow = gridMap(["..", ".#"]);
		const wallAbove = gridMap([".#", ".."]);
		for (const map of [wallBelow, wallAbove]) {
			expect(hasLineOfSight(map, vec(0.5, 1), vec(1.5, 1))).toBe(false);
			expect(hasLineOfSight(map, vec(0.5, 0.5), vec(0.5, 1.5))).toBe(true);
		}
		expect(hasLineOfSight(wallBelow, vec(0.5, 0.8), vec(1.5, 0.8))).toBe(true);
		expect(hasLineOfSight(wallBelow, vec(0.5, 1.2), vec(1.5, 1.2))).toBe(false);
	});

	it("does not block a ray that passes a hair beside a wall corner", () => {
		const corner = gridMap(["..", ".#"]);
		const a = vec(0.5, 1.4999999999);
		const b = vec(1.5, 0.4999999999);
		expect(hasLineOfSight(corner, a, b)).toBe(true);
		expect(hasLineOfSight(corner, b, a)).toBe(true);
	});

	it.each([
		["#.", ".."],
		[".#", ".."],
		["..", "#."],
		["..", ".#"],
	])(
		"blocks a point on a grid vertex touching a wall in any corner (%s / %s)",
		(top, bottom) => {
			const vertex = gridMap([top, bottom]);
			expect(hasLineOfSight(vertex, vec(1, 1), vec(1, 1))).toBe(false);
		},
	);

	it("allows a point on an open grid vertex", () => {
		expect(hasLineOfSight(gridMap(["..", ".."]), vec(1, 1), vec(1, 1))).toBe(
			true,
		);
	});

	it("rejects non-finite coordinates on either end", () => {
		expect(hasLineOfSight(map, vec(0.5, 0.5), vec(Number.NaN, 1))).toBe(false);
		expect(
			hasLineOfSight(map, vec(Number.POSITIVE_INFINITY, 0), vec(0.5, 0.5)),
		).toBe(false);
	});

	it("handles zero-length segments by the tile they sit in", () => {
		expect(hasLineOfSight(map, vec(0.5, 0.5), vec(0.5, 0.5))).toBe(true);
		expect(hasLineOfSight(map, vec(1.5, 1.5), vec(1.5, 1.5))).toBe(false);
	});

	it("is blocked when an endpoint is inside a wall or off the map", () => {
		expect(hasLineOfSight(map, vec(1.5, 1.5), vec(3.5, 1.5))).toBe(false);
		expect(hasLineOfSight(map, vec(0.5, 0.5), vec(-0.5, 0.5))).toBe(false);
		expect(hasLineOfSight(map, vec(3.5, 1.5), vec(1.5, 1.5))).toBe(false);
	});
});

describe("findPath in the city", () => {
	it("reaches every slot from spawn without crossing obstacles or cutting corners", () => {
		const map = boundedCity(42);
		const spawn = map.spawns[0] ?? vec(0, 0);
		for (const slot of map.slots) {
			const path = findPath(map, spawn, slot);
			expect(path).not.toBeNull();
			let previous = spawn;
			for (const step of path ?? []) {
				expect(isWalkable(map, step.x, step.y)).toBe(true);
				expect(
					Math.max(
						Math.abs(step.x - previous.x),
						Math.abs(step.y - previous.y),
					),
				).toBe(1);
				if (step.x !== previous.x && step.y !== previous.y) {
					expect(isWalkable(map, step.x, previous.y)).toBe(true);
					expect(isWalkable(map, previous.x, step.y)).toBe(true);
				}
				previous = step;
			}
			expect(previous).toEqual(slot);
		}
	});
});

describe("firstBlockedAlong", () => {
	const map = gridMap([
		"....", //
		"..#.",
		"....",
	]);

	it("returns where the segment enters a wall", () => {
		expect(firstBlockedAlong(map, vec(0.5, 1.5), vec(3.5, 1.5))).toBeCloseTo(
			0.5,
		);
	});

	it("returns null for a clear segment", () => {
		expect(firstBlockedAlong(map, vec(0.5, 0.5), vec(3.5, 0.5))).toBeNull();
	});

	it("treats leaving the map and starting inside a wall as hits", () => {
		expect(firstBlockedAlong(map, vec(3.5, 0.5), vec(4.5, 0.5))).toBeCloseTo(
			0.5,
		);
		expect(firstBlockedAlong(map, vec(2.5, 1.5), vec(0.5, 1.5))).toBe(0);
	});

	it("catches long diagonals that pass exactly through a wall's corner, both ways", () => {
		const open = gridMap(Array.from({ length: 10 }, () => ".........."));
		const walled = gridMap(
			Array.from({ length: 10 }, (_, y) =>
				y === 3 ? ".#........" : "..........",
			),
		);
		const a = vec(0.5, 0.5);
		const b = vec(1.5, 7.5);
		expect(firstBlockedAlong(open, a, b)).toBeNull();
		expect(firstBlockedAlong(walled, a, b)).toBeCloseTo(0.5);
		expect(firstBlockedAlong(walled, b, a)).toBeCloseTo(0.5);
		expect(
			firstBlockedAlong(walled, vec(0.45, 0.5), vec(1.45, 7.5)),
		).toBeNull();
	});

	it("catches a segment running along a wall face, from either side", () => {
		const wall = gridMap(["....", ".#..", "....", "...."]);
		expect(firstBlockedAlong(wall, vec(0.5, 2), vec(3.5, 2))).toBeCloseTo(
			1 / 6,
		);
		expect(firstBlockedAlong(wall, vec(3.5, 2), vec(0.5, 2))).toBeCloseTo(0.5);
		expect(firstBlockedAlong(wall, vec(0.5, 2.1), vec(3.5, 2.1))).toBeNull();
	});
});
