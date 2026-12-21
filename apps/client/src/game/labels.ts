import {
	type ActiveWord,
	inReviveRange,
	type PlayerView,
	type Snapshot,
	type StickyView,
	type Tier,
	type TypingState,
	type Vec,
} from "@bot-typer/sim";
import { createStore, type StoreApi } from "zustand/vanilla";

export type LabelKind = "floor" | "enemy" | "mate";

/** A label sits on a floor tile or floats above a robot. */
export type LabelTarget = { readonly tile: Vec } | { readonly robotId: string };

export interface LabelGroup {
	readonly key: string;
	readonly kind: LabelKind;
	readonly title: string | null;
	readonly hint: string | null;
	readonly words: readonly ActiveWord[];
	readonly tier: Tier | null;
	readonly target: LabelTarget;
}

export const floorKey = (wordId: string) => `floor:${wordId}`;
export const enemyKey = (enemyId: string) => `enemy:${enemyId}`;
export const mateKey = (playerId: string) => `mate:${playerId}`;

function mateHint({ stuck }: PlayerView, isTooFar: boolean): string | null {
	if (stuck) return "typing a way out";
	return isTooFar ? "come closer to revive" : null;
}

/** Floor words are each their own group, an enemy's words stack above it, and a teammate has a name plus a revive word once you are close enough to type it. */
export function labelGroups(view: Snapshot, viewerId: string): LabelGroup[] {
	const me = view.players.find((p) => p.id === viewerId);
	const mate = (p: PlayerView): LabelGroup => {
		const canHelp = p.reviveWord !== null && me?.state === "alive";
		const inRange = canHelp && inReviveRange(p, me);
		return {
			key: mateKey(p.id),
			kind: "mate",
			title: p.name,
			hint: mateHint(p, canHelp && !inRange),
			words: p.reviveWord && inRange ? [p.reviveWord] : [],
			tier: null,
			target: { robotId: p.id },
		};
	};
	const floor = me?.state === "alive" ? view.floor.words : [];
	return [
		...floor.map((w) => ({
			key: floorKey(w.id),
			kind: "floor" as const,
			title: null,
			hint: null,
			words: [{ id: w.id, text: w.text }],
			tier: null,
			target: { tile: { x: w.x, y: w.y } },
		})),
		...view.enemies.map((e) => ({
			key: enemyKey(e.id),
			kind: "enemy" as const,
			title: null,
			hint: null,
			words: e.words,
			tier: e.tier,
			target: { robotId: e.id },
		})),
		...view.players.filter((p) => p.id !== viewerId).map(mate),
	];
}

export const groupsSignature = (groups: readonly LabelGroup[]) =>
	groups
		.map((g) => `${g.key}=${g.hint ?? g.words.map((w) => w.id).join("+")}`)
		.join("|");

export interface LabelState {
	readonly groups: readonly LabelGroup[];
	readonly signature: string;
	readonly typing: TypingState | null;
	/** Whether a jammer keeps the player from clearing the typed letters. */
	readonly jammed: boolean;
	/** Times the player tried to clear the letters while jammed. */
	readonly jamHits: number;
	readonly misses: number;
	readonly sticky: StickyView;
}

export type LabelStore = StoreApi<LabelState>;

/** One store per run, so a new run never sees the last run's labels. */
export const createLabelStore = (): LabelStore =>
	createStore<LabelState>()(() => ({
		groups: [],
		signature: "",
		typing: null,
		jammed: false,
		jamHits: 0,
		misses: 0,
		sticky: { charges: 0, offer: null, sentence: null },
	}));

const sameSticky = (a: StickyView, b: StickyView) =>
	a.charges === b.charges &&
	a.offer?.id === b.offer?.id &&
	a.sentence?.id === b.sentence?.id &&
	a.sentence?.timeLeft === b.sentence?.timeLeft;

export function publishSticky(store: LabelStore, sticky: StickyView) {
	if (!sameSticky(sticky, store.getState().sticky)) store.setState({ sticky });
}

export function publishGroups(
	store: LabelStore,
	groups: readonly LabelGroup[],
) {
	const signature = groupsSignature(groups);
	if (signature !== store.getState().signature)
		store.setState({ groups, signature });
}
