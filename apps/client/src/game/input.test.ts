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

	it("completes a word and reports only that word's keystrokes", () => {
		const first = typeAll(emptyInput(), "cx<at");
		expect(first.completed?.word.id).toBe("a");
		expect(first.completed?.keystrokes).toEqual({ correct: 3, wrong: 1 });

		const second = typeAll(first.input, "dog");
		expect(second.completed?.keystrokes).toEqual({ correct: 3, wrong: 0 });
	});

	it("clears right and wrong letters at once on Space, ready for any word", () => {
		const mistyped = typeAll(emptyInput(), "caxxx").input;
		const cleared = handleKey(mistyped, key(" "), words);
		expect(cleared.input.typing.buffer).toBe("");
		expect(cleared.handled).toBe(true);
		expect(cleared.typingEvents).toEqual([]);
		expect(typeAll(cleared.input, "dog").completed?.word.id).toBe("b");
	});

	it("clears typed input on Escape, and pauses when nothing is typed", () => {
		const typed = typeAll(emptyInput(), "ca").input;
		const cleared = handleKey(typed, key("Escape"), words);
		expect(cleared.input.typing.buffer).toBe("");
		expect(cleared.action).toBeNull();
		expect(handleKey(cleared.input, key("Escape"), words).action).toBe("pause");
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
