import {
	type ActiveWord,
	type EnemyKind,
	type EnemyView,
	isJammed,
	type PlayerView,
	type Snapshot,
	typableWords,
	type Vec,
} from "@bot-typer/sim";
import { createContext, useContext } from "react";
import { Vector3 } from "three";
import { emptyInput, type InputState } from "./input";
import { type Pose, poses } from "./interpolate";
import {
	createLabelStore,
	type LabelStore,
	type LabelTarget,
	labelGroups,
	publishGroups,
	publishSticky,
} from "./labels";
import type { Frame, GameSession } from "./session";
import type { AppState } from "./store";

export interface Laser {
	readonly shooterId: string;
	readonly from: Vector3;
	readonly to: Vector3;
	readonly born: number;
}

export interface Burst {
	readonly at: Vector3;
	readonly born: number;
	readonly color: string;
}

/** A ring sweeping out from a sticky move or an exploding runner. */
export interface Blast {
	readonly at: Vec;
	readonly radius: number;
	readonly born: number;
}

export interface Wreck {
	readonly id: string;
	readonly kind: EnemyKind;
	readonly at: Vector3;
	readonly born: number;
}

export interface Dying {
	readonly kind: EnemyKind;
	/** The jammer behind a hologram, which vanishes instead of falling apart. */
	readonly projectedBy: string | null;
	readonly pose: Pose;
	readonly born: number;
}

/** A jump out of a broken titan. */
export interface Leap {
	readonly from: Vec;
	readonly born: number;
}

export interface Actions {
	fire?: number;
	hit?: number;
	attack?: number;
	appear?: number;
}

/** Mutable per-run state read by scene components inside `useFrame`, outside React's render cycle. */
export interface GameRuntime {
	readonly id: number;
	readonly session: GameSession;
	input: InputState;
	frame: Frame;
	poses: Map<string, Pose>;
	views: Views;
	words: readonly ActiveWord[];
	clock: number;
	shakeUntil: number;
	/** Where each robot's label floats. */
	readonly anchors: Map<string, Vector3>;
	/** Where the light a robot gives off starts: a shot, a sight line or a hologram beam. */
	readonly beamSources: Map<string, Vector3>;
	readonly actions: Map<string, Actions>;
	readonly lasers: Laser[];
	readonly bursts: Burst[];
	readonly blasts: Blast[];
	readonly wrecks: Wreck[];
	/** Destroyed enemies still playing their death before they become debris. */
	readonly dying: Map<string, Dying>;
	/** Robots still in the air after jumping out of a titan. */
	readonly leaps: Map<string, Leap>;
	readonly labels: LabelStore;
	labelTargets: ReadonlyMap<string, LabelTarget>;
	readonly labelElements: Map<string, HTMLElement>;
}

export interface Views {
	readonly snapshot: Snapshot;
	readonly players: ReadonlyMap<string, PlayerView>;
	readonly enemies: ReadonlyMap<string, EnemyView>;
	/** Enemies whose position changed over the last tick. */
	readonly walking: ReadonlySet<string>;
}

const STILL = 1e-4;

export function indexViews({ prev, curr }: Frame): Views {
	const before = new Map(prev.enemies.map((e) => [e.id, e]));
	const walking = curr.enemies.filter((e) => {
		const last = before.get(e.id);
		return !!last && Math.hypot(e.x - last.x, e.y - last.y) > STILL;
	});
	return {
		snapshot: curr,
		players: new Map(curr.players.map((p) => [p.id, p])),
		enemies: new Map(curr.enemies.map((e) => [e.id, e])),
		walking: new Set(walking.map((e) => e.id)),
	};
}

let runs = 0;

export function createRuntime(session: GameSession): GameRuntime {
	const frame = session.frame();
	const runtime: GameRuntime = {
		id: ++runs,
		session,
		input: emptyInput(),
		frame,
		poses: poses(frame),
		views: indexViews(frame),
		words: typableWords(frame.curr, session.playerId),
		clock: 0,
		shakeUntil: 0,
		anchors: new Map(),
		beamSources: new Map(),
		actions: new Map(),
		lasers: [],
		bursts: [],
		blasts: [],
		wrecks: [],
		dying: new Map(),
		leaps: new Map(),
		labels: createLabelStore(),
		labelTargets: new Map(),
		labelElements: new Map(),
	};
	refreshLabels(runtime);
	return runtime;
}

export function refreshLabels(runtime: GameRuntime) {
	const groups = labelGroups(runtime.views.snapshot, runtime.session.playerId);
	runtime.labelTargets = new Map(groups.map((g) => [g.key, g.target]));
	publishGroups(runtime.labels, groups);
	publishSticky(runtime.labels, runtime.views.snapshot.sticky);
	const jammed = isJammed(runtime.views.snapshot, runtime.session.playerId);
	if (jammed !== runtime.labels.getState().jammed)
		runtime.labels.setState({ jammed });
}

export function markAction(
	runtime: GameRuntime,
	id: string,
	action: keyof Actions,
) {
	const actions = runtime.actions.get(id) ?? {};
	actions[action] = runtime.clock;
	runtime.actions.set(id, actions);
}

/** Forgets the cues of robots that have left the game, such as outrun enemies. */
export function pruneActions({ actions, views, dying }: GameRuntime) {
	for (const id of actions.keys()) {
		if (!views.players.has(id) && !views.enemies.has(id) && !dying.has(id))
			actions.delete(id);
	}
}

/** `useFrame` priorities, run in ascending order each frame; all stay below the composer's render pass. */
export const FRAME_ORDER = {
	simulate: -50,
	place: -40,
	animate: -30,
	effects: -25,
	camera: -20,
	fade: -15,
	project: -10,
} as const;

/** The pause screen stops a game only if its session can pause or the whole team did; a finished game always stands still. */
export const isFrozen = (
	session: GameSession,
	{ screen, pausedBy }: Pick<AppState, "screen" | "pausedBy">,
) =>
	screen === "over" ||
	(screen === "paused" && (session.pausable || pausedBy !== null));

export const RuntimeContext = createContext<GameRuntime | null>(null);

export function useRuntime(): GameRuntime {
	const runtime = useContext(RuntimeContext);
	if (!runtime) throw new Error("useRuntime outside a running game");
	return runtime;
}

/** Sim (x, y) on the ground plane → three.js (x, height, y). */
export const toScene = (x: number, y: number, height = 0) =>
	new Vector3(x, height, y);

/** Sim facing (radians in the x/y plane) → model yaw for models that face +Z. */
export const yawOf = (facing: number) => Math.PI / 2 - facing;
