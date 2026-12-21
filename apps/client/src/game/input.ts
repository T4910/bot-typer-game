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

export type InputAction = "pause" | "cycleCamera";

interface Command extends ActiveWord {
	readonly action: InputAction;
}

export const PAUSE_COMMAND: Command = {
	id: "command:pause",
	text: "pause",
	action: "pause",
};

const COMMANDS = [PAUSE_COMMAND];

const clash = (a: ActiveWord, b: ActiveWord) =>
	a.text.startsWith(b.text) || b.text.startsWith(a.text);

/** A command steps aside while a word in the world would make it ambiguous. */
const withCommands = (words: readonly ActiveWord[]): readonly ActiveWord[] => [
	...words,
	...COMMANDS.filter((command) => !words.some((word) => clash(word, command))),
];

export interface InputResult {
	readonly input: InputState;
	readonly handled: boolean;
	readonly typingEvents: readonly TypingEvent[];
	readonly completed: {
		readonly word: ActiveWord;
		readonly typos: number;
	} | null;
	readonly action: InputAction | null;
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
	...extra,
});

export function syncInput(
	input: InputState,
	words: readonly ActiveWord[],
): InputState {
	const typing = syncWords(input.typing, withCommands(words));
	return typing === input.typing ? input : { ...input, typing };
}

export function handleKey(
	input: InputState,
	press: KeyPress,
	worldWords: readonly ActiveWord[],
): InputResult {
	const { typing } = input;
	const words = withCommands(worldWords);
	if (press.key === "Tab") return result(input, { action: "cycleCamera" });
	if (press.key === " ")
		return result({ ...input, typing: clearInput(typing) });
	if (press.key === "Escape") return result(input, { action: "pause" });
	if (press.key === "Backspace") {
		const cleared = press.ctrl || press.alt || press.meta;
		const next = cleared ? clearInput(typing) : pressBackspace(typing, words);
		return result({ ...input, typing: next });
	}
	if (press.key.length !== 1 || press.ctrl || press.meta || press.alt) {
		return result(input, { handled: false });
	}

	const key = press.key.toLowerCase();
	const hasNothingToType =
		worldWords.length === 0 &&
		typing.buffer === "" &&
		!words.some((w) => w.text.startsWith(key));
	if (hasNothingToType) return result(input);

	const outcome = pressKey(typing, key, words);
	const next = { ...input, typing: outcome.state };
	const done = outcome.events.find((e) => e.type === "complete");
	const word = done ? words.find((w) => w.id === done.wordId) : undefined;
	if (!word) return result(next, { typingEvents: outcome.events });

	const command = COMMANDS.find((c) => c.id === word.id);
	if (command)
		return result(next, {
			typingEvents: outcome.events,
			action: command.action,
		});

	const { typos } = outcome.state;
	return result(
		{ ...next, reportedTypos: typos },
		{
			typingEvents: outcome.events,
			completed: { word, typos: typos - input.reportedTypos },
		},
	);
}
