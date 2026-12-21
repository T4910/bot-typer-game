import { CONFIG, type EnemyKind } from "../config";
import { type GameMap, isInside, Tile, tileAt, tileIndex } from "../map";
import { vec } from "../vec";

/** Where a robot can walk: its centre stays on `map`'s floor, at least `margin` from anything blocked. */
export interface Ground {
	readonly map: GameMap;
	readonly margin: number;
}

/** Tiles a titan covers on each side of the one its centre is in. */
const TITAN_OVERHANG = Math.floor(CONFIG.enemy.titan.radius);
const titanMaps = new WeakMap<GameMap, GameMap>();

function hasRoomForTitan(map: GameMap, index: number): boolean {
	const { x, y } = tileAt(map, index);
	for (let ty = y - TITAN_OVERHANG; ty <= y + TITAN_OVERHANG; ty++) {
		for (let tx = x - TITAN_OVERHANG; tx <= x + TITAN_OVERHANG; tx++) {
			if (!isInside(map, tx, ty)) return false;
			if (map.tiles[tileIndex(map, vec(tx, ty))] === Tile.Building)
				return false;
		}
	}
	return true;
}

/** A titan steps over cover, and only its middle tile has to be free of this map's grown buildings. */
function titanMap(map: GameMap): GameMap {
	const known = titanMaps.get(map);
	if (known) return known;
	const tiles = map.tiles.map((_, i) =>
		hasRoomForTitan(map, i) ? Tile.Floor : Tile.Building,
	);
	const made = { ...map, tiles };
	titanMaps.set(map, made);
	return made;
}

export function groundFor(map: GameMap, kind: EnemyKind | "player"): Ground {
	if (kind === "player") return { map, margin: CONFIG.player.radius };
	const { radius } = CONFIG.enemy[kind];
	return kind === "titan"
		? { map: titanMap(map), margin: radius - TITAN_OVERHANG }
		: { map, margin: radius };
}
