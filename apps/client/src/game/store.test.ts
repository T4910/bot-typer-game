import { afterEach, describe, expect, it, vi } from "vitest";

const freshStore = async () => {
	vi.resetModules();
	return (await import("./store")).useApp;
};

afterEach(() => vi.unstubAllGlobals());

describe("the sound switch", () => {
	it("is remembered the next time the game opens", async () => {
		const saved = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => saved.get(key) ?? null,
			setItem: (key: string, value: string) => saved.set(key, value),
		});
		const first = await freshStore();
		expect(first.getState().muted).toBe(false);
		first.getState().toggleSound();
		expect((await freshStore()).getState().muted).toBe(true);
	});

	it("still works when the browser blocks storage", async () => {
		const blocked = () => {
			throw new Error("blocked");
		};
		vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
		const app = await freshStore();
		app.getState().toggleSound();
		expect(app.getState().muted).toBe(true);
	});
});
