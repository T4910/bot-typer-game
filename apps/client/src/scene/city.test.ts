import {
	boundedCity,
	endlessCity,
	type Tower,
	tileOf,
	vec,
} from "@bot-typer/sim";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { chunkKey, chunksAround, edgeBarriers } from "./chunks";
import { hidesBot, type Viewpoint } from "./seeThrough";

describe("chunksAround", () => {
	it("surrounds the player, keeping the chunks already drawn", () => {
		const map = endlessCity(3, vec(0, 0));
		const before = chunksAround(map, vec(5, 5));
		const after = chunksAround(map, vec(37, 5), before);
		expect(after).toHaveLength(25);
		expect(new Set(after.map(chunkKey)).size).toBe(25);
		expect(after.filter((c) => before.includes(c))).toHaveLength(20);
	});

	it("draws only scenery past the edge of a bounded map", () => {
		const map = boundedCity(3);
		const chunks = chunksAround(map, vec(0, 0));
		const inPlay = chunks.filter((c) =>
			c.scenery.some((p) => p.piece === "portal" || p.piece === "slot_marker"),
		);
		expect(chunks).toHaveLength(25);
		expect(inPlay.map(chunkKey).sort()).toEqual(
			["-32,-32", "-32,0", "0,-32", "0,0"].sort(),
		);
	});
});

describe("edgeBarriers", () => {
	it("rings a bounded map from just outside it, corners included", () => {
		const map = boundedCity(3);
		const { x, y } = map.origin;
		const closed = new Set(
			edgeBarriers(map).flatMap(({ pos, turns }) =>
				[-0.5, 0.5].map((d) => {
					const tile = tileOf(
						turns === 0 ? vec(pos.x + d, pos.y) : vec(pos.x, pos.y + d),
					);
					return `${tile.x},${tile.y}`;
				}),
			),
		);
		expect(closed.size).toBe(2 * (map.width + map.height) + 4);
		for (let i = -1; i <= map.width; i++) {
			expect(closed).toContain(`${x + i},${y - 1}`);
			expect(closed).toContain(`${x + i},${y + map.height}`);
			expect(closed).toContain(`${x - 1},${y + i}`);
			expect(closed).toContain(`${x + map.width},${y + i}`);
		}
	});

	it("leaves the endless city open", () => {
		expect(edgeBarriers(endlessCity(3, vec(0, 0)))).toEqual([]);
	});
});

describe("hidesBot", () => {
	const towerAt = (x: number, y: number): Tower => ({
		center: vec(x, y),
		w: 6,
		h: 6,
		top: 12,
		parts: [],
	});
	const iso: Viewpoint = {
		bot: vec(0, 0),
		camera: new Vector3(35, 35, 35),
		parallel: true,
	};
	const chase: Viewpoint = {
		bot: vec(0, 0),
		camera: new Vector3(0, 3.6, 5.5),
		parallel: false,
	};

	it("is true for a tower between the bot and the camera", () => {
		expect(hidesBot(towerAt(6, 6), iso)).toBe(true);
	});

	it("is false for a tower that only hides ground near the bot", () => {
		expect(hidesBot(towerAt(12, 2), iso)).toBe(false);
		expect(hidesBot(towerAt(-6, -6), iso)).toBe(false);
	});

	it("is false once the view passes over the roof", () => {
		expect(hidesBot(towerAt(20, 20), iso)).toBe(false);
	});

	it("is true as soon as the bot's legs would be covered", () => {
		expect(hidesBot(towerAt(3.5, 5), chase)).toBe(true);
		expect(hidesBot(towerAt(4, 5), chase)).toBe(false);
	});
});
