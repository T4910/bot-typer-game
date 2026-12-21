import { emptyTyping } from "@bot-typer/sim";
import { describe, expect, it } from "vitest";
import { pressMenuKey } from "./menuInput";

const WORDS = ["resume", "mute", "quit"];

const press = (key: string, mods = {}) => ({
	key,
	ctrl: false,
	alt: false,
	meta: false,
	...mods,
});

function typeAll(keys: string, words = WORDS) {
	let last = pressMenuKey(emptyTyping(), press("Shift"), words);
	for (const k of keys)
		last = pressMenuKey(last.typing, press(k === "<" ? "Backspace" : k), words);
	return last;
}

describe("pressMenuKey", () => {
	it("chooses a word on its last letter, in either case", () => {
		expect(typeAll("resum").chosen).toBeNull();
		expect(typeAll("resume").chosen).toBe("resume");
		expect(typeAll("QUIT").chosen).toBe("quit");
	});

	it("holds a wrong letter until it is erased or cleared", () => {
		expect(typeAll("quxit").chosen).toBeNull();
		expect(typeAll("quxit").mistyped).toBe(true);
		expect(typeAll("qux<it").chosen).toBe("quit");
		expect(typeAll("qux mute").chosen).toBe("mute");
	});

	it("drops what was typed when its word leaves the screen", () => {
		const { typing } = typeAll("mut");
		const next = pressMenuKey(typing, press("u"), ["resume", "unmute"]);
		expect(next.typing.buffer).toBe("u");
	});

	it("leaves browser and button keys alone", () => {
		const { typing } = typeAll("");
		for (const key of ["Tab", "Enter", " ", "Backspace", "Escape", "4"])
			expect(pressMenuKey(typing, press(key), WORDS).handled).toBe(false);
		expect(
			pressMenuKey(typing, press("r", { meta: true }), WORDS).handled,
		).toBe(false);
	});
});
