import {
	addPlayer,
	CONFIG,
	createWorld,
	drainEvents,
	type GameEvent,
	type GameMap,
	type Keystrokes,
	type RejectReason,
	type Snapshot,
	snapshot,
	step,
	submitWord,
	type World,
} from "@bot-typer/sim";

export interface Frame {
	readonly prev: Snapshot;
	readonly curr: Snapshot;
	/** 0 → `prev`, 1 → `curr`. */
	readonly alpha: number;
}

export interface WordCompletion {
	readonly wordId: string;
	readonly text: string;
	readonly keystrokes: Keystrokes;
}

/** Sim events plus the session's own answer to a word that didn't count. */
export type SessionEvent =
	| GameEvent
	| {
			readonly type: "rejected";
			readonly wordId: string;
			readonly reason: RejectReason;
	  };

export interface GameSession {
	readonly playerId: string;
	/** An endless map is replaced as the player walks, so read it fresh. */
	readonly map: GameMap;
	/** Whether opening the menu stops the game; a shared online game keeps running. */
	readonly pausable: boolean;
	frame(): Frame;
	/** Advances by real elapsed seconds and returns the events that happened. */
	advance(seconds: number): SessionEvent[];
	/** Outcomes, including rejections, arrive later through `advance`. */
	submit(completion: WordCompletion): void;
	/** Stops the clock where the session allows it; ignored once disposed. */
	setPaused(paused: boolean): void;
	/** Final: a disposed session never runs again. */
	dispose(): void;
}

export const STEP = 1 / CONFIG.tickRate;
const MAX_CATCH_UP = 0.25;
const LOCAL_PLAYER = "you";

export function createLocalSession(seed: number): GameSession {
	const world: World = createWorld({ seed, mode: "single" });
	addPlayer(world, LOCAL_PLAYER, "You");
	let prev = snapshot(world, LOCAL_PLAYER);
	let curr = prev;
	let accumulator = 0;
	let paused = false;
	let disposed = false;
	let seq = 0;
	let pending: SessionEvent[] = drainEvents(world);

	return {
		playerId: LOCAL_PLAYER,
		get map() {
			return world.map;
		},
		pausable: true,
		frame: () => ({ prev, curr, alpha: accumulator / STEP }),
		advance(seconds) {
			if (disposed) return [];
			const events = pending;
			pending = [];
			if (paused || world.phase !== "playing") return events;
			accumulator += Math.min(seconds, MAX_CATCH_UP);
			while (accumulator >= STEP) {
				step(world, STEP);
				prev = curr;
				curr = snapshot(world, LOCAL_PLAYER);
				events.push(...drainEvents(world));
				accumulator -= STEP;
			}
			return events;
		},
		submit({ wordId, text, keystrokes }) {
			if (disposed) return;
			if (paused) {
				pending.push({ type: "rejected", wordId, reason: "not-playing" });
				return;
			}
			seq++;
			const result = submitWord(world, LOCAL_PLAYER, {
				seq,
				wordId,
				text,
				keystrokes,
			});
			curr = snapshot(world, LOCAL_PLAYER);
			pending.push(...drainEvents(world));
			if (!result.ok)
				pending.push({ type: "rejected", wordId, reason: result.reason });
		},
		setPaused(value) {
			paused = value || disposed;
		},
		dispose() {
			disposed = true;
			paused = true;
		},
	};
}
