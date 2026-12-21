import { describe, expect, it } from "vitest";
import {
	type ActiveWord,
	clearInput,
	emptyTyping,
	labelView,
	pressBackspace,
	pressKey,
	syncWords,
	type TypingEvent,
	type TypingState,
} from "./typing";

const car = { id: "floor-car", text: "car" };
const catastrophe = { id: "enemy-cat", text: "catastrophe" };
const cloud = { id: "floor-cloud", text: "cloud" };
const water = { id: "enemy-water", text: "water" };
const waxen = { id: "enemy-wax", text: "waxen" };
const words: ActiveWord[] = [car, catastrophe, water, waxen];

function type(
	text: string,
	state: TypingState = emptyTyping(),
	active: readonly ActiveWord[] = words,
) {
	let current = state;
	const events: TypingEvent[] = [];
	for (const key of text) {
		const result = pressKey(current, key, active);
		current = result.state;
		events.push(...result.events);
	}
	return { state: current, events };
}

const ids = (state: TypingState) => state.candidates.map((w) => w.id);

function backspace(state: TypingState, times: number, active = words) {
	let current = state;
	for (let i = 0; i < times; i++) current = pressBackspace(current, active);
	return current;
}

describe("pressKey", () => {
	it("rejects a first letter that matches no word", () => {
		const { state, events } = type("z");
		expect(state.buffer).toBe("");
		expect(events).toEqual([{ type: "miss", key: "z" }]);
		expect(state.typos).toBe(1);
	});

	it("does not lock while several words share the prefix", () => {
		const { state } = type("ca");
		expect(ids(state)).toEqual([car.id, catastrophe.id]);
		expect(state.lockedId).toBeNull();
	});

	it("locks once the prefix narrows to a single word", () => {
		const { state, events } = type("cat");
		expect(state.lockedId).toBe(catastrophe.id);
		expect(events).toEqual([{ type: "lock", wordId: catastrophe.id }]);
	});

	it("completes and resets the moment the buffer equals the word, keeping the typo count", () => {
		const { state, events } = type("car");
		expect(events).toEqual([
			{ type: "lock", wordId: car.id },
			{ type: "complete", wordId: car.id },
		]);
		expect(state).toEqual(emptyTyping());
	});

	it("keeps every wrong letter until erased and never completes over them", () => {
		const { state, events } = type("watttaerqqqqqqqqqq");
		expect(state.buffer).toBe("watttaerqqqqqqqqqq");
		expect(state.accepted).toBe(3);
		expect(state.lockedId).toBe(water.id);
		expect(events.filter((e) => e.type === "error")).toHaveLength(15);
		expect(events.some((e) => e.type === "complete")).toBe(false);
	});

	it("keeps errors before lock-on without locking anything", () => {
		const { state } = type("cax");
		expect(state.buffer).toBe("cax");
		expect(state.lockedId).toBeNull();
		expect(ids(state)).toEqual([car.id, catastrophe.id]);
	});

	it("never lets a correct-looking letter after an error count as progress", () => {
		const { state } = type("wxa");
		expect(state.accepted).toBe(1);
		expect(state.typos).toBe(2);
	});

	it("counts nothing against you while there is nothing to type", () => {
		const idle = emptyTyping();
		expect(pressKey(idle, "b", [])).toEqual({ state: idle, events: [] });
	});

	it("is case-insensitive and ignores non-letters", () => {
		expect(type("C A").state.buffer).toBe("ca");
	});

	it("takes a space only where a sentence can be typed", () => {
		const sentence = { id: "s", text: "go on" };
		const { state, events } = type("go on", emptyTyping(), [sentence]);
		expect(events.at(-1)).toEqual({ type: "complete", wordId: "s" });
		expect(state.buffer).toBe("");
		const early = type("g ", emptyTyping(), [sentence]).state;
		expect(early).toMatchObject({ buffer: "g ", accepted: 1 });
	});

	it("only feeds a locked word, even if a new word with the same prefix appears", () => {
		const locked = type("wa", emptyTyping(), [water]).state;
		expect(locked.lockedId).toBe(water.id);
		const synced = syncWords(locked, [water, waxen]);
		const { state, events } = type("x", synced, [water, waxen]);
		expect(state.lockedId).toBe(water.id);
		expect(events).toEqual([{ type: "error", key: "x" }]);
	});
});

describe("pressBackspace / clearInput", () => {
	it("erasing the wrong letters lets the word complete", () => {
		const state = backspace(type("watttaer").state, 5);
		expect(state.buffer).toBe("wat");
		expect(type("er", state).events.at(-1)).toEqual({
			type: "complete",
			wordId: water.id,
		});
	});

	it("unlocks when backspacing above the unique prefix", () => {
		const state = backspace(type("cat").state, 1);
		expect(state.buffer).toBe("ca");
		expect(state.lockedId).toBeNull();
		expect(ids(state)).toEqual([car.id, catastrophe.id]);
	});

	it("resets fully when the last letter is erased", () => {
		const state = backspace(type("c").state, 1);
		expect(state).toEqual(emptyTyping());
	});

	it("clearInput wipes buffer and lock but keeps the typo count", () => {
		const { state } = type("cat");
		expect(clearInput(state)).toEqual(emptyTyping(state.typos));
	});
});

describe("syncWords", () => {
	it("clears input when the locked word disappears", () => {
		const { state } = type("cat");
		expect(syncWords(state, [car, water]).buffer).toBe("");
	});

	it("keeps state identical when nothing relevant changed", () => {
		const { state } = type("cat");
		expect(syncWords(state, [...words, cloud])).toBe(state);
	});

	it("clears input when all candidates disappear rather than retargeting", () => {
		const { state } = type("ca", emptyTyping(), [car, catastrophe, cloud]);
		expect(syncWords(state, [cloud])).toEqual(emptyTyping(state.typos));
	});

	it("narrows to the surviving candidate", () => {
		const { state } = type("ca");
		const next = syncWords(state, [catastrophe, water]);
		expect(ids(next)).toEqual([catastrophe.id]);
		expect(next.lockedId).toBe(catastrophe.id);
	});

	it("is not fooled by the caller mutating a word object in place", () => {
		const target = { id: "target", text: "water" };
		const { state } = type("wa", emptyTyping(), [target]);
		target.text = "waxen";
		expect(syncWords(state, [target])).toEqual(emptyTyping(state.typos));
	});

	it("drops a replacement word that reuses the id and even the typed prefix", () => {
		const target = { id: "target", text: "water" };
		const { state } = type("wa", emptyTyping(), [target]);
		const replaced = { id: "target", text: "waxen" };
		expect(syncWords(state, [replaced])).toEqual(emptyTyping(state.typos));
		expect(type("x", state, [replaced]).events).toEqual([
			{ type: "error", key: "x" },
		]);
	});

	it("does not take a lock while wrong letters remain, but does once they are erased", () => {
		const typed = type("cax").state;
		const synced = syncWords(typed, [catastrophe, water]);
		expect(ids(synced)).toEqual([catastrophe.id]);
		expect(synced.lockedId).toBeNull();
		const corrected = pressBackspace(synced, [catastrophe, water]);
		expect(corrected.buffer).toBe("ca");
		expect(corrected.lockedId).toBe(catastrophe.id);
	});

	it("drops a candidate whose text was replaced under the same id", () => {
		const { state } = type("ca");
		const next = syncWords(state, [{ ...car, text: "dog" }, catastrophe]);
		expect(ids(next)).toEqual([catastrophe.id]);
	});
});

describe("labelView", () => {
	it("shows the green prefix on every candidate before lock-on", () => {
		const { state } = type("ca");
		expect(labelView(state, car)).toEqual({
			highlighted: true,
			correct: "ca",
			wrong: "",
			rest: "r",
		});
		expect(labelView(state, catastrophe).rest).toBe("tastrophe");
	});

	it("does not highlight non-candidates that share only a first letter", () => {
		const { state } = type("ca", emptyTyping(), [car, catastrophe, cloud]);
		expect(labelView(state, cloud).highlighted).toBe(false);
	});

	it("shows typed text verbatim (green + red) while errors exist", () => {
		const { state } = type("watttaer");
		expect(labelView(state, water)).toEqual({
			highlighted: true,
			correct: "wat",
			wrong: "ttaer",
			rest: "",
		});
	});

	it("leaves words plain when nothing is typed", () => {
		expect(labelView(emptyTyping(), car)).toEqual({
			highlighted: false,
			correct: "",
			wrong: "",
			rest: "car",
		});
	});
});
