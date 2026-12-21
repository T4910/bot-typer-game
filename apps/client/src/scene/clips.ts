import {
	type AnimationAction,
	AnimationClip,
	type AnimationMixer,
	LoopOnce,
	LoopRepeat,
} from "three";
import { type RobotKind, type RobotPose, since } from "./robot";

export interface ClipChoice {
	readonly name: string;
	readonly once: boolean;
	/** Game time the triggering event happened; -Infinity for loops and held poses. */
	readonly startedAt: number;
}

export type ClipLengths = ReadonlyMap<string, number>;

/** Used for one-shots a model doesn't ship, and by the placeholder robot. */
export const DEFAULT_ONE_SHOT = 0.4;
const CROSS_FADE = 0.12;
const HELD = Number.NEGATIVE_INFINITY;

/** These fire on top of whatever else they do, so firing is never their main clip. */
export const firesInStride = (kind: RobotKind) => kind === "titan";

export function chooseClip(
	kind: RobotKind,
	pose: RobotPose,
	lengths: ClipLengths,
): ClipChoice {
	if (pose.openAt !== null && pose.clock >= pose.openAt)
		return { name: "open", once: true, startedAt: pose.openAt };
	if (pose.downed) return { name: "death", once: true, startedAt: HELD };
	const oneShot = (name: string, at: number | null): ClipChoice | null =>
		at !== null && since(pose, at) < (lengths.get(name) ?? DEFAULT_ONE_SHOT)
			? { name, once: true, startedAt: at }
			: null;
	return (
		oneShot("hit", pose.hitAt) ??
		oneShot("attack", pose.attackAt) ??
		(firesInStride(kind) ? null : oneShot("fire", pose.fireAt)) ?? {
			name: pose.moving ? "walk" : "idle",
			once: false,
			startedAt: HELD,
		}
	);
}

/** A different clip, or the same one-shot triggered again by a newer event. */
export const needsRestart = (playing: ClipChoice | null, next: ClipChoice) =>
	!playing || playing.name !== next.name || next.startedAt > playing.startedAt;

export interface PlayingClip {
	readonly choice: ClipChoice;
	readonly action: AnimationAction;
}

/**
 * Advances the mixer by `dt`, then switches to `choice` if it calls for a
 * restart. One-shots hold their last frame, so the next clip always fades
 * from a real pose rather than the model's rest pose.
 */
export function stepClips(
	mixer: AnimationMixer,
	clips: readonly AnimationClip[],
	playing: PlayingClip | null,
	choice: ClipChoice,
	clock: number,
	dt: number,
): PlayingClip | null {
	mixer.update(dt);
	if (!needsRestart(playing?.choice ?? null, choice)) return playing;
	const clip =
		AnimationClip.findByName([...clips], choice.name) ??
		AnimationClip.findByName([...clips], "idle");
	if (!clip) return playing;
	const next = mixer.clipAction(clip);
	next.reset();
	next.clampWhenFinished = choice.once;
	next.setLoop(choice.once ? LoopOnce : LoopRepeat, Number.POSITIVE_INFINITY);
	if (Number.isFinite(choice.startedAt))
		next.time = Math.min(clock - choice.startedAt, clip.duration);
	next.play();
	const previous = playing?.action;
	if (previous && previous !== next)
		next.crossFadeFrom(previous, CROSS_FADE, false);
	mixer.update(0);
	return { choice, action: next };
}

export interface LayeredShot {
	readonly action: AnimationAction;
	readonly firedAt: number;
}

/** Plays `fire` on top of the main clip each time `fireAt` changes, and drops it once that is null. */
export function layerShot(
	mixer: AnimationMixer,
	clips: readonly AnimationClip[],
	playing: LayeredShot | null,
	{ fireAt, clock }: RobotPose,
): LayeredShot | null {
	if (playing && playing.firedAt === fireAt) return playing;
	playing?.action.stop();
	const clip = AnimationClip.findByName([...clips], "fire");
	if (fireAt === null || !clip) return null;
	const action = mixer.clipAction(clip).reset();
	action.setLoop(LoopOnce, 1);
	action.time = Math.min(clock - fireAt, clip.duration);
	action.play();
	return { action, firedAt: fireAt };
}
