import { describe, expect, it } from "vitest";
import { SCREEN_WORDS } from "./words";

describe("SCREEN_WORDS", () => {
	it.each(Object.entries(SCREEN_WORDS))(
		"gives every word on the %s screen its own first letter",
		(_, words) => {
			const initials = words.map((w) => w[0]);
			expect(new Set(initials).size).toBe(words.length);
		},
	);
});
