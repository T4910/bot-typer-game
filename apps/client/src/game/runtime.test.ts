import { describe, expect, it } from "vitest";
import { isFrozen } from "./runtime";
import { testRuntime } from "./test-runtime";

describe("isFrozen", () => {
	const { session: single } = testRuntime();
	const coop = { ...single, pausable: false };
	const menu = { screen: "paused", pausedBy: null } as const;

	it("stops a single-player game behind the pause screen, but not a co-op one", () => {
		expect(isFrozen(single, menu)).toBe(true);
		expect(isFrozen(coop, menu)).toBe(false);
	});

	it("stops a co-op game the team has paused", () => {
		expect(isFrozen(coop, { ...menu, pausedBy: "Bo" })).toBe(true);
	});
});
