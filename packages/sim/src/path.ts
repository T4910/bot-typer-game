import {
	type GameMap,
	isWalkable,
	type TileCoord,
	tileAt,
	tileIndex,
} from "./map";
import { vec } from "./vec";

const DIRECTIONS: readonly (readonly [number, number])[] = [
	[1, 0],
	[-1, 0],
	[0, 1],
	[0, -1],
	[1, 1],
	[1, -1],
	[-1, 1],
	[-1, -1],
];

export interface Step {
	readonly tile: TileCoord;
	readonly cost: number;
}

/** Walkable 8-way neighbours; diagonals need both side tiles open so nothing cuts corners. */
export function neighbours(map: GameMap, from: TileCoord): Step[] {
	const steps: Step[] = [];
	for (const [dx, dy] of DIRECTIONS) {
		const x = from.x + dx;
		const y = from.y + dy;
		if (!isWalkable(map, x, y)) continue;
		const diagonal = dx !== 0 && dy !== 0;
		if (
			diagonal &&
			!(
				isWalkable(map, from.x + dx, from.y) &&
				isWalkable(map, from.x, from.y + dy)
			)
		) {
			continue;
		}
		steps.push({ tile: vec(x, y), cost: diagonal ? Math.SQRT2 : 1 });
	}
	return steps;
}

const octileDistance = (a: TileCoord, b: TileCoord) => {
	const dx = Math.abs(a.x - b.x);
	const dy = Math.abs(a.y - b.y);
	return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
};

class MinHeap {
	private readonly keys: number[] = [];
	private readonly priorities: number[] = [];

	get size() {
		return this.keys.length;
	}

	push(key: number, priority: number) {
		this.keys.push(key);
		this.priorities.push(priority);
		this.siftUp(this.keys.length - 1);
	}

	pop(): number {
		const top = this.keys[0] as number;
		const lastKey = this.keys.pop() as number;
		const lastPriority = this.priorities.pop() as number;
		if (this.keys.length > 0) {
			this.keys[0] = lastKey;
			this.priorities[0] = lastPriority;
			this.siftDown(0);
		}
		return top;
	}

	private priority(i: number) {
		return this.priorities[i] as number;
	}

	private swap(i: number, j: number) {
		[this.keys[i], this.keys[j]] = [
			this.keys[j] as number,
			this.keys[i] as number,
		];
		[this.priorities[i], this.priorities[j]] = [
			this.priority(j),
			this.priority(i),
		];
	}

	private siftUp(i: number) {
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (this.priority(parent) <= this.priority(i)) return;
			this.swap(i, parent);
			i = parent;
		}
	}

	private siftDown(i: number) {
		for (;;) {
			const left = 2 * i + 1;
			const right = left + 1;
			let smallest = i;
			if (left < this.size && this.priority(left) < this.priority(smallest))
				smallest = left;
			if (right < this.size && this.priority(right) < this.priority(smallest))
				smallest = right;
			if (smallest === i) return;
			this.swap(i, smallest);
			i = smallest;
		}
	}
}

/** Tiles to walk through after `from`, ending at `to`: empty when already there, null when unreachable. */
export function findPath(
	map: GameMap,
	from: TileCoord,
	to: TileCoord,
): TileCoord[] | null {
	if (!isWalkable(map, from.x, from.y) || !isWalkable(map, to.x, to.y)) {
		return null;
	}
	const start = tileIndex(map, from);
	const goal = tileIndex(map, to);
	if (start === goal) return [];

	const cost = new Float64Array(map.tiles.length).fill(
		Number.POSITIVE_INFINITY,
	);
	const cameFrom = new Int32Array(map.tiles.length).fill(-1);
	const open = new MinHeap();
	cost[start] = 0;
	open.push(start, octileDistance(from, to));

	while (open.size > 0) {
		const current = open.pop();
		if (current === goal) break;
		for (const { tile, cost: stepCost } of neighbours(
			map,
			tileAt(map, current),
		)) {
			const next = tileIndex(map, tile);
			const nextCost = (cost[current] as number) + stepCost;
			if (nextCost < (cost[next] as number)) {
				cost[next] = nextCost;
				cameFrom[next] = current;
				open.push(next, nextCost + octileDistance(tile, to));
			}
		}
	}

	if (cameFrom[goal] === -1) return null;
	const path: TileCoord[] = [];
	for (let i = goal; i !== start; i = cameFrom[i] as number) {
		path.push(tileAt(map, i));
	}
	return path.reverse();
}

/** Walking distance from every tile to its nearest source; Infinity beyond `maxDistance` or when unreachable. */
export function distanceField(
	map: GameMap,
	sources: readonly TileCoord[],
	maxDistance = Number.POSITIVE_INFINITY,
): Float64Array {
	const field = new Float64Array(map.tiles.length).fill(
		Number.POSITIVE_INFINITY,
	);
	const open = new MinHeap();
	for (const source of sources) {
		if (!isWalkable(map, source.x, source.y)) continue;
		const i = tileIndex(map, source);
		field[i] = 0;
		open.push(i, 0);
	}
	while (open.size > 0) {
		const current = open.pop();
		for (const { tile, cost } of neighbours(map, tileAt(map, current))) {
			const next = tileIndex(map, tile);
			const nextDistance = (field[current] as number) + cost;
			if (
				nextDistance <= maxDistance &&
				nextDistance < (field[next] as number)
			) {
				field[next] = nextDistance;
				open.push(next, nextDistance);
			}
		}
	}
	return field;
}

function steepestNeighbour(
	map: GameMap,
	field: Float64Array,
	from: TileCoord,
	better: (candidate: number, best: number) => boolean,
): TileCoord | null {
	let best: TileCoord | null = null;
	let bestValue = field[tileIndex(map, from)] as number;
	for (const { tile } of neighbours(map, from)) {
		const value = field[tileIndex(map, tile)] as number;
		if (Number.isFinite(value) && better(value, bestValue)) {
			best = tile;
			bestValue = value;
		}
	}
	return best;
}

/** Next tile towards the field's sources, or null at a source or a local minimum. */
export const downhill = (map: GameMap, field: Float64Array, from: TileCoord) =>
	steepestNeighbour(map, field, from, (a, b) => a < b);

/** Next tile away from the field's sources, or null at a local maximum. */
export const uphill = (map: GameMap, field: Float64Array, from: TileCoord) =>
	steepestNeighbour(map, field, from, (a, b) => a > b);
