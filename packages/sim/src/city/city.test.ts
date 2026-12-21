import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import { isWalkable, Tile, tileAt, tileIndex } from "../map";
import { distanceField } from "../path";
import { dist, vec } from "../vec";
import { CHUNK, cityChunk } from "./chunk";
import { boundedCity, endlessCity } from "./map";

const SEEDS = [1, 2, 3, 42, 1337, 98765];
const SPARSE_SEED = 21;
const CROWDED_SEED = 40069;
const SHORT_WALK = 8;
const TILE_CENTER_TO_CORNER = Math.SQRT1_2;

describe("cityChunk", () => {
	it("gives the same block for the same seed and place", () => {
		expect(cityChunk(42, -3, 5)).toEqual(cityChunk(42, -3, 5));
		expect(cityChunk(42, -3, 5).tiles).not.toEqual(cityChunk(42, 5, -3).tiles);
		expect(cityChunk(42, 0, 0).tiles).not.toEqual(cityChunk(43, 0, 0).tiles);
	});

	it("keeps every edge open road", () => {
		for (const seed of SEEDS) {
			const { tiles } = cityChunk(seed, 0, 0);
			for (let i = 0; i < CHUNK; i++) {
				const edge = [
					i,
					(CHUNK - 1) * CHUNK + i,
					i * CHUNK,
					(i + 1) * CHUNK - 1,
				];
				for (const index of edge) expect(tiles[index]).toBe(Tile.Floor);
			}
		}
	});

	it("opens its portal on the pavement when no district has a clearing", () => {
		const { tiles, portal } = cityChunk(CROWDED_SEED, 0, 0);
		expect(portal).toEqual(vec(3, 12));
		expect(tiles[portal.y * CHUNK + portal.x]).toBe(Tile.Floor);
	});

	it("blocks exactly the tiles under its towers", () => {
		const { tiles, towers } = cityChunk(7, 0, 0);
		expect(towers.length).toBeGreaterThan(0);
		for (const { center, w, h } of towers) {
			for (let y = center.y - h / 2; y < center.y + h / 2; y++) {
				for (let x = center.x - w / 2; x < center.x + w / 2; x++) {
					expect(tiles[y * CHUNK + x]).toBe(Tile.Building);
				}
			}
		}
	});
});

describe.each(SEEDS)("the city with seed %i", (seed) => {
	const map = endlessCity(seed, vec(0, 0));

	it("is spacious, with no floor walled off", () => {
		const blocked = map.tiles.filter((t) => t !== Tile.Floor).length;
		expect(blocked / map.tiles.length).toBeLessThan(0.15);
		const walk = distanceField(map, [vec(0, 0)]);
		map.tiles.forEach((tile, i) => {
			if (tile === Tile.Floor) expect(walk[i]).toBeLessThan(Infinity);
		});
	});

	it("puts spawns, portals and slots on open floor, each slot once", () => {
		for (const t of [...map.spawns, ...map.portals, ...map.slots]) {
			expect(isWalkable(map, t.x, t.y)).toBe(true);
		}
		const slots = new Set(map.slots.map((t) => tileIndex(map, t)));
		expect(slots.size).toBe(map.slots.length);
	});

	it("has several words within a short walk of every floor tile, in different directions", () => {
		for (let y = 0; y < CHUNK; y++) {
			for (let x = 0; x < CHUNK; x++) {
				if (!isWalkable(map, x, y)) continue;
				const walk = distanceField(map, [vec(x, y)], SHORT_WALK);
				const near = map.slots.filter((t) => {
					const steps = walk[tileIndex(map, t)] as number;
					return steps > 0 && steps < Infinity;
				});
				const quadrants = new Set(
					near.map((t) => `${t.x > x ? "e" : "w"}${t.y > y ? "s" : "n"}`),
				);
				expect(near.length).toBeGreaterThanOrEqual(4);
				expect(quadrants.size).toBeGreaterThanOrEqual(2);
			}
		}
	});
});

describe.each([...SEEDS, SPARSE_SEED])(
	"the co-op city with seed %i",
	(seed) => {
		it("has a word close enough to revive a teammate from, wherever they fall", () => {
			const map = boundedCity(seed);
			const reach = CONFIG.player.reviveRange - TILE_CENTER_TO_CORNER;
			const stranded = Array.from(map.tiles, (_, i) => tileAt(map, i))
				.filter((downed) => isWalkable(map, downed.x, downed.y))
				.filter(
					(downed) => !map.slots.some((slot) => dist(slot, downed) <= reach),
				);
			expect(stranded).toEqual([]);
		});
	},
);

describe("city maps", () => {
	it("keeps the endless city the same wherever the window is", () => {
		const here = endlessCity(5, vec(0, 0));
		const there = endlessCity(5, vec(-40, 33));
		const reach = CONFIG.city.windowReach;
		expect(there.origin).toEqual(
			vec((-2 - reach) * CHUNK, (1 - reach) * CHUNK),
		);
		let shared = 0;
		there.tiles.forEach((tile, i) => {
			const at = tileAt(there, i);
			if (at.x < here.origin.x || at.y >= here.origin.y + here.height) return;
			shared++;
			expect(here.tiles[tileIndex(here, at)]).toBe(tile);
		});
		expect(shared).toBe((2 * reach - 1) * 2 * reach * CHUNK * CHUNK);
	});

	it("always leaves a whole chunk between the player and the window's edge", () => {
		for (const p of [vec(0, 0), vec(31.9, -0.1), vec(-500.5, 1000.2)]) {
			const { origin, width, height } = endlessCity(5, p);
			expect(p.x - origin.x).toBeGreaterThanOrEqual(CHUNK);
			expect(p.y - origin.y).toBeGreaterThanOrEqual(CHUNK);
			expect(origin.x + width - p.x).toBeGreaterThanOrEqual(CHUNK);
			expect(origin.y + height - p.y).toBeGreaterThanOrEqual(CHUNK);
		}
	});

	it("cuts the bounded map from the same city", () => {
		const bounded = boundedCity(5);
		const endless = endlessCity(5, vec(0, 0));
		expect(bounded.endless).toBe(false);
		expect(isWalkable(bounded, bounded.origin.x - 1, 0)).toBe(false);
		bounded.tiles.forEach((tile, i) => {
			const at = tileAt(bounded, i);
			expect(endless.tiles[tileIndex(endless, at)]).toBe(tile);
		});
	});
});
