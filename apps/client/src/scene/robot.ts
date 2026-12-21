import type { EnemyKind, Vec } from "@bot-typer/sim";

export type RobotKind = "player" | EnemyKind;

export const MODEL_FILES: Record<RobotKind, string> = {
	player: "player",
	pincer: "enemy_pincer",
	gunner: "enemy_gun",
	runner: "enemy_runner",
	jammer: "enemy_jammer",
	titan: "enemy_titan",
};

export const assetUrl = (path: string) => `${import.meta.env.BASE_URL}${path}`;

export const modelUrl = (kind: RobotKind) =>
	assetUrl(`models/${MODEL_FILES[kind]}.glb`);

/** Clips every model of a kind must ship, per assets/README.md. */
export const REQUIRED_CLIPS: Record<RobotKind, readonly string[]> = {
	player: ["idle", "walk", "fire", "hit", "death"],
	pincer: ["idle", "walk", "attack", "hit", "death"],
	gunner: ["idle", "walk", "fire", "hit", "death"],
	runner: ["idle", "walk", "attack", "hit", "death"],
	jammer: ["idle", "walk", "hit", "death"],
	titan: ["idle", "walk", "attack", "fire", "hit", "death", "open"],
};

export interface RobotPose {
	readonly moving: boolean;
	readonly downed: boolean;
	/** 0 = intact, 1 = one word left (or destroyed). */
	readonly damage: number;
	/** Game time in seconds; it stops while the game is paused. */
	readonly clock: number;
	/** Game time each one-shot was last triggered, or null if never. */
	readonly fireAt: number | null;
	readonly hitAt: number | null;
	readonly attackAt: number | null;
	/** Game time a dead titan starts to break open; null for every other robot. */
	readonly openAt: number | null;
	/** Whether a dead titan has let its passengers out. */
	readonly emptied: boolean;
	/** How far a hologram has faded: 0 = whole, 1 = gone. */
	readonly vanish: number;
	/** Sim-space point a gunner is sighting or a player is shooting at. */
	readonly aimAt: Vec | null;
}

/** Seconds since a one-shot was triggered; Infinity if it never was. */
export const since = (pose: RobotPose, at: number | null) =>
	at === null ? Number.POSITIVE_INFINITY : pose.clock - at;

/** Frame-rate independent smoothing over `dt` seconds of game time. */
export const ease = (from: number, to: number, rate: number, dt: number) =>
	to + (from - to) * Math.exp(-rate * dt);
