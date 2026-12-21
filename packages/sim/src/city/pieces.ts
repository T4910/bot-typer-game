import { Tile } from "../map";

export interface Obstacle {
	readonly pieces: readonly string[];
	readonly w: number;
	readonly h: number;
	readonly tile: Tile;
}

const cover = (w: number, ...pieces: string[]): Obstacle => ({
	pieces,
	w,
	h: 1,
	tile: Tile.Cover,
});

const building = (w: number, h: number, ...pieces: string[]): Obstacle => ({
	pieces,
	w,
	h,
	tile: Tile.Building,
});

const CRATE = cover(1, "cover_1_crate", "cover_1_ac");
const TREE = cover(1, "cover_1_tree");
const PLANTER = cover(1, "cover_1_planter");
const BENCH = cover(2, "cover_2_planter");
const BARRIER = cover(2, "cover_2_barrier", "cover_2_duct");
const LONG = cover(3, "cover_3_container", "cover_3_pipes");
const HUT = building(
	2,
	2,
	"building_2x2_stairs",
	"building_2x2_tank",
	"building_2x2_cooler",
);
const HOUSE = building(3, 2, "building_3x2_loft", "building_3x2_greenhouse");
export const CAR = cover(2, "cover_2_car_blue", "cover_2_car_white");

export interface OpenDistrict {
	readonly ground: readonly string[];
	readonly obstacles: readonly Obstacle[];
	/** Single-tile obstacles for the gaps between the bigger ones. */
	readonly fillers: readonly Obstacle[];
}

export const OPEN_DISTRICTS = {
	plaza: {
		ground: ["ground_plaza_a", "ground_plaza_a", "ground_plaza_b"],
		obstacles: [PLANTER, BENCH, BARRIER, TREE, HUT, BENCH],
		fillers: [PLANTER, TREE, CRATE],
	},
	park: {
		ground: ["ground_grass"],
		obstacles: [TREE, TREE, TREE, BENCH, PLANTER],
		fillers: [TREE],
	},
	yard: {
		ground: ["ground_lot"],
		obstacles: [CAR, LONG, CRATE, HOUSE, HUT, BARRIER],
		fillers: [CRATE],
	},
} as const satisfies Record<string, OpenDistrict>;

export interface TowerSpec {
	readonly piece: string;
	readonly roof: number;
	/** Highest point, roof props included. */
	readonly top: number;
	readonly w: number;
	readonly h: number;
	/** Props on the roof, placed relative to the tower's centre before it is turned. */
	readonly props: readonly { piece: string; x: number; y: number }[];
}

export const TOWERS: readonly TowerSpec[] = [
	{
		piece: "tower_low_a",
		roof: 4.6,
		top: 7.3,
		w: 6,
		h: 6,
		props: [{ piece: "prop_tank", x: 1.2, y: 1.75 }],
	},
	{
		piece: "tower_low_b",
		roof: 6,
		top: 8.7,
		w: 7,
		h: 6,
		props: [
			{ piece: "prop_billboard", x: 0, y: 2.2 },
			{ piece: "prop_dish", x: -0.2, y: -1.5 },
		],
	},
	{
		piece: "tower_mid_a",
		roof: 7,
		top: 9.7,
		w: 6,
		h: 6,
		props: [
			{ piece: "prop_antenna", x: 1.6, y: 1.6 },
			{ piece: "prop_dish", x: 0, y: 1.4 },
		],
	},
	{
		piece: "tower_mid_b",
		roof: 9,
		top: 11.7,
		w: 7,
		h: 5,
		props: [{ piece: "prop_antenna", x: 1, y: 1.2 }],
	},
	{ piece: "tower_office", roof: 11, top: 12, w: 6, h: 6, props: [] },
	{ piece: "tower_setback", roof: 12, top: 14.9, w: 7, h: 7, props: [] },
	{
		piece: "tower_slab",
		roof: 10,
		top: 12.7,
		w: 7,
		h: 5,
		props: [{ piece: "prop_antenna", x: 2.2, y: 1.2 }],
	},
	{ piece: "tower_round", roof: 10.3, top: 12, w: 7, h: 7, props: [] },
];
