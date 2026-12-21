import { CONFIG, type EnemyKind } from "../config";
import { type GameMap, Tile, tileAt } from "../map";
import { vec } from "../vec";

/** Where a robot can walk: its centre stays on `map`'s floor, at least `margin` from anything blocked. */
export interface Ground {
	readonly map: GameMap;
	readonly margin: number;
}

/** Tiles a titan covers on each side of the one its centre is in. */
const TITAN_OVERHANG = 1;
const titanMaps = new WeakMap<GameMap, GameMap>();

function hasRoomForTitan(map: GameMap, index: number): boolean {
	const { x, y } = tileAt(map, index);
	const { origin, width, height, tiles } = map;
	for (let dy = -TITAN_OVERHANG; dy <= TITAN_OVERHANG; dy++) {
		for (let dx = -TITAN_OVERHANG; dx <= TITAN_OVERHANG; dx++) {
			const at = vec(x + dx - origin.x, y + dy - origin.y);
			const isInside = at.x >= 0 && at.y >= 0 && at.x < width && at.y < height;
			if (!isInside || tiles[at.y * width + at.x] === Tile.Building)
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
