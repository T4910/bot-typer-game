import type { Tower, Vec } from "@bot-typer/sim";
import type { Vector3 } from "three";

export interface Viewpoint {
	readonly bot: Vec;
	readonly camera: Vector3;
	/** Whether every line of sight runs the same way, as in an orthographic view. */
	readonly parallel: boolean;
}

/** A little wider than the bot's legs, so a tower has faded by the time it covers them. */
const BOT_REACH = 0.8;
const BOT_SPOTS = [
	[0, 0],
	[BOT_REACH, 0],
	[-BOT_REACH, 0],
	[0, BOT_REACH],
	[0, -BOT_REACH],
] as const;

type Slab = readonly [from: number, along: number, low: number, high: number];

/** Whether the part of a segment inside every slab is non-empty. */
function crosses(slabs: readonly Slab[]): boolean {
	let enter = 0;
	let leave = 1;
	for (const [from, along, low, high] of slabs) {
		if (along === 0) {
			if (from < low || from > high) return false;
			continue;
		}
		const a = (low - from) / along;
		const b = (high - from) / along;
		enter = Math.max(enter, Math.min(a, b));
		leave = Math.min(leave, Math.max(a, b));
	}
	return enter < leave;
}

/** Whether the tower stands between the camera and any part of the bot. */
export function hidesBot(
	{ center, w, h, top }: Tower,
	{ bot, camera, parallel }: Viewpoint,
): boolean {
	const halfW = w / 2;
	const halfH = h / 2;
	return BOT_SPOTS.some(([dx, dz]) => {
		const x = bot.x + dx - center.x;
		const z = bot.y + dz - center.y;
		if (Math.abs(x) < halfW && Math.abs(z) < halfH) return false;
		return crosses([
			[x, camera.x - bot.x - (parallel ? 0 : dx), -halfW, halfW],
			[z, camera.z - bot.y - (parallel ? 0 : dz), -halfH, halfH],
			[0, camera.y, 0, top],
		]);
	});
}
