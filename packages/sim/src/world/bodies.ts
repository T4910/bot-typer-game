import { CONFIG, type EnemyKind } from "../config";
import { isInside, isWalkable, tileAt, tileCenter, tileOf } from "../map";
import { distanceField } from "../path";
import type { Vec } from "../vec";
import { type Ground, groundFor } from "./ground";
import { alivePlayers, type World } from "./state";

const PLAYER_PUSH_SHARE = 0.3;
const ENEMY_PUSH_SHARE = 0.7;
const TITAN_PUSH_SHARE = 0.05;

export const enemyRadius = (kind: EnemyKind) => CONFIG.enemy[kind].radius;

export function moveTowards(pos: Vec, target: Vec, maxStep: number): number {
	const dx = target.x - pos.x;
	const dy = target.y - pos.y;
	const distance = Math.hypot(dx, dy);
	if (distance <= maxStep) {
		pos.x = target.x;
		pos.y = target.y;
		return distance;
	}
	pos.x += (dx / distance) * maxStep;
	pos.y += (dy / distance) * maxStep;
	return maxStep;
}

export function pushAway(pos: Vec, from: Vec, distance: number) {
	const dx = pos.x - from.x;
	const dy = pos.y - from.y;
	const length = Math.hypot(dx, dy) || 1;
	pos.x += (dx / length) * distance;
	pos.y += (dy / length) * distance;
}

const WALL_PASSES = 4;

const clamp = (value: number, min: number, max: number) =>
	Math.min(Math.max(value, min), max);

/** Pushes a circle out of blocked tiles and back inside the map, repeating for concave corners. */
export function resolveWalls({ map, margin: radius }: Ground, pos: Vec) {
	const { x: minX, y: minY } = map.origin;
	for (let pass = 0; pass < WALL_PASSES; pass++) {
		pos.x = clamp(pos.x, minX + radius, minX + map.width - radius);
		pos.y = clamp(pos.y, minY + radius, minY + map.height - radius);
		let pushed = false;
		const top = Math.floor(pos.y - radius);
		const left = Math.floor(pos.x - radius);
		for (let ty = top; ty <= Math.floor(pos.y + radius); ty++) {
			for (let tx = left; tx <= Math.floor(pos.x + radius); tx++) {
				if (!isInside(map, tx, ty) || isWalkable(map, tx, ty)) continue;
				pushed = pushOutOfTile(pos, tx, ty, radius) || pushed;
			}
		}
		if (!pushed) return;
	}
}

function pushOutOfTile(
	pos: Vec,
	tx: number,
	ty: number,
	radius: number,
): boolean {
	const nearestX = clamp(pos.x, tx, tx + 1);
	const nearestY = clamp(pos.y, ty, ty + 1);
	const dx = pos.x - nearestX;
	const dy = pos.y - nearestY;
	const distance = Math.hypot(dx, dy);
	if (distance >= radius) return false;
	if (distance > 0) {
		pos.x += (dx / distance) * (radius - distance);
		pos.y += (dy / distance) * (radius - distance);
	} else {
		escapeTile(pos, tx, ty, radius);
	}
	return true;
}

function escapeTile(pos: Vec, tx: number, ty: number, radius: number) {
	const exits = [
		{ gap: pos.x - tx, apply: () => (pos.x = tx - radius) },
		{ gap: tx + 1 - pos.x, apply: () => (pos.x = tx + 1 + radius) },
		{ gap: pos.y - ty, apply: () => (pos.y = ty - radius) },
		{ gap: ty + 1 - pos.y, apply: () => (pos.y = ty + 1 + radius) },
	];
	exits.reduce((a, b) => (b.gap < a.gap ? b : a)).apply();
}

const SEPARATION_PASSES = 24;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
export const PENETRATION_TOLERANCE = 0.01;

interface Body {
	readonly key: string;
	readonly pos: Vec;
	readonly radius: number;
	readonly ground: Ground;
	readonly pushShare: number;
}

function collectBodies(world: World): Body[] {
	return [
		...[...world.enemies.values()].map((e) => ({
			key: `enemy:${e.id}`,
			pos: e.pos,
			radius: enemyRadius(e.kind),
			ground: groundFor(world.map, e.kind),
			pushShare: e.kind === "titan" ? TITAN_PUSH_SHARE : ENEMY_PUSH_SHARE,
		})),
		...alivePlayers(world).map((p) => ({
			key: `player:${p.id}`,
			pos: p.pos,
			radius: CONFIG.player.radius,
			ground: groundFor(world.map, "player"),
			pushShare: PLAYER_PUSH_SHARE,
		})),
	];
}

const overlap = (a: Body, b: Body) =>
	a.radius + b.radius - Math.hypot(b.pos.x - a.pos.x, b.pos.y - a.pos.y);

function overlapping(bodies: readonly Body[]): Set<Body> {
	const found = new Set<Body>();
	for (let i = 0; i < bodies.length; i++) {
		for (let j = i + 1; j < bodies.length; j++) {
			const a = bodies[i] as Body;
			const b = bodies[j] as Body;
			if (overlap(a, b) > PENETRATION_TOLERANCE) {
				found.add(a);
				found.add(b);
			}
		}
	}
	return found;
}

/**
 * Pushes overlapping robots apart and out of walls until contacts settle. If
 * a crowd won't settle in time, robots still overlapping fall back to where
 * they last stood clear, and newcomers with no such place move to the nearest
 * free tile, so clearance holds every tick. Only clear positions are cached.
 */
export function separateBodies(world: World) {
	const bodies = collectBodies(world);
	for (const body of bodies) resolveWalls(body.ground, body.pos);
	let stuck = overlapping(bodies);
	for (let pass = 0; pass < SEPARATION_PASSES && stuck.size > 0; pass++) {
		relaxPairs(bodies);
		for (const body of bodies) resolveWalls(body.ground, body.pos);
		stuck = overlapping(bodies);
	}
	for (let guard = 0; guard < 2 * bodies.length && stuck.size > 0; guard++) {
		if (!revertToClear(world, stuck) && !relocateOne(world, bodies, stuck))
			break;
		stuck = overlapping(bodies);
	}
	world.clearPositions = new Map(
		bodies.flatMap((b): [string, Vec][] => {
			if (!stuck.has(b)) return [[b.key, { x: b.pos.x, y: b.pos.y }]];
			const remembered = world.clearPositions.get(b.key);
			return remembered ? [[b.key, remembered]] : [];
		}),
	);
}

function revertToClear(world: World, stuck: ReadonlySet<Body>): boolean {
	let reverted = false;
	for (const body of stuck) {
		const clear = world.clearPositions.get(body.key);
		if (!clear || (clear.x === body.pos.x && clear.y === body.pos.y)) continue;
		body.pos.x = clear.x;
		body.pos.y = clear.y;
		reverted = true;
	}
	return reverted;
}

/** Moves one stuck robot (newcomers first) to the nearest walkable tile centre where it fits. */
function relocateOne(
	world: World,
	bodies: readonly Body[],
	stuck: ReadonlySet<Body>,
): boolean {
	const order = [...stuck].sort(
		(a, b) =>
			Number(world.clearPositions.has(a.key)) -
				Number(world.clearPositions.has(b.key)) || (a.key < b.key ? -1 : 1),
	);
	for (const body of order) {
		const spot = nearestFreeSpot(body, bodies);
		if (spot === null) continue;
		body.pos.x = spot.x;
		body.pos.y = spot.y;
		return true;
	}
	return false;
}

function nearestFreeSpot(body: Body, bodies: readonly Body[]): Vec | null {
	const { map } = body.ground;
	const field = distanceField(map, [tileOf(body.pos)]);
	const reachable = [...field.keys()]
		.filter((i) => Number.isFinite(field[i] as number))
		.sort((a, b) => (field[a] as number) - (field[b] as number) || a - b);
	for (const index of reachable) {
		const spot = tileCenter(tileAt(map, index));
		const fits = bodies.every(
			(other) =>
				other === body ||
				Math.hypot(other.pos.x - spot.x, other.pos.y - spot.y) >=
					other.radius + body.radius,
		);
		if (fits) return spot;
	}
	return null;
}

function relaxPairs(bodies: readonly Body[]) {
	for (let i = 0; i < bodies.length; i++) {
		for (let j = i + 1; j < bodies.length; j++) {
			separatePair(
				bodies[i] as Body,
				bodies[j] as Body,
				(i * 31 + j) * GOLDEN_ANGLE,
			);
		}
	}
}

/** Coincident pairs split along `fallbackAngle` so they never stack on one axis. */
function separatePair(a: Body, b: Body, fallbackAngle: number) {
	const dx = b.pos.x - a.pos.x;
	const dy = b.pos.y - a.pos.y;
	const distance = Math.hypot(dx, dy);
	const depth = a.radius + b.radius - distance;
	if (depth <= 0) return;
	const nx = distance > 0 ? dx / distance : Math.cos(fallbackAngle);
	const ny = distance > 0 ? dy / distance : Math.sin(fallbackAngle);
	const shareA = a.pushShare / (a.pushShare + b.pushShare);
	a.pos.x -= nx * depth * shareA;
	a.pos.y -= ny * depth * shareA;
	b.pos.x += nx * depth * (1 - shareA);
	b.pos.y += ny * depth * (1 - shareA);
}
