import type { Vec } from "@bot-typer/sim";
import { play } from "../audio/sfx";
import { VANISH_TIME } from "../scene/hologram";
import { PALETTE } from "../scene/palette";
import type { Pose } from "./interpolate";
import { type GameRuntime, markAction, toScene } from "./runtime";
import type { SessionEvent } from "./session";

const SHOT_HEIGHT = 0.8;
const SHAKE_TIME = 0.25;

/** Longest death clip a model may ship; robots then rest briefly before falling apart. */
export const DEATH_CLIP_MAX = 0.6;
const DEATH_REST = 0.15;
export const DEATH_TIME = DEATH_CLIP_MAX + DEATH_REST;

/** Robots that finished their death animation fall apart into debris. */
export function settleDying(runtime: GameRuntime) {
	for (const [id, dying] of runtime.dying) {
		const isHologram = dying.projectedBy !== null;
		const lasts = isHologram ? VANISH_TIME : DEATH_TIME;
		if (runtime.clock - dying.born < lasts) continue;
		runtime.dying.delete(id);
		if (isHologram) continue;
		runtime.wrecks.push({
			id,
			kind: dying.kind,
			at: toScene(dying.pose.x, dying.pose.y),
			born: runtime.clock,
		});
	}
}

export const LASER_LIFE = 0.14;
export const BURST_LIFE = 0.35;
export const WRECK_LIFE = 5;

/** Drops lasers, bursts and debris that have finished, whether or not anything is drawing them. */
export function expireEffects(runtime: GameRuntime) {
	const keep = <T extends { readonly born: number }>(
		list: T[],
		life: number,
	) => {
		const live = list.filter((item) => runtime.clock - item.born < life);
		list.splice(0, list.length, ...live);
	};
	keep(runtime.lasers, LASER_LIFE);
	keep(runtime.bursts, BURST_LIFE);
	keep(runtime.wrecks, WRECK_LIFE);
}

export function signalJam(runtime: GameRuntime) {
	runtime.labels.setState((s) => ({ jamHits: s.jamHits + 1 }));
}

export function signalMiss(runtime: GameRuntime) {
	play("miss");
	runtime.labels.setState((s) => ({ misses: s.misses + 1 }));
}

export interface EventOutcome {
	readonly banner?: string;
}

const burst = (runtime: GameRuntime, at: Vec, color: string, height = 0.5) =>
	runtime.bursts.push({
		at: toScene(at.x, at.y, height),
		born: runtime.clock,
		color,
	});

const lastPose = ({ poses }: GameRuntime, id: string, at: Vec): Pose =>
	poses.get(id) ?? { ...at, facing: 0 };

const downedBanner = ({ session, views }: GameRuntime, id: string) =>
	id === session.playerId
		? "Downed — hold on"
		: `${views.players.get(id)?.name ?? "Teammate"} is down`;

/** Turns one sim event into effects, sounds and animation cues; returns anything the UI must show. */
export function applyEvent(
	runtime: GameRuntime,
	event: SessionEvent,
): EventOutcome {
	const me = runtime.session.playerId;
	switch (event.type) {
		case "shot":
			runtime.lasers.push({
				shooterId: event.playerId,
				from: toScene(event.from.x, event.from.y, SHOT_HEIGHT),
				to: toScene(event.to.x, event.to.y, SHOT_HEIGHT),
				born: runtime.clock,
			});
			markAction(runtime, event.playerId, "fire");
			runtime.actions.set(event.enemyId, { hit: runtime.clock });
			if (event.playerId === me) play("shot");
			return {};
		case "enemyDied":
			burst(runtime, event.pos, PALETTE.enemyGlow);
			runtime.dying.set(event.enemyId, {
				kind: event.kind,
				projectedBy: null,
				pose: lastPose(runtime, event.enemyId, event.pos),
				born: runtime.clock,
			});
			if (event.playerId !== null) play("kill");
			return {};
		case "hologramVanished":
			runtime.dying.set(event.enemyId, {
				kind: "runner",
				projectedBy: event.projectedBy,
				pose: lastPose(runtime, event.enemyId, event.pos),
				born: runtime.clock,
			});
			return {};
		case "enemySpawned":
			if (event.projectedBy === null)
				burst(runtime, event.pos, PALETTE.portal, 0.3);
			else markAction(runtime, event.enemyId, "appear");
			return {};
		case "strikeStart":
			markAction(runtime, event.enemyId, "attack");
			return {};
		case "aimStart":
			markAction(runtime, event.enemyId, "fire");
			play("aim");
			return {};
		case "fired":
			play("fire");
			return {};
		case "bulletEnded":
			burst(runtime, event.pos, PALETTE.enemyGlow, 0.6);
			return {};
		case "playerHit":
			markAction(runtime, event.playerId, "hit");
			if (event.playerId === me) {
				runtime.shakeUntil = runtime.clock + SHAKE_TIME;
				play("hurt");
			}
			return {};
		case "playerDowned":
			play("down");
			return { banner: downedBanner(runtime, event.playerId) };
		case "playerRevived":
			play("revive");
			return event.playerId === me ? { banner: "Revived" } : {};
		case "waveStarted":
			play("wave");
			return { banner: `Wave ${event.wave}` };
		case "waveCleared":
			play("cleared");
			return { banner: `Wave ${event.wave} cleared` };
		case "gameOver":
			return {};
		case "rejected":
			signalMiss(runtime);
			return {};
		case "playerMoved":
			return {};
	}
}
