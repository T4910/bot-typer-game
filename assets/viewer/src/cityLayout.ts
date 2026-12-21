import { createRng, type Rng, Tile } from "../../../packages/sim/src";

/** One kit piece in the world: three.js units, rotation about +Y in radians. */
export interface Placement {
	piece: string;
	x: number;
	y: number;
	z: number;
	rot: number;
}

export interface Cell {
	x: number;
	y: number;
}

/** One city block. Every edge is the middle of a road, so any chunk joins any other. */
export interface Chunk {
	cx: number;
	cy: number;
	/** CHUNK x CHUNK sim tiles, row by row. */
	tiles: Uint8Array;
	/** World cells that can carry a floor word, and the cell of this block's spawn portal. */
	slots: Cell[];
	portal: Cell;
	/** Pieces that never move. */
	fixed: Placement[];
	towers: Tower[];
}

/** A tower with its roof props. Draw `parts` see-through while `hidesBot` is true. */
export interface Tower {
	x: number;
	z: number;
	/** Footprint in cells along X and Z. */
	w: number;
	h: number;
	/** Highest point, roof props included. */
	top: number;
	parts: Placement[];
}

export const CHUNK = 32;
const PATCH = 4;
const QUARTER = Math.PI / 2;
const PATCHES = CHUNK / PATCH;
/** Cells of road and pavement along each chunk edge. */
const STREET = 4;
const QUAD = (CHUNK - STREET * 2) / 2;
const ZONES = QUAD / PATCH;

type District = "tower" | "plaza" | "park" | "yard";

interface Obstacle {
	pieces: string[];
	w: number;
	h: number;
	tile: Tile;
}

const CRATE: Obstacle = { pieces: ["cover_1_crate", "cover_1_ac"], w: 1, h: 1, tile: Tile.Cover };
const TREE: Obstacle = { pieces: ["cover_1_tree"], w: 1, h: 1, tile: Tile.Cover };
const PLANTER: Obstacle = { pieces: ["cover_1_planter"], w: 1, h: 1, tile: Tile.Cover };
const BENCH: Obstacle = { pieces: ["cover_2_planter"], w: 2, h: 1, tile: Tile.Cover };
const BARRIER: Obstacle = { pieces: ["cover_2_barrier", "cover_2_duct"], w: 2, h: 1, tile: Tile.Cover };
const CAR: Obstacle = { pieces: ["cover_2_car_blue", "cover_2_car_white"], w: 2, h: 1, tile: Tile.Cover };
const LONG: Obstacle = { pieces: ["cover_3_container", "cover_3_pipes"], w: 3, h: 1, tile: Tile.Cover };
const HUT: Obstacle = { pieces: ["building_2x2_stairs", "building_2x2_tank", "building_2x2_cooler"], w: 2, h: 2, tile: Tile.Building };
const HOUSE: Obstacle = { pieces: ["building_3x2_loft", "building_3x2_greenhouse"], w: 3, h: 2, tile: Tile.Building };

const DISTRICTS: Record<Exclude<District, "tower">, { ground: string[]; obstacles: Obstacle[] }> = {
	plaza: { ground: ["ground_plaza_a", "ground_plaza_a", "ground_plaza_b"], obstacles: [PLANTER, BENCH, BARRIER, TREE, HUT, BENCH] },
	park: { ground: ["ground_grass"], obstacles: [TREE, TREE, TREE, BENCH, PLANTER] },
	yard: { ground: ["ground_lot"], obstacles: [CAR, LONG, CRATE, HOUSE, HUT, BARRIER] },
};

/** Single cells for the zones between the bigger pieces. */
const FILLERS: Record<Exclude<District, "tower">, Obstacle[]> = { plaza: [PLANTER, TREE, CRATE], park: [TREE], yard: [CRATE] };

/** Roof height, highest point with everything on the roof, plinth size, and roof dressing [prop, x, z] in the tower's own space. */
const TOWERS: Record<string, { height: number; top: number; w: number; h: number; props: [string, number, number][] }> = {
	tower_low_a: { height: 4.6, top: 7.3, w: 6, h: 6, props: [["prop_tank", 1.2, 1.75]] },
	tower_low_b: { height: 6, top: 8.7, w: 7, h: 6, props: [["prop_billboard", 0, 2.2], ["prop_dish", -0.2, -1.5]] },
	tower_mid_a: { height: 7, top: 9.7, w: 6, h: 6, props: [["prop_antenna", 1.6, 1.6], ["prop_dish", 0, 1.4]] },
	tower_mid_b: { height: 9, top: 11.7, w: 7, h: 5, props: [["prop_antenna", 1, 1.2]] },
	tower_office: { height: 11, top: 12, w: 6, h: 6, props: [] },
	tower_setback: { height: 12, top: 14.9, w: 7, h: 7, props: [] },
	tower_slab: { height: 10, top: 12.7, w: 7, h: 5, props: [["prop_antenna", 2.2, 1.2]] },
	tower_round: { height: 10.3, top: 12, w: 7, h: 7, props: [] },
};

function chunkRng(seed: number, cx: number, cy: number) {
	let h = seed | 0;
	for (const v of [cx, cy]) {
		h = Math.imul(h ^ v, 0x9e3779b1);
		h ^= h >>> 15;
	}
	return createRng(h);
}

/** Same seed and coordinates give the same block, so chunks can be dropped and rebuilt freely. */
export function cityChunk(seed: number, cx: number, cy: number): Chunk {
	const rng = chunkRng(seed, cx, cy);
	const ox = cx * CHUNK;
	const oz = cy * CHUNK;
	const tiles = new Uint8Array(CHUNK * CHUNK);
	const fixed: Placement[] = [];
	const towers: Chunk["towers"] = [];
	const add = (piece: string, x: number, z: number, rot = 0) => fixed.push({ piece, x: ox + x, y: 0, z: oz + z, rot });
	const block = (x: number, z: number, w: number, h: number, tile: Tile) => {
		for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) tiles[j * CHUNK + i] = tile;
	};
	const place = (o: Obstacle, x: number, z: number, turned: boolean) => {
		const [w, h] = turned ? [o.h, o.w] : [o.w, o.h];
		block(x, z, w, h, o.tile);
		add(rng.pick(o.pieces), x + w / 2, z + h / 2, (rng.int(2) * 2 + (turned ? 1 : 0)) * QUARTER);
	};

	const districts = rng.shuffle<District>(["tower", rng.next() < 0.4 ? "tower" : "plaza", "park", rng.next() < 0.5 ? "yard" : "plaza"]);
	const ground = districts.map((d) => (d === "tower" ? DISTRICTS.plaza.ground : DISTRICTS[d].ground));
	paveGround(rng, ground, add);

	const openZones: Cell[] = [];
	districts.forEach((district, q) => {
		const x0 = STREET + (q % 2) * QUAD;
		const z0 = STREET + (q >> 1) * QUAD;
		if (district === "tower") {
			const name = rng.pick(Object.keys(TOWERS));
			const t = TOWERS[name] as (typeof TOWERS)[string];
			const turned = rng.next() < 0.5;
			const [w, h] = turned ? [t.h, t.w] : [t.w, t.h];
			const x = x0 + Math.floor((QUAD - w) / 2);
			const z = z0 + Math.floor((QUAD - h) / 2);
			block(x, z, w, h, Tile.Building);
			const mx = x + w / 2;
			const mz = z + h / 2;
			add(`plinth_${t.w}x${t.h}`, mx, mz, turned ? QUARTER : 0);
			const rot = (rng.int(2) * 2 + (turned ? 1 : 0)) * QUARTER;
			const parts = [{ piece: name, x: ox + mx, y: 0, z: oz + mz, rot }];
			for (const [piece, px, pz] of t.props) {
				parts.push({
					piece,
					x: ox + mx + px * Math.cos(rot) + pz * Math.sin(rot),
					y: t.height,
					z: oz + mz - px * Math.sin(rot) + pz * Math.cos(rot),
					rot,
				});
			}
			towers.push({ x: ox + mx, z: oz + mz, w, h, top: t.top, parts });
			return;
		}
		// A checkerboard of 4x4 zones, each with a free row and column, keeps wide lanes everywhere.
		const parity = rng.int(2);
		for (let i = 0; i < ZONES * ZONES; i++) {
			const zx = x0 + (i % ZONES) * PATCH;
			const zz = z0 + Math.floor(i / ZONES) * PATCH;
			const isOpen = i % 2 !== parity;
			if (isOpen && rng.next() < 0.6) {
				openZones.push({ x: zx, y: zz });
				continue;
			}
			const o = rng.pick(isOpen ? FILLERS[district] : DISTRICTS[district].obstacles);
			const turned = rng.next() < 0.5;
			const [w, h] = turned ? [o.h, o.w] : [o.w, o.h];
			place(o, zx + rng.int(PATCH - w), zz + rng.int(PATCH - h), turned);
		}
	});

	// Parked cars along the kerbs, clear of the crossroads.
	for (let i = 0; i < 8; i++) {
		if (rng.next() < 0.35) continue;
		const side = i % 4;
		const along = (i < 4 ? 7 : 17) + rng.int(6);
		const across = side % 2 ? CHUNK - STREET + 1 : STREET - 2;
		if (side < 2) place(CAR, along, across, false);
		else place(CAR, across, along, true);
	}

	// Lamps stand on cell corners at the kerb, where no path through cell centres touches them.
	for (const t of [8, 16, 24]) {
		add("prop_lamp", t, STREET - 1);
		add("prop_lamp", t, CHUNK - STREET + 1);
	}

	const gate = rng.pick(openZones.length > 0 ? openZones : [{ x: STREET - 1, y: STREET + 8 }]);
	const portal = { x: gate.x + 1, y: gate.y + 1 };
	add("portal", portal.x + 0.5, portal.y + 0.5, rng.int(4) * QUARTER);

	const slots: Cell[] = [];
	for (let j = 0; j < PATCHES; j++) {
		for (let i = 0; i < PATCHES; i++) {
			const free: Cell[] = [];
			for (let k = 0; k < PATCH * PATCH; k++) {
				const x = i * PATCH + (k % PATCH);
				const y = j * PATCH + Math.floor(k / PATCH);
				const isPortal = x === portal.x && y === portal.y;
				if (tiles[y * CHUNK + x] === Tile.Floor && !isPortal && k % PATCH > 0 && k >= PATCH) free.push({ x, y });
			}
			if (free.length === 0) continue;
			const s = rng.pick(free);
			add("slot_marker", s.x + 0.5, s.y + 0.5);
			slots.push({ x: ox + s.x, y: oz + s.y });
		}
	}
	return { cx, cy, tiles, slots, portal: { x: ox + portal.x, y: oz + portal.y }, fixed, towers };
}

/** 8x8 patches: crossroads in the corners, roads along the edges, the four districts inside. */
function paveGround(rng: Rng, ground: string[][], add: (piece: string, x: number, z: number, rot?: number) => void) {
	const last = PATCHES - 1;
	for (let j = 0; j < PATCHES; j++) {
		for (let i = 0; i < PATCHES; i++) {
			const x = (i + 0.5) * PATCH;
			const z = (j + 0.5) * PATCH;
			const edgeX = i === 0 || i === last;
			const edgeZ = j === 0 || j === last;
			if (edgeX && edgeZ) add("ground_cross", x, z, (i === 0 ? (j === 0 ? 0 : 1) : j === 0 ? -1 : 2) * QUARTER);
			else if (edgeX || edgeZ) {
				const rot = edgeZ ? (j === 0 ? 0 : 2) : i === 0 ? 1 : -1;
				add(rng.next() < 0.2 ? "ground_road_drain" : "ground_road", x, z, rot * QUARTER);
			} else {
				const q = (i > last / 2 ? 1 : 0) + (j > last / 2 ? 2 : 0);
				add(rng.pick(ground[q] as string[]), x, z, rng.int(4) * QUARTER);
			}
		}
	}
}

interface Point {
	x: number;
	y: number;
	z: number;
}

/** Around the bot's middle: a little wider than its legs, so a tower has faded by the time it covers them. */
const BOT_SPOTS = [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]] as const;

/** Whether the bot is behind the tower, so the tower should be drawn see-through. An orthographic camera's sightlines are `parallel`. */
export function hidesBot(t: Tower, bot: Point, camera: Point, parallel: boolean) {
	return BOT_SPOTS.some(([px, pz]) => {
		const x = bot.x + px - t.x;
		const z = bot.z + pz - t.z;
		if (Math.abs(x) < t.w / 2 && Math.abs(z) < t.h / 2) return false;
		let enter = 0;
		let leave = 1;
		for (const [from, d, low, high] of [
			[x, camera.x - bot.x - (parallel ? 0 : px), -t.w / 2, t.w / 2],
			[z, camera.z - bot.z - (parallel ? 0 : pz), -t.h / 2, t.h / 2],
			[0, camera.y, 0, t.top],
		] as const) {
			if (d === 0) {
				if (from < low || from > high) return false;
				continue;
			}
			enter = Math.max(enter, Math.min((low - from) / d, (high - from) / d));
			leave = Math.min(leave, Math.max((low - from) / d, (high - from) / d));
		}
		return enter < leave;
	});
}
