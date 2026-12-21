import { CONFIG } from "../config";
import type { GameMap } from "../map";
import { type Vec, vec } from "../vec";
import { CHUNK, cityChunk } from "./chunk";

/** Chunks meet at crossroads, so the tiles around the world origin are always open. */
const CROSSROADS = [vec(0, 0), vec(-1, -1), vec(0, -1), vec(-1, 0)];

export const chunkOf = (p: Vec): Vec =>
	vec(Math.floor(p.x / CHUNK), Math.floor(p.y / CHUNK));

function cityWindow(
	seed: number,
	first: Vec,
	chunksAcross: number,
	endless: boolean,
): GameMap {
	const size = chunksAcross * CHUNK;
	const tiles = new Uint8Array(size * size);
	const chunks = Array.from({ length: chunksAcross ** 2 }, (_, i) => {
		const column = i % chunksAcross;
		const row = Math.floor(i / chunksAcross);
		const chunk = cityChunk(seed, first.x + column, first.y + row);
		for (let y = 0; y < CHUNK; y++) {
			const line = chunk.tiles.subarray(y * CHUNK, (y + 1) * CHUNK);
			tiles.set(line, (row * CHUNK + y) * size + column * CHUNK);
		}
		return chunk;
	});
	return {
		seed,
		endless,
		origin: vec(first.x * CHUNK, first.y * CHUNK),
		width: size,
		height: size,
		tiles,
		slots: chunks.flatMap((c) => c.slots),
		portals: chunks.map((c) => c.portal),
		spawns: CROSSROADS,
	};
}

/** The part of the endless city around `center`, with `windowReach` whole chunks on every side of it. */
export function endlessCity(seed: number, center: Vec): GameMap {
	const { x, y } = chunkOf(center);
	const reach = CONFIG.city.windowReach;
	return cityWindow(seed, vec(x - reach, y - reach), reach * 2 + 1, true);
}

/** A square of the same city that never moves; everything past its edge is blocked. */
export function boundedCity(seed: number): GameMap {
	const reach = CONFIG.city.boundedReach;
	return cityWindow(seed, vec(-reach, -reach), reach * 2, false);
}
