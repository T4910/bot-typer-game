import { describe, expect, it } from "vitest";
import {
	emptyInput,
	handleKey,
	type InputState,
	type KeyPress,
	syncInput,
} from "./input";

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

	it("cycles the camera on Tab and leaves shortcuts to the browser", () => {
		expect(handleKey(emptyInput(), key("Tab"), words).action).toBe(
			"cycleCamera",
		);
		expect(
			handleKey(emptyInput(), key("r", { meta: true }), words).handled,
		).toBe(false);
		expect(handleKey(emptyInput(), key("Shift"), words).handled).toBe(false);
	});

	it("pauses when pause is typed, and leaves its typos for the next word", () => {
		const paused = typeAll(emptyInput(), "pax<use");
		expect(paused.action).toBe("pause");
		expect(paused.completed).toBeNull();
		expect(paused.input.typing.buffer).toBe("");
		expect(typeAll(paused.input, "cat").completed?.typos).toBe(1);
	});

	it("keeps a half-typed pause when the words around it change", () => {
		const typed = typeAll(emptyInput(), "pau").input;
		expect(syncInput(typed, [{ id: "c", text: "tree" }])).toBe(typed);
	});

	it("types a word in the world rather than a command it clashes with", () => {
		const clashing = [{ id: "p", text: "paused" }];
		let last = handleKey(emptyInput(), key("p"), clashing);
		for (const k of "aused") last = handleKey(last.input, key(k), clashing);
		expect(last.action).toBeNull();
		expect(last.completed?.word.id).toBe("p");
	});

	it("only listens for commands while the world has nothing to type", () => {
		const ignored = handleKey(emptyInput(), key("x"), []);
		expect(ignored.typingEvents).toEqual([]);
		expect(ignored.input.typing.typos).toBe(0);
		expect(handleKey(emptyInput(), key("p"), []).input.typing.buffer).toBe("p");
	});
});
