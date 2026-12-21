import { CONFIG, type EnemyKind, type Tier } from "../config";
import type { ActiveWord } from "../typing";
import { dist, type Vec } from "../vec";
import { accuracy } from "./commands";
import { inReviveRange } from "./players";
import type { EnemyAttack, GameMode, World } from "./state";

export interface PlayerView {
	readonly id: string;
	readonly name: string;
	readonly x: number;
	readonly y: number;
	readonly facing: number;
	readonly moving: boolean;
	readonly hp: number;
	readonly state: "alive" | "downed";
	readonly reviveWord: ActiveWord | null;
	readonly score: number;
	readonly kills: number;
	readonly accuracy: number;
	readonly wpm: number;
}

export interface EnemyView {
	readonly id: string;
	readonly kind: EnemyKind;
	readonly tier: Tier;
	readonly projectedBy: string | null;
	readonly x: number;
	readonly y: number;
	readonly facing: number;
	readonly words: readonly ActiveWord[];
	readonly attack: EnemyAttack["phase"];
	readonly aimAt: Vec | null;
	readonly stunned: boolean;
}

export interface BulletView {
	readonly id: string;
	readonly x: number;
	readonly y: number;
	readonly vx: number;
	readonly vy: number;
}

export interface FloorWordView {
	readonly id: string;
	readonly text: string;
	readonly x: number;
	readonly y: number;
}

export interface Snapshot {
	readonly time: number;
	readonly mode: GameMode;
	readonly phase: World["phase"];
	readonly wave: number;
	readonly players: readonly PlayerView[];
	readonly enemies: readonly EnemyView[];
	readonly bullets: readonly BulletView[];
	readonly floor: {
		readonly version: number;
		readonly words: readonly FloorWordView[];
	};
}

const SECONDS_PER_MINUTE = 60;
const LETTERS_PER_WORD = 5;

/** Everything one player is allowed to see. Floor words are private to their owner. */
export function snapshot(world: World, viewerId: string): Snapshot {
	const viewer = world.players.get(viewerId);
	return {
		time: world.time,
		mode: world.mode,
		phase: world.phase,
		wave: world.wave.number,
		players: [...world.players.values()].map((p) => ({
			id: p.id,
			name: p.name,
			x: p.pos.x,
			y: p.pos.y,
			facing: p.facing,
			moving: p.path.length > 0,
			hp: p.hp,
			state: p.state,
			reviveWord: p.reviveWord && {
				id: p.reviveWord.id,
				text: p.reviveWord.text,
			},
			score: p.score,
			kills: p.kills,
			accuracy: accuracy(p),
			wpm:
				(p.lettersTyped /
					LETTERS_PER_WORD /
					Math.max(1, world.time - p.joinedAt)) *
				SECONDS_PER_MINUTE,
		})),
		enemies: [...world.enemies.values()].map((e) => ({
			id: e.id,
			kind: e.kind,
			tier: e.tier,
			projectedBy: e.projectedBy,
			x: e.pos.x,
			y: e.pos.y,
			facing: e.facing,
			words: e.words.map((w) => ({ id: w.id, text: w.text })),
			attack: e.attack.phase,
			aimAt: e.attack.phase === "aiming" ? { ...e.attack.aimAt } : null,
			stunned: world.time < e.stunnedUntil,
		})),
		bullets: [...world.bullets.values()].map((b) => ({
			id: b.id,
			x: b.pos.x,
			y: b.pos.y,
			vx: b.velocity.x,
			vy: b.velocity.y,
		})),
		floor: {
			version: viewer?.floorVersion ?? 0,
			words: (viewer?.floorWords ?? []).map((w) => ({
				id: w.id,
				text: w.text,
				x: w.slot.x,
				y: w.slot.y,
			})),
		},
	};
}

/** Whether the player stands in a jammer's zone, where the typed letters can't be cleared all at once. */
export function isJammed(view: Snapshot, viewerId: string): boolean {
	const me = view.players.find((p) => p.id === viewerId);
	return (
		me?.state === "alive" &&
		view.enemies.some(
			(e) => e.kind === "jammer" && dist(e, me) <= CONFIG.enemy.jammer.zone,
		)
	);
}

/** The words a player can currently type: own floor words, enemy words, and revive words in reach. */
export function typableWords(view: Snapshot, viewerId: string): ActiveWord[] {
	const me = view.players.find((p) => p.id === viewerId);
	if (me?.state !== "alive" || view.phase !== "playing") return [];
	const revives = view.players.flatMap((p) =>
		p.reviveWord && inReviveRange(p, me) ? [p.reviveWord] : [],
	);
	return [
		...view.floor.words.map(({ id, text }) => ({ id, text })),
		...view.enemies.flatMap((e) => e.words),
		...revives,
	];
}
