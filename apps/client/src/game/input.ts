import {
	type ActiveWord,
	clearInput,
	emptyTyping,
	type Keystrokes,
	pressBackspace,
	pressKey,
	syncWords,
	type TypingEvent,
	type TypingState,
} from "@bot-typer/sim";

export interface InputState {
	readonly typing: TypingState;
	/** Keystroke totals already sent with a completed word. */
	readonly reported: Keystrokes;
}

export interface KeyPress {
	readonly key: string;
	readonly ctrl: boolean;
	readonly alt: boolean;
	readonly meta: boolean;
}

export type InputAction = "pause" | "cycleCamera";

export interface InputResult {
	readonly input: InputState;
	readonly handled: boolean;
	readonly typingEvents: readonly TypingEvent[];
	readonly completed: {
		readonly word: ActiveWord;
		readonly keystrokes: Keystrokes;
	} | null;
	readonly action: InputAction | null;
}

export const emptyInput = (): InputState => ({
	typing: emptyTyping(),
	reported: { correct: 0, wrong: 0 },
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
): InputResult {
	const { typing } = input;
	if (press.key === "Tab") return result(input, { action: "cycleCamera" });
	if (press.key === " ")
		return result({ ...input, typing: clearInput(typing) });
	if (press.key === "Escape") {
		return typing.buffer === ""
			? result(input, { action: "pause" })
			: result({ ...input, typing: clearInput(typing) });
	}
	if (press.key === "Backspace") {
		const cleared = press.ctrl || press.alt || press.meta;
		const next = cleared ? clearInput(typing) : pressBackspace(typing, words);
		return result({ ...input, typing: next });
	}
	if (press.key.length !== 1 || press.ctrl || press.meta || press.alt) {
		return result(input, { handled: false });
	}

	const outcome = pressKey(typing, press.key, words);
	const next = { ...input, typing: outcome.state };
	const done = outcome.events.find((e) => e.type === "complete");
	const word = done ? words.find((w) => w.id === done.wordId) : undefined;
	if (!word) return result(next, { typingEvents: outcome.events });

	const { stats } = outcome.state;
	const keystrokes = {
		correct: stats.correct - input.reported.correct,
		wrong: stats.wrong - input.reported.wrong,
	};
	return result(
		{ ...next, reported: stats },
		{ typingEvents: outcome.events, completed: { word, keystrokes } },
	);
}
