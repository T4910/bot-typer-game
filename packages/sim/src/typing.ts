export interface ActiveWord {
	readonly id: string;
	readonly text: string;
}

export interface TypingStats {
	readonly correct: number;
	readonly wrong: number;
}

export interface TypingState {
	readonly buffer: string;
	/** Length of the start of `buffer` that every candidate shares; the rest is wrong letters. */
	readonly accepted: number;
	/** Snapshots of the words this input could still complete; a replaced word stops matching. */
	readonly candidates: readonly ActiveWord[];
	readonly lockedId: string | null;
	readonly stats: TypingStats;
}

export type TypingEvent =
	| { readonly type: "miss"; readonly key: string }
	| { readonly type: "error"; readonly key: string }
	| { readonly type: "lock"; readonly wordId: string }
	| { readonly type: "complete"; readonly wordId: string };

export interface TypingResult {
	readonly state: TypingState;
	readonly events: readonly TypingEvent[];
}

export interface LabelView {
	readonly highlighted: boolean;
	readonly correct: string;
	readonly wrong: string;
	/** Empty while `wrong` is non-empty: the label shows exactly what was typed. */
	readonly rest: string;
}

export function emptyTyping(
	stats: TypingStats = { correct: 0, wrong: 0 },
): TypingState {
	return { buffer: "", accepted: 0, candidates: [], lockedId: null, stats };
}

export const clearInput = (state: TypingState): TypingState =>
	emptyTyping(state.stats);

export const hasErrors = (state: TypingState) =>
	state.buffer.length > state.accepted;

const countWrong = (stats: TypingStats): TypingStats => ({
	...stats,
	wrong: stats.wrong + 1,
});

const countCorrect = (stats: TypingStats): TypingStats => ({
	...stats,
	correct: stats.correct + 1,
});

const sameWord = (a: ActiveWord, b: ActiveWord) =>
	a.id === b.id && a.text === b.text;

function liveCandidates(
	state: TypingState,
	words: readonly ActiveWord[],
): readonly ActiveWord[] {
	if (state.buffer === "") return words;
	return words.filter((w) => state.candidates.some((c) => sameWord(c, w)));
}

const snapshot = (words: readonly ActiveWord[]): ActiveWord[] =>
	words.map(({ id, text }) => ({ id, text }));

const soleWord = (words: readonly ActiveWord[]) =>
	words.length === 1 ? (words[0] as ActiveWord) : null;

const withLock = (state: TypingState): TypingState =>
	state.lockedId === null && !hasErrors(state)
		? { ...state, lockedId: soleWord(state.candidates)?.id ?? null }
		: state;

function narrowTo(
	state: TypingState,
	prefix: string,
	matches: readonly ActiveWord[],
	stats: TypingStats,
): TypingResult {
	const only = soleWord(matches);
	if (only !== null && only.text === prefix) {
		const lock =
			state.lockedId === null
				? [{ type: "lock", wordId: only.id } as const]
				: [];
		return {
			state: emptyTyping(stats),
			events: [...lock, { type: "complete", wordId: only.id }],
		};
	}
	const lockedId = only?.id ?? null;
	return {
		state: {
			buffer: prefix,
			accepted: prefix.length,
			candidates: snapshot(matches),
			lockedId,
			stats,
		},
		events:
			lockedId !== null && lockedId !== state.lockedId
				? [{ type: "lock", wordId: lockedId }]
				: [],
	};
}

export function pressKey(
	state: TypingState,
	rawKey: string,
	words: readonly ActiveWord[],
): TypingResult {
	const key = rawKey.toLowerCase();
	if (key.length !== 1 || key < "a" || key > "z") return { state, events: [] };

	const wrongKey = (): TypingResult => ({
		state: {
			...state,
			buffer: state.buffer + key,
			stats: countWrong(state.stats),
		},
		events: [{ type: "error", key }],
	});

	if (hasErrors(state)) return wrongKey();

	const prefix = state.buffer + key;
	const matches = liveCandidates(state, words).filter((w) =>
		w.text.startsWith(prefix),
	);
	if (matches.length > 0) {
		return narrowTo(state, prefix, matches, countCorrect(state.stats));
	}
	if (state.buffer === "") {
		return {
			state: { ...state, stats: countWrong(state.stats) },
			events: [{ type: "miss", key }],
		};
	}
	return wrongKey();
}

export function pressBackspace(
	state: TypingState,
	words: readonly ActiveWord[],
): TypingState {
	if (state.buffer === "") return state;
	if (hasErrors(state)) {
		const corrected = { ...state, buffer: state.buffer.slice(0, -1) };
		return hasErrors(corrected) ? corrected : withLock(corrected);
	}

	const prefix = state.buffer.slice(0, -1);
	const matches = words.filter((w) => w.text.startsWith(prefix));
	if (prefix === "" || matches.length === 0) return clearInput(state);
	return {
		...state,
		buffer: prefix,
		accepted: prefix.length,
		candidates: snapshot(matches),
		lockedId: soleWord(matches)?.id ?? null,
	};
}

/** Call whenever the active words change. Input only ever narrows; it never jumps to a new word. */
export function syncWords(
	state: TypingState,
	words: readonly ActiveWord[],
): TypingState {
	if (state.buffer === "") return state;
	const remaining = liveCandidates(state, words);
	if (remaining.length === 0) return clearInput(state);
	if (remaining.length === state.candidates.length) return state;
	return withLock({ ...state, candidates: snapshot(remaining) });
}

export function labelView(state: TypingState, word: ActiveWord): LabelView {
	if (!state.candidates.some((c) => sameWord(c, word))) {
		return { highlighted: false, correct: "", wrong: "", rest: word.text };
	}
	const wrong = state.buffer.slice(state.accepted);
	return {
		highlighted: true,
		correct: state.buffer.slice(0, state.accepted),
		wrong,
		rest: wrong === "" ? word.text.slice(state.accepted) : "",
	};
}
