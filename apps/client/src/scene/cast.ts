import { CONFIG, type EnemyView } from "@bot-typer/sim";
import type { GameRuntime } from "../game/runtime";
import type { RobotKind, RobotPose } from "./robot";

export interface CastMember {
	readonly id: string;
	readonly kind: RobotKind;
}

function shotTarget(runtime: GameRuntime, id: string) {
	const shot = runtime.lasers.findLast((l) => l.shooterId === id);
	return shot ? { x: shot.to.x, y: shot.to.z } : null;
}

function damageOf({ kind, words }: EnemyView): number {
	const { words: atFirst } = CONFIG.enemy[kind];
	return (atFirst - words.length) / Math.max(1, atFirst - 1);
}

export function robotPose(runtime: GameRuntime, id: string): RobotPose {
	const { players, enemies, walking } = runtime.views;
	const actions = runtime.actions.get(id) ?? {};
	const player = players.get(id);
	const enemy = enemies.get(id);
	const dying = runtime.dying.has(id);
	return {
		moving: player ? player.moving : walking.has(id),
		downed: dying || player?.state === "downed",
		damage: dying ? 1 : enemy ? damageOf(enemy) : 0,
		aimAt: enemy?.aimAt ?? shotTarget(runtime, id),
		clock: runtime.clock,
		fireAt: actions.fire ?? null,
		hitAt: actions.hit ?? null,
		attackAt: actions.attack ?? null,
	};
}

export function castOf(runtime: GameRuntime): CastMember[] {
	const { players, enemies } = runtime.views.snapshot;
	return [
		...players.map((p) => ({ id: p.id, kind: "player" as const })),
		...enemies
			.filter((e) => !runtime.dying.has(e.id))
			.map((e) => ({ id: e.id, kind: e.kind })),
		...[...runtime.dying].map(([id, d]) => ({ id, kind: d.kind })),
	];
}

export const sameCast = (a: readonly CastMember[], b: readonly CastMember[]) =>
	a.length === b.length &&
	a.every((m, i) => m.id === b[i]?.id && m.kind === b[i]?.kind);
