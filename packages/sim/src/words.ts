import ALL_WORDS from "./data/words.json" with { type: "json" };
import type { Rng } from "./rng";

type RealPool = "floor" | "tier1" | "tier2" | "tier3" | "revive";
export type WordPool = RealPool | "misspelt";

const LENGTHS: Record<RealPool, readonly [number, number]> = {
	floor: [3, 5],
	tier1: [4, 6],
	tier2: [6, 9],
	tier3: [9, 16],
	revive: [10, 16],
};

/** Typed as commands during play, so no other word may start like one. */
export const RESERVED_WORDS: readonly string[] = ["pause", "sticky"];

export const prefixConflict = (a: string, b: string) =>
	a.startsWith(b) || b.startsWith(a);

const isReserved = (word: string) =>
	RESERVED_WORDS.some((reserved) => prefixConflict(reserved, word));

const PLAYABLE_WORDS = ALL_WORDS.filter((w) => !isReserved(w));

const inLengthRange = (pool: RealPool) => {
	const [min, max] = LENGTHS[pool];
	return PLAYABLE_WORDS.filter((w) => w.length >= min && w.length <= max);
};

const REAL_WORDS = new Set(ALL_WORDS);
const MISSPELT_LENGTHS = { min: 4, max: 5 };

/** Every way to swap two neighbouring letters after the first that doesn't spell another word. */
function misspellings(word: string): string[] {
	return Array.from({ length: word.length - 2 }, (_, i) => i + 1)
		.map((i) => word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2))
		.filter((wrong) => !REAL_WORDS.has(wrong) && !isReserved(wrong));
}

const POOLS: Record<WordPool, readonly string[]> = {
	floor: inLengthRange("floor"),
	tier1: inLengthRange("tier1"),
	tier2: inLengthRange("tier2"),
	tier3: inLengthRange("tier3"),
	revive: inLengthRange("revive"),
	misspelt: PLAYABLE_WORDS.filter(
		({ length }) =>
			length >= MISSPELT_LENGTHS.min && length <= MISSPELT_LENGTHS.max,
	).flatMap(misspellings),
};

export const poolWords = (pool: WordPool) => POOLS[pool];

export interface PickOptions {
	/** Every word the new word must not be a prefix of, or prefixed by. */
	readonly taken: readonly string[];
	/** Words whose first letters the new word should avoid repeating. */
	readonly nearby?: readonly string[];
	readonly samples?: number;
}

/** Common words come up more often: index is biased towards the frequent end. */
export function pickWord(
	rng: Rng,
	pool: WordPool,
	options: PickOptions,
): string {
	const words = POOLS[pool];
	const samples = options.samples ?? 48;
	const firstLetters = new Map<string, number>();
	for (const w of options.nearby ?? []) {
		firstLetters.set(
			w[0] as string,
			(firstLetters.get(w[0] as string) ?? 0) + 1,
		);
	}

	let best: string | null = null;
	let bestScore = Number.POSITIVE_INFINITY;
	for (let i = 0; i < samples; i++) {
		const word = words[Math.floor(words.length * rng.next() ** 2)] as string;
		if (options.taken.some((t) => prefixConflict(t, word))) continue;
		const score = firstLetters.get(word[0] as string) ?? 0;
		if (score < bestScore) {
			best = word;
			bestScore = score;
			if (score === 0) break;
		}
	}
	if (best !== null) return best;

	const fallback = words.find(
		(w) => !options.taken.some((t) => prefixConflict(t, w)),
	);
	if (fallback === undefined) throw new Error(`word pool "${pool}" exhausted`);
	return fallback;
}
