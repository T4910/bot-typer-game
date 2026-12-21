import type { Frame } from "./session";

export interface Pose {
	readonly x: number;
	readonly y: number;
	readonly facing: number;
}

interface Placed {
	readonly id: string;
	readonly x: number;
	readonly y: number;
	readonly facing?: number;
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function lerpAngle(from: number, to: number, t: number): number {
	return from + wrapAngle(to - from) * t;
}

function blend(prev: Placed | undefined, curr: Placed, alpha: number): Pose {
	const facing = curr.facing ?? 0;
	if (!prev) return { x: curr.x, y: curr.y, facing };
	return {
		x: prev.x + (curr.x - prev.x) * alpha,
		y: prev.y + (curr.y - prev.y) * alpha,
		facing: lerpAngle(prev.facing ?? facing, facing, alpha),
	};
}

/** Interpolated poses for every player, enemy and bullet in the current snapshot. */
export function poses(frame: Frame): Map<string, Pose> {
	const { prev, curr, alpha } = frame;
	const before = new Map<string, Placed>();
	for (const list of [prev.players, prev.enemies, prev.bullets]) {
		for (const item of list) before.set(item.id, item);
	}
	const out = new Map<string, Pose>();
	for (const list of [curr.players, curr.enemies, curr.bullets]) {
		for (const item of list)
			out.set(item.id, blend(before.get(item.id), item, alpha));
	}
	return out;
}
