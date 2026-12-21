import {
	clearInput,
	pressBackspace,
	pressKey,
	syncWords,
	type TypingState,
} from "@bot-typer/sim";
import type { KeyPress } from "./input";

export interface MenuKeyResult {
	readonly typing: TypingState;
	readonly handled: boolean;
	readonly mistyped: boolean;
	/** The word this key finished. */
	readonly chosen: string | null;
}

export const menuWord = (text: string) => ({ id: `menu:${text}`, text });

/** The game's typing rules on a menu. Keys that type nothing stay with the browser, so Tab, Enter and Space still work on a focused button. */
export function pressMenuKey(
	current: TypingState,
	press: KeyPress,
	texts: readonly string[],
): MenuKeyResult {
	const words = texts.map(menuWord);
	const typing = syncWords(current, words);
	const result = (extra: Partial<MenuKeyResult>): MenuKeyResult => ({
		typing,
		handled: true,
		mistyped: false,
		chosen: null,
		...extra,
	});
	const hasModifier = press.ctrl || press.alt || press.meta;

	if (press.key === " " || press.key === "Backspace") {
		if (typing.buffer === "") return result({ handled: false });
		const clears = press.key === " " || hasModifier;
		return result({
			typing: clears ? clearInput(typing) : pressBackspace(typing, words),
		});
	}
	if (hasModifier || !/^[a-z]$/i.test(press.key))
		return result({ handled: false });

	const { state, events } = pressKey(typing, press.key, words);
	const done = events.find((e) => e.type === "complete");
	return result({
		typing: state,
		mistyped: events.some((e) => e.type === "miss" || e.type === "error"),
		chosen: words.find((w) => w.id === done?.wordId)?.text ?? null,
	});
}
