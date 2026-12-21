import { describe, expect, it } from "vitest";
import { isWalkable, type TileCoord, tileIndex } from "./map";
import { distanceField, downhill, findPath, neighbours, uphill } from "./path";
import { gridMap } from "./test-grid";
import { vec } from "./vec";

const cost = (path: readonly TileCoord[], from: TileCoord) => {
	let total = 0;
	let previous = from;
	for (const step of path) {
		total += step.x !== previous.x && step.y !== previous.y ? Math.SQRT2 : 1;
		previous = step;
	}
	return total;
};

describe("neighbours", () => {
	it("refuses diagonals that would cut a blocked corner", () => {
		const map = gridMap([".#", ".."]);
		expect(neighbours(map, vec(0, 0)).map((s) => s.tile)).toEqual([vec(0, 1)]);
	});
});

describe("isWalkable", () => {
	it("rejects fractional and out-of-bounds coordinates instead of aliasing", () => {
		const map = gridMap(["...", "...", "..."]);
		expect(isWalkable(map, 1.5, 0.5)).toBe(false);
		expect(isWalkable(map, 3, 0)).toBe(false);
		expect(isWalkable(map, -1, 1)).toBe(false);
	});
});

describe("findPath", () => {
	it("finds the shortest route around a wall without cutting its corners", () => {
		const map = gridMap([
			".....", //
			".###.",
			".....",
		]);
		const path = findPath(map, vec(0, 1), vec(4, 1));
		expect(path).not.toBeNull();
		expect(cost(path ?? [], vec(0, 1))).toBe(6);
	});

	it("prefers diagonals in open space", () => {
		const map = gridMap(["....", "....", "....", "...."]);
		expect(findPath(map, vec(0, 0), vec(3, 3))).toEqual([
			vec(1, 1),
			vec(2, 2),
			vec(3, 3),
		]);
	});

	it("returns null for unreachable, blocked or out-of-bounds endpoints", () => {
		const map = gridMap([
			"..#..", //
			"..#..",
		]);
		expect(findPath(map, vec(0, 0), vec(4, 0))).toBeNull();
		expect(findPath(map, vec(0, 0), vec(2, 0))).toBeNull();
		expect(findPath(map, vec(2, 0), vec(0, 0))).toBeNull();
		expect(findPath(map, vec(5, 0), vec(0, 1))).toBeNull();
	});

	it("returns an empty path when already at the target", () => {
		const map = gridMap([".."]);
		expect(findPath(map, vec(1, 0), vec(1, 0))).toEqual([]);
	});
});

describe("distanceField", () => {
	const map = gridMap([
		"......", //
		".####.",
		"......",
	]);

	it("measures walking distance to the nearest of several sources", () => {
		const field = distanceField(map, [vec(0, 0), vec(5, 2)]);
		expect(field[tileIndex(map, vec(0, 0))]).toBe(0);
		expect(field[tileIndex(map, vec(5, 2))]).toBe(0);
		expect(field[tileIndex(map, vec(2, 0))]).toBe(2);
		expect(field[tileIndex(map, vec(3, 2))]).toBe(2);
		expect(field[tileIndex(map, vec(2, 1))]).toBe(Number.POSITIVE_INFINITY);
	});

	it("stops at maxDistance", () => {
		const field = distanceField(map, [vec(0, 0)], 2);
		expect(field[tileIndex(map, vec(2, 0))]).toBe(2);
		expect(field[tileIndex(map, vec(3, 0))]).toBe(Number.POSITIVE_INFINITY);
	});

	it("ignores blocked sources", () => {
		const field = distanceField(map, [vec(1, 1)]);
		expect(field.every((d) => d === Number.POSITIVE_INFINITY)).toBe(true);
	});
});

describe("downhill / uphill", () => {
	const map = gridMap(["....."]);
	const field = distanceField(map, [vec(0, 0)]);

	it("steps towards the source and stops on it", () => {
		expect(downhill(map, field, vec(3, 0))).toEqual(vec(2, 0));
		expect(downhill(map, field, vec(0, 0))).toBeNull();
	});

	it("steps away from the source and stops at the far end", () => {
		expect(uphill(map, field, vec(1, 0))).toEqual(vec(2, 0));
		expect(uphill(map, field, vec(4, 0))).toBeNull();
	});

	it("ignores unreachable neighbours", () => {
		const split = gridMap(["..#.."]);
		const partial = distanceField(split, [vec(0, 0)]);
		expect(uphill(split, partial, vec(1, 0))).toBeNull();
	});
});
