import { Tile, type TileCoord } from "../map";
import { createRng, type Rng } from "../rng";
import { type Vec, vec } from "../vec";
import { CAR, type Obstacle, OPEN_DISTRICTS, TOWERS } from "./pieces";

/** One city kit piece: world position, height of its base, and quarter turns about the up axis. */
export interface Placement {
	readonly piece: string;
	readonly pos: Vec;
	readonly height: number;
	readonly turns: number;
}

export interface Tower {
	readonly center: Vec;
	readonly w: number;
	readonly h: number;
	readonly top: number;
	readonly parts: readonly Placement[];
}

/** One city block. Every edge is the middle of a road, so any chunk joins any other. */
export interface Chunk {
	/** World tile of the chunk's first corner; `tiles` runs row by row from here. */
	readonly origin: TileCoord;
	readonly tiles: Uint8Array;
	readonly slots: readonly TileCoord[];
	readonly portal: TileCoord;
	readonly scenery: readonly Placement[];
	readonly towers: readonly Tower[];
}

export const CHUNK = 32;
const PATCH = 4;
const PATCHES = CHUNK / PATCH;
/** Tiles of road and pavement along each chunk edge. */
const STREET = 4;
/** Always open: cars park on the road, and districts start past the pavement. */
const PAVEMENT = vec(STREET - 1, STREET + 8);
const DISTRICT = (CHUNK - STREET * 2) / 2;
const ZONES = DISTRICT / PATCH;

type OpenDistrictName = keyof typeof OPEN_DISTRICTS;
type DistrictName = OpenDistrictName | "tower";

interface Draft {
	readonly rng: Rng;
	readonly origin: Vec;
	readonly tiles: Uint8Array;
	readonly scenery: Placement[];
	readonly towers: Tower[];
}

function chunkRng(seed: number, cx: number, cy: number): Rng {
	let hash = seed | 0;
	for (const value of [cx, cy]) {
		hash = Math.imul(hash ^ value, 0x9e3779b1);
		hash ^= hash >>> 15;
	}
	return createRng(hash);
}

/** Same seed and coordinates always give the same block, so chunks can be dropped and rebuilt freely. */
export function cityChunk(seed: number, cx: number, cy: number): Chunk {
	const draft: Draft = {
		rng: chunkRng(seed, cx, cy),
		origin: vec(cx * CHUNK, cy * CHUNK),
		tiles: new Uint8Array(CHUNK * CHUNK),
		scenery: [],
		towers: [],
	};
	const districts = chooseDistricts(draft.rng);
	paveGround(draft, districts);
	const clearings = districts.flatMap((name, i) => {
		const corner = vec(
			STREET + (i % 2) * DISTRICT,
			STREET + Math.floor(i / 2) * DISTRICT,
		);
		if (name !== "tower") return furnishDistrict(draft, name, corner);
		raiseTower(draft, corner);
		return [];
	});
	parkCars(draft);
	placeLamps(draft);
	const portal = openPortal(draft, clearings);
	return {
		origin: draft.origin,
		tiles: draft.tiles,
		slots: chooseSlots(draft, portal),
		portal: toWorld(draft, portal),
		scenery: draft.scenery,
		towers: draft.towers,
	};
}

const toWorld = ({ origin }: Draft, p: Vec) =>
	vec(origin.x + p.x, origin.y + p.y);

function addPiece(draft: Draft, piece: string, at: Vec, turns = 0) {
	draft.scenery.push({ piece, pos: toWorld(draft, at), height: 0, turns });
}

function block(draft: Draft, at: TileCoord, w: number, h: number, tile: Tile) {
	for (let y = at.y; y < at.y + h; y++) {
		draft.tiles.fill(tile, y * CHUNK + at.x, y * CHUNK + at.x + w);
	}
}

const footprint = (size: { w: number; h: number }, sideways: boolean) =>
	sideways ? { w: size.h, h: size.w } : { w: size.w, h: size.h };

const randomTurns = (rng: Rng, sideways: boolean) =>
	rng.int(2) * 2 + (sideways ? 1 : 0);

function placeObstacle(
	draft: Draft,
	obstacle: Obstacle,
	at: TileCoord,
	sideways: boolean,
) {
	const { w, h } = footprint(obstacle, sideways);
	block(draft, at, w, h, obstacle.tile);
	addPiece(
		draft,
		draft.rng.pick(obstacle.pieces),
		vec(at.x + w / 2, at.y + h / 2),
		randomTurns(draft.rng, sideways),
	);
}

const chooseDistricts = (rng: Rng) =>
	rng.shuffle<DistrictName>([
		"tower",
		rng.next() < 0.4 ? "tower" : "plaza",
		"park",
		rng.next() < 0.5 ? "yard" : "plaza",
	]);

/** Crossroads in the corners, roads along the edges, the four districts inside. */
function paveGround(draft: Draft, districts: readonly DistrictName[]) {
	for (let row = 0; row < PATCHES; row++) {
		for (let column = 0; column < PATCHES; column++) {
			const { piece, turns } = groundPatch(draft.rng, districts, column, row);
			const center = vec((column + 0.5) * PATCH, (row + 0.5) * PATCH);
			addPiece(draft, piece, center, turns);
		}
	}
}

function groundPatch(
	rng: Rng,
	districts: readonly DistrictName[],
	column: number,
	row: number,
) {
	const last = PATCHES - 1;
	const west = column === 0;
	const north = row === 0;
	const onColumnEdge = west || column === last;
	const onRowEdge = north || row === last;
	if (onColumnEdge && onRowEdge) {
		const turns = west ? (north ? 0 : 1) : north ? 3 : 2;
		return { piece: "ground_cross", turns };
	}
	if (onColumnEdge || onRowEdge) {
		const turns = onRowEdge ? (north ? 0 : 2) : west ? 1 : 3;
		const piece = rng.next() < 0.2 ? "ground_road_drain" : "ground_road";
		return { piece, turns };
	}
	const half = PATCHES / 2;
	const index = (column >= half ? 1 : 0) + (row >= half ? 2 : 0);
	const name = districts[index] as DistrictName;
	const { ground } = OPEN_DISTRICTS[name === "tower" ? "plaza" : name];
	return { piece: rng.pick<string>(ground), turns: rng.int(4) };
}

function raiseTower(draft: Draft, corner: TileCoord) {
	const { rng } = draft;
	const spec = rng.pick(TOWERS);
	const sideways = rng.next() < 0.5;
	const { w, h } = footprint(spec, sideways);
	const at = vec(
		corner.x + Math.floor((DISTRICT - w) / 2),
		corner.y + Math.floor((DISTRICT - h) / 2),
	);
	block(draft, at, w, h, Tile.Building);

	const middle = vec(at.x + w / 2, at.y + h / 2);
	addPiece(draft, `plinth_${spec.w}x${spec.h}`, middle, sideways ? 1 : 0);
	const turns = randomTurns(rng, sideways);
	const center = toWorld(draft, middle);
	const props = spec.props.map(({ piece, x, y }) => {
		const offset = turned(vec(x, y), turns);
		return {
			piece,
			pos: vec(center.x + offset.x, center.y + offset.y),
			height: spec.roof,
			turns,
		};
	});
	const shell = { piece: spec.piece, pos: center, height: 0, turns };
	draft.towers.push({ center, w, h, top: spec.top, parts: [shell, ...props] });
}

function turned({ x, y }: Vec, turns: number): Vec {
	const angle = (turns * Math.PI) / 2;
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	return vec(x * cos + y * sin, y * cos - x * sin);
}

/**
 * Fills a checkerboard of zones and returns the ones left empty. Every zone
 * keeps a free row and column, so wide lanes run between all obstacles.
 */
function furnishDistrict(
	draft: Draft,
	name: OpenDistrictName,
	corner: TileCoord,
): TileCoord[] {
	const { rng } = draft;
	const { obstacles, fillers } = OPEN_DISTRICTS[name];
	const clearings: TileCoord[] = [];
	const parity = rng.int(2);
	for (let i = 0; i < ZONES * ZONES; i++) {
		const zone = vec(
			corner.x + (i % ZONES) * PATCH,
			corner.y + Math.floor(i / ZONES) * PATCH,
		);
		const isGap = i % 2 !== parity;
		if (isGap && rng.next() < 0.6) {
			clearings.push(zone);
			continue;
		}
		const obstacle = rng.pick<Obstacle>(isGap ? fillers : obstacles);
		const sideways = rng.next() < 0.5;
		const { w, h } = footprint(obstacle, sideways);
		const at = vec(zone.x + rng.int(PATCH - w), zone.y + rng.int(PATCH - h));
		placeObstacle(draft, obstacle, at, sideways);
	}
	return clearings;
}

/** Cars along the kerbs, clear of the crossroads. */
function parkCars(draft: Draft) {
	const { rng } = draft;
	for (const start of [7, 17]) {
		for (const alongRow of [true, false]) {
			for (const across of [STREET - 2, CHUNK - STREET + 1]) {
				if (rng.next() < 0.35) continue;
				const along = start + rng.int(6);
				const at = alongRow ? vec(along, across) : vec(across, along);
				placeObstacle(draft, CAR, at, !alongRow);
			}
		}
	}
}

/** Lamps stand on tile corners, where no path through tile centres touches them. */
function placeLamps(draft: Draft) {
	for (const x of [8, 16, 24]) {
		for (const y of [STREET - 1, CHUNK - STREET + 1]) {
			addPiece(draft, "prop_lamp", vec(x, y));
		}
	}
}

function openPortal(draft: Draft, clearings: readonly TileCoord[]): TileCoord {
	const { rng } = draft;
	const inClearings = clearings.map(({ x, y }) => vec(x + 1, y + 1));
	const portal = rng.pick(inClearings.length > 0 ? inClearings : [PAVEMENT]);
	const center = vec(portal.x + 0.5, portal.y + 0.5);
	addPiece(draft, "portal", center, rng.int(4));
	return portal;
}

/** One floor-word tile per patch, off the patch's first row and column so neighbours never touch. */
function chooseSlots(draft: Draft, portal: TileCoord): TileCoord[] {
	const slots: TileCoord[] = [];
	for (let top = 0; top < CHUNK; top += PATCH) {
		for (let left = 0; left < CHUNK; left += PATCH) {
			const free: TileCoord[] = [];
			for (let y = top + 1; y < top + PATCH; y++) {
				for (let x = left + 1; x < left + PATCH; x++) {
					const isPortal = x === portal.x && y === portal.y;
					const isFloor = draft.tiles[y * CHUNK + x] === Tile.Floor;
					if (isFloor && !isPortal) free.push(vec(x, y));
				}
			}
			if (free.length === 0) continue;
			const slot = draft.rng.pick(free);
			addPiece(draft, "slot_marker", vec(slot.x + 0.5, slot.y + 0.5));
			slots.push(toWorld(draft, slot));
		}
	}
	return slots;
}
