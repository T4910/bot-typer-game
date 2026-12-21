import {
	CHUNK,
	type Chunk,
	chunkOf,
	cityChunk,
	type GameMap,
	isInside,
	type Placement,
	type Vec,
	vec,
} from "@bot-typer/sim";

/** Chunks drawn on every side of the player's own; fog hides where they stop. */
const VIEW_REACH = 2;
const BARRIER_LENGTH = 2;
/** Pieces that mean something in play, so they'd mislead where nobody can go. */
const PLAY_PIECES = ["portal", "slot_marker"];

export const chunkKey = ({ origin }: Chunk) => `${origin.x},${origin.y}`;

const outOfPlay = (chunk: Chunk): Chunk => ({
	...chunk,
	scenery: chunk.scenery.filter((p) => !PLAY_PIECES.includes(p.piece)),
});

/** The chunks to draw around `at`, reusing any already in `current`. Past a bounded map's edge they are only scenery. */
export function chunksAround(
	map: GameMap,
	at: Vec,
	current: readonly Chunk[] = [],
): Chunk[] {
	const known = new Map(current.map((c) => [chunkKey(c), c]));
	const create = (cx: number, cy: number) => {
		const chunk = cityChunk(map.seed, cx, cy);
		const inPlay = map.endless || isInside(map, chunk.origin.x, chunk.origin.y);
		return inPlay ? chunk : outOfPlay(chunk);
	};
	const center = chunkOf(at);
	const chunks: Chunk[] = [];
	for (let cy = center.y - VIEW_REACH; cy <= center.y + VIEW_REACH; cy++) {
		for (let cx = center.x - VIEW_REACH; cx <= center.x + VIEW_REACH; cx++) {
			const key = `${cx * CHUNK},${cy * CHUNK}`;
			chunks.push(known.get(key) ?? create(cx, cy));
		}
	}
	return chunks;
}

/** A closed ring of barriers on the tiles just outside a bounded map. */
export function edgeBarriers(map: GameMap): Placement[] {
	if (map.endless) return [];
	const { origin, width, height } = map;
	const barrier = (x: number, y: number, turns: number): Placement => ({
		piece: "cover_2_barrier",
		pos: vec(origin.x + x, origin.y + y),
		height: 0,
		turns,
	});
	const along = (length: number) =>
		Array.from(
			{ length: length / BARRIER_LENGTH },
			(_, i) => (i + 0.5) * BARRIER_LENGTH,
		);
	return [
		...along(width + 2).flatMap((x) => [
			barrier(x - 1, -0.5, 0),
			barrier(x - 1, height + 0.5, 0),
		]),
		...along(height).flatMap((y) => [
			barrier(-0.5, y, 1),
			barrier(width + 0.5, y, 1),
		]),
	];
}
