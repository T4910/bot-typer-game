import type { Tower, Vec } from "@bot-typer/sim";
import { type Camera, OrthographicCamera, Vector3 } from "three";
import type { GameRuntime } from "../game/runtime";

export interface Viewpoint {
	readonly position: Vector3;
	/** The same from every spot in an orthographic view; null if lines of sight meet at the camera. */
	readonly towardsCamera: Vector3 | null;
}

/** Long enough to leave the city from any spot on the ground. */
const SIGHT_LENGTH = 100;

export const viewpointOf = (camera: Camera): Viewpoint => ({
	position: camera.position,
	towardsCamera:
		camera instanceof OrthographicCamera
			? camera.getWorldDirection(new Vector3()).multiplyScalar(-SIGHT_LENGTH)
			: null,
});

/** Needs the camera's matrices to be up to date. */
export function isOnScreen({ x, y }: Vec, camera: Camera): boolean {
	const spot = new Vector3(x, 0, y).project(camera);
	return Math.abs(spot.x) <= 1 && Math.abs(spot.y) <= 1 && spot.z <= 1;
}

/** Every player and enemy on screen. */
export const botsInView = (
	{ poses, views }: Pick<GameRuntime, "poses" | "views">,
	camera: Camera,
): Vec[] =>
	[...views.players.keys(), ...views.enemies.keys()].flatMap((id) => {
		const pose = poses.get(id);
		return pose && isOnScreen(pose, camera) ? [pose] : [];
	});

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
	bot: Vec,
	{ position, towardsCamera }: Viewpoint,
): boolean {
	const halfW = w / 2;
	const halfH = h / 2;
	return BOT_SPOTS.some(([dx, dz]) => {
		const x = bot.x + dx - center.x;
		const z = bot.y + dz - center.y;
		if (Math.abs(x) < halfW && Math.abs(z) < halfH) return false;
		return crosses([
			[x, towardsCamera?.x ?? position.x - bot.x - dx, -halfW, halfW],
			[z, towardsCamera?.z ?? position.z - bot.y - dz, -halfH, halfH],
			[0, towardsCamera?.y ?? position.y, 0, top],
		]);
	});
}
