import { type GameMap, Tile } from "./map";
import { vec } from "./vec";

/** Build a map from rows of `.` (floor), `#` (cover) and `B` (building). */
export function gridMap(rows: readonly string[]): GameMap {
	const height = rows.length;
	const width = rows[0]?.length ?? 0;
	const symbols: Record<string, Tile> = {
		".": Tile.Floor,
		"#": Tile.Cover,
		B: Tile.Building,
	};
	const tiles = new Uint8Array(width * height);
	rows.forEach((row, y) => {
		[...row].forEach((symbol, x) => {
			const tile = symbols[symbol];
			if (tile === undefined) throw new Error(`unknown tile "${symbol}"`);
			tiles[y * width + x] = tile;
		});
	});
	return {
		seed: 0,
		endless: false,
		origin: vec(0, 0),
		width,
		height,
		tiles,
		slots: [],
		portals: [],
		spawns: [],
	};
}
