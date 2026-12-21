import { describe, expect, it } from "vitest";
import { emptyInput, handleKey, type InputState, type KeyPress } from "./input";

const words = [
	{ id: "a", text: "cat" },
	{ id: "b", text: "dog" },
];

const key = (k: string, mods: Partial<KeyPress> = {}): KeyPress => ({
	key: k,
	ctrl: false,
	alt: false,
	meta: false,
	...mods,
});

function typeAll(input: InputState, keys: string) {
	let last = handleKey(input, key(""), words);
	for (const k of keys) {
		last = handleKey(last.input, key(k === "<" ? "Backspace" : k), words);
	}
	return last;
}

describe("handleKey", () => {
	it("keeps a wrong letter until it is erased", () => {
		const typed = typeAll(emptyInput(), "cxat");
		expect(typed.completed).toBeNull();
		expect(typed.input.typing.buffer).toBe("cxat");
	});

	it("completes a word and reports only that word's typos", () => {
		const first = typeAll(emptyInput(), "cx<at");
		expect(first.completed?.word.id).toBe("a");
		expect(first.completed?.typos).toBe(1);

		const second = typeAll(first.input, "dog");
		expect(second.completed?.typos).toBe(0);
	});

	it("clears right and wrong letters at once on Space, ready for any word", () => {
		const mistyped = typeAll(emptyInput(), "caxxx").input;
		const cleared = handleKey(mistyped, key(" "), words);
		expect(cleared.input.typing.buffer).toBe("");
		expect(cleared.handled).toBe(true);
		expect(cleared.typingEvents).toEqual([]);
		expect(typeAll(cleared.input, "dog").completed?.word.id).toBe("b");
	});

	it("pauses on Escape at once, keeping what was typed", () => {
		const typed = typeAll(emptyInput(), "ca").input;
		const paused = handleKey(typed, key("Escape"), words);
		expect(paused.action).toBe("pause");
		expect(paused.input.typing.buffer).toBe("ca");
	});

	it("clears everything on Ctrl or Alt + Backspace", () => {
		const typed = typeAll(emptyInput(), "ca").input;
		for (const mods of [{ ctrl: true }, { alt: true }]) {
			expect(
				handleKey(typed, key("Backspace", mods), words).input.typing.buffer,
			).toBe("");
		}
		expect(handleKey(typed, key("Backspace"), words).input.typing.buffer).toBe(
			"c",
		);
	});

	it("only erases one letter at a time while jammed", () => {
		const typed = typeAll(emptyInput(), "cax").input;
		for (const press of [key(" "), key("Backspace", { ctrl: true })]) {
			const blocked = handleKey(typed, press, words, "jammed");
			expect(blocked).toMatchObject({ jammed: true, handled: true });
			expect(blocked.input).toBe(typed);
		}
		const erased = handleKey(typed, key("Backspace"), words, "jammed");
		expect(erased.jammed).toBe(false);
		expect(erased.input.typing.buffer).toBe("ca");
	});

	it("types spaces and erases one letter at a time in a sentence", () => {
		const sentence = [{ id: "s", text: "go on" }];
		let input = emptyInput();
		const press = (k: string, mods?: Partial<KeyPress>) => {
			const outcome = handleKey(input, key(k, mods), sentence, "types");
			input = outcome.input;
			return outcome;
		};
		for (const k of "go  ") press(k);
		expect(input.typing).toMatchObject({ buffer: "go  ", accepted: 3 });
		press("Backspace", { ctrl: true });
		expect(input.typing.buffer).toBe("go ");
		press("o");
		expect(press("n").completed?.word.id).toBe("s");
	});

	it("cycles the camera on Tab and leaves shortcuts to the browser", () => {
		expect(handleKey(emptyInput(), key("Tab"), words).action).toBe(
			"cycleCamera",
		);
		expect(
			handleKey(emptyInput(), key("r", { meta: true }), words).handled,
		).toBe(false);
		expect(handleKey(emptyInput(), key("Shift"), words).handled).toBe(false);
	});
});
