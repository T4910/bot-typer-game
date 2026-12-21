import type {
	ActiveWord,
	Snapshot,
	Tier,
	TypingState,
	Vec,
} from "@bot-typer/sim";
import { createStore, type StoreApi } from "zustand/vanilla";

export type LabelKind = "floor" | "enemy" | "mate";

/** A label sits on a floor tile or floats above a robot. */
export type LabelTarget = { readonly tile: Vec } | { readonly robotId: string };

export interface LabelGroup {
	readonly key: string;
	readonly kind: LabelKind;
	readonly title: string | null;
	readonly words: readonly ActiveWord[];
	readonly tier: Tier | null;
	readonly target: LabelTarget;
}

export const floorKey = (wordId: string) => `floor:${wordId}`;
export const enemyKey = (enemyId: string) => `enemy:${enemyId}`;
export const mateKey = (playerId: string) => `mate:${playerId}`;

/** Floor words are each their own group, an enemy's words stack above it, and a teammate has a name and any revive word. */
export function labelGroups(view: Snapshot, viewerId: string): LabelGroup[] {
	const me = view.players.find((p) => p.id === viewerId);
	const floor = me?.state === "alive" ? view.floor.words : [];
	return [
		...floor.map((w) => ({
			key: floorKey(w.id),
			kind: "floor" as const,
			title: null,
			words: [{ id: w.id, text: w.text }],
			tier: null,
			target: { tile: { x: w.x, y: w.y } },
		})),
		...view.enemies.map((e) => ({
			key: enemyKey(e.id),
			kind: "enemy" as const,
			title: null,
			words: e.words,
			tier: e.tier,
			target: { robotId: e.id },
		})),
		...view.players
			.filter((p) => p.id !== viewerId)
			.map((p) => ({
				key: mateKey(p.id),
				kind: "mate" as const,
				title: p.name,
				words: p.reviveWord ? [p.reviveWord] : [],
				tier: null,
				target: { robotId: p.id },
			})),
	];
}

export const groupsSignature = (groups: readonly LabelGroup[]) =>
	groups.map((g) => `${g.key}=${g.words.map((w) => w.id).join("+")}`).join("|");

export interface LabelState {
	readonly groups: readonly LabelGroup[];
	readonly signature: string;
	readonly typing: TypingState | null;
	readonly misses: number;
}

export type LabelStore = StoreApi<LabelState>;

/** One store per run, so a new run never sees the last run's labels. */
export const createLabelStore = (): LabelStore =>
	createStore<LabelState>()(() => ({
		groups: [],
		signature: "",
		typing: null,
		misses: 0,
	}));

export function publishGroups(
	store: LabelStore,
	groups: readonly LabelGroup[],
) {
	const signature = groupsSignature(groups);
	if (signature !== store.getState().signature)
		store.setState({ groups, signature });
}
