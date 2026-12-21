import { CONFIG, type EnemyView } from "@bot-typer/sim";
import { TITAN_FALL } from "../game/events";
import type { GameRuntime } from "../game/runtime";
import { VANISH_TIME } from "./hologram";
import type { RobotKind, RobotPose } from "./robot";

export interface CastMember {
	readonly id: string;
	readonly kind: RobotKind;
	/** The jammer behind a hologram; null for a real robot. */
	readonly projectedBy: string | null;
}

function shotTarget(runtime: GameRuntime, id: string) {
	const shot = runtime.lasers.findLast((l) => l.shooterId === id);
	return shot ? { x: shot.to.x, y: shot.to.z } : null;
}

function damageOf({ kind, words }: EnemyView): number {
	const { words: atFirst } = CONFIG.enemy[kind];
	return (atFirst - words.length) / Math.max(1, atFirst - 1);
}

/** Holograms appear by running the vanishing effect backwards. */
function vanishOf({ clock, dying, actions }: GameRuntime, id: string): number {
	const end = dying.get(id);
	if (end?.projectedBy === null) return 0;
	if (end) return Math.min(1, (clock - end.born) / VANISH_TIME);
	const appearedAt = actions.get(id)?.appear;
	if (appearedAt === undefined) return 0;
	return Math.max(0, 1 - (clock - appearedAt) / VANISH_TIME);
}

export function robotPose(runtime: GameRuntime, id: string): RobotPose {
	const { players, enemies, walking } = runtime.views;
	const actions = runtime.actions.get(id) ?? {};
	const player = players.get(id);
	const enemy = enemies.get(id);
	const end = runtime.dying.get(id);
	const dying = end?.projectedBy === null;
	return {
		moving: player ? player.moving : walking.has(id),
		downed: dying || player?.state === "downed",
		damage: dying ? 1 : enemy ? damageOf(enemy) : 0,
		aimAt: enemy?.aimAt ?? shotTarget(runtime, id),
		vanish: vanishOf(runtime, id),
		clock: runtime.clock,
		fireAt: actions.fire ?? null,
		hitAt: actions.hit ?? null,
		attackAt: actions.attack ?? null,
		openAt: end?.kind === "titan" ? end.born + TITAN_FALL : null,
		emptied:
			end?.kind === "titan" &&
			runtime.clock - end.born >= CONFIG.enemy.titan.opensAfter,
	};
}

export function castOf(runtime: GameRuntime): CastMember[] {
	const { players, enemies } = runtime.views.snapshot;
	return [
		...players.map((p) => ({
			id: p.id,
			kind: "player" as const,
			projectedBy: null,
		})),
		...enemies
			.filter((e) => !runtime.dying.has(e.id))
			.map(({ id, kind, projectedBy }) => ({ id, kind, projectedBy })),
		...[...runtime.dying].map(([id, { kind, projectedBy }]) => ({
			id,
			kind,
			projectedBy,
		})),
	];
}

export const sameCast = (a: readonly CastMember[], b: readonly CastMember[]) =>
	a.length === b.length &&
	a.every((m, i) => m.id === b[i]?.id && m.kind === b[i]?.kind);
