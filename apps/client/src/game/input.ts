import {
	type ActiveWord,
	clearInput,
	emptyTyping,
	pressBackspace,
	pressKey,
	syncWords,
	type TypingEvent,
	type TypingState,
} from "@bot-typer/sim";

export interface InputState {
	readonly typing: TypingState;
	/** Typos already sent with a completed word. */
	readonly reportedTypos: number;
}

export interface KeyPress {
	readonly key: string;
	readonly ctrl: boolean;
	readonly alt: boolean;
	readonly meta: boolean;
}

/** What Space does: a jammer blocks clearing, and a sentence needs it as a letter. */
export type SpaceKey = "clears" | "jammed" | "types";

export type InputAction = "pause" | "cycleCamera";

export interface InputResult {
	readonly input: InputState;
	readonly handled: boolean;
	readonly typingEvents: readonly TypingEvent[];
	readonly completed: {
		readonly word: ActiveWord;
		readonly typos: number;
	} | null;
	readonly action: InputAction | null;
	/** A jammer kept the letters from being cleared all at once. */
	readonly jammed: boolean;
}

export const emptyInput = (): InputState => ({
	typing: emptyTyping(),
	reportedTypos: 0,
});

const result = (
	input: InputState,
	extra: Partial<InputResult> = {},
): InputResult => ({
	input,
	handled: true,
	typingEvents: [],
	completed: null,
	action: null,
	jammed: false,
	...extra,
});

export function syncInput(
	input: InputState,
	words: readonly ActiveWord[],
): InputState {
	const typing = syncWords(input.typing, words);
	return typing === input.typing ? input : { ...input, typing };
}

export function handleKey(
	input: InputState,
	press: KeyPress,
	words: readonly ActiveWord[],
	space: SpaceKey = "clears",
): InputResult {
	const { typing } = input;
	const clear = () =>
		space === "jammed"
			? result(input, { jammed: true })
			: result({ ...input, typing: clearInput(typing) });
	if (press.key === "Tab") return result(input, { action: "cycleCamera" });
	const typesSentence = space === "types";
	if (press.key === " " && !typesSentence) return clear();
	if (press.key === "Escape") return result(input, { action: "pause" });
	if (press.key === "Backspace") {
		const all = press.ctrl || press.alt || press.meta;
		if (all && !typesSentence) return clear();
		return result({ ...input, typing: pressBackspace(typing, words) });
	}
	if (press.key.length !== 1 || press.ctrl || press.meta || press.alt) {
		return result(input, { handled: false });
	}

	const outcome = pressKey(typing, press.key, words);
	const next = { ...input, typing: outcome.state };
	const done = outcome.events.find((e) => e.type === "complete");
	const word = done ? words.find((w) => w.id === done.wordId) : undefined;
	if (!word) return result(next, { typingEvents: outcome.events });

	const { typos } = outcome.state;
	return result(
		{ ...next, reportedTypos: typos },
		{
			typingEvents: outcome.events,
			completed: { word, typos: typos - input.reportedTypos },
		},
	);
}
