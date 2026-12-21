import type { Vec } from "./vec";
import { vec } from "./vec";

export const Tile = { Floor: 0, Cover: 1, Building: 2 } as const;
export type Tile = (typeof Tile)[keyof typeof Tile];

/** Integer grid coordinates. Continuous world positions use plain `Vec`. */
export type TileCoord = Vec;

/** World coordinates are global; the arrays cover the `width × height` tiles from `origin`. */
export interface GameMap {
	readonly seed: number;
	/** An endless map is a window that follows the player. */
	readonly endless: boolean;
	readonly origin: TileCoord;
	readonly width: number;
	readonly height: number;
	readonly tiles: Uint8Array;
	readonly slots: readonly TileCoord[];
	readonly portals: readonly TileCoord[];
	readonly spawns: readonly TileCoord[];
}

export function isInside(map: GameMap, x: number, y: number): boolean {
	return (
		Number.isInteger(x) &&
		Number.isInteger(y) &&
		x >= map.origin.x &&
		y >= map.origin.y &&
		x < map.origin.x + map.width &&
		y < map.origin.y + map.height
	);
}

const indexOf = ({ origin, width }: GameMap, x: number, y: number) =>
	(y - origin.y) * width + (x - origin.x);

export const tileIndex = (map: GameMap, t: TileCoord) => indexOf(map, t.x, t.y);

export const tileAt = (map: GameMap, index: number): TileCoord =>
	vec(
		map.origin.x + (index % map.width),
		map.origin.y + Math.floor(index / map.width),
	);

export const isWalkable = (map: GameMap, x: number, y: number) =>
	isInside(map, x, y) && map.tiles[indexOf(map, x, y)] === Tile.Floor;

export const tileOf = (p: Vec): TileCoord =>
	vec(Math.floor(p.x), Math.floor(p.y));

export const tileCenter = (t: TileCoord): Vec => vec(t.x + 0.5, t.y + 0.5);

/** The cell a segment endpoint belongs to; a point on a grid line belongs to the side the segment lies on. */
function endpointCell(value: number, direction: number, isEnd: boolean) {
	const cell = Math.floor(value);
	if (value !== cell) return cell;
	const segmentLiesBelow = isEnd ? direction > 0 : direction < 0;
	return segmentLiesBelow ? cell - 1 : cell;
}

const comesFirst = (a: Vec, b: Vec) => a.x < b.x || (a.x === b.x && a.y <= b.y);

const cellsTouching = (value: number) =>
	Number.isInteger(value) ? [value - 1, value] : [Math.floor(value)];

/**
 * Walks the exact cells `from → to` crosses and returns the fraction along it
 * where it first touches blocked ground (0 if it starts there), or null if it
 * stays clear. Touching counts: passing exactly through a corner, or running
 * exactly along a grid line, needs the tiles on both sides open.
 */
export function firstBlockedAlong(
	map: GameMap,
	from: Vec,
	to: Vec,
): number | null {
	if (![from.x, from.y, to.x, to.y].every(Number.isFinite)) return 0;
	if (from.x === to.x && from.y === to.y) {
		const open = cellsTouching(from.x).every((x) =>
			cellsTouching(from.y).every((y) => isWalkable(map, x, y)),
		);
		return open ? null : 0;
	}

	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const stepX = Math.sign(dx);
	const stepY = Math.sign(dy);
	let x = endpointCell(from.x, stepX, false);
	let y = endpointCell(from.y, stepY, false);
	const endX = endpointCell(to.x, stepX, true);
	const endY = endpointCell(to.y, stepY, true);
	const alongLineX = stepX === 0 && Number.isInteger(from.x);
	const alongLineY = stepY === 0 && Number.isInteger(from.y);
	const isOpen = (cx: number, cy: number) =>
		isWalkable(map, cx, cy) &&
		(!alongLineX || isWalkable(map, cx - 1, cy)) &&
		(!alongLineY || isWalkable(map, cx, cy - 1));
	if (!isOpen(x, y)) return 0;

	while (x !== endX || y !== endY) {
		const cornerX = stepX > 0 ? x + 1 : x;
		const cornerY = stepY > 0 ? y + 1 : y;
		let moveX = x !== endX;
		let moveY = y !== endY;
		if (moveX && moveY) {
			const side =
				((cornerX - from.x) * dy - (cornerY - from.y) * dx) * stepX * stepY;
			if (side === 0) {
				if (!isWalkable(map, x + stepX, y) || !isWalkable(map, x, y + stepY)) {
					return (cornerX - from.x) / dx;
				}
			} else {
				moveX = side < 0;
				moveY = !moveX;
			}
		}
		const t = moveX ? (cornerX - from.x) / dx : (cornerY - from.y) / dy;
		if (moveX) x += stepX;
		if (moveY) y += stepY;
		if (!isOpen(x, y)) return t;
	}
	return null;
}

/** Symmetric: always traced from the same endpoint, so `a → b` and `b → a` agree. */
export function hasLineOfSight(map: GameMap, a: Vec, b: Vec): boolean {
	const [from, to] = comesFirst(a, b) ? [a, b] : [b, a];
	return firstBlockedAlong(map, from, to) === null;
}
