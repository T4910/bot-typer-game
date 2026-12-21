import { describe, expect, it } from "vitest";
import { createLocalSession, STEP } from "./session";

describe("createLocalSession", () => {
	it("walks the player to a floor word once it is submitted", () => {
		const session = createLocalSession(7);
		const { players, floor } = session.frame().curr;
		const start = players[0];
		if (!start) throw new Error("no player");
		const distance = (w: { x: number; y: number }) =>
			Math.hypot(w.x + 0.5 - start.x, w.y + 0.5 - start.y);
		const target = [...floor.words].sort(
			(a, b) => distance(a) - distance(b),
		)[0];
		if (!target) throw new Error("no floor words");
		session.submit({
			wordId: target.id,
			text: target.text,
			keystrokes: { correct: target.text.length, wrong: 0 },
		});
		expect(session.advance(0)).toContainEqual({
			type: "playerMoved",
			playerId: session.playerId,
			to: { x: target.x + 0.5, y: target.y + 0.5 },
		});
		for (let i = 0; i < 60 && session.frame().curr.players[0]?.moving; i++)
			session.advance(STEP);
		const me = session.frame().curr.players[0];
		expect(me?.x).toBeCloseTo(target.x + 0.5, 1);
		expect(me?.y).toBeCloseTo(target.y + 0.5, 1);
	});

	it("stands still while paused and caps catch-up after a stall", () => {
		const session = createLocalSession(3);
		session.setPaused(true);
		session.advance(5);
		expect(session.frame().curr.time).toBe(0);
		session.setPaused(false);
		session.advance(5);
		expect(session.frame().curr.time).toBeLessThanOrEqual(0.25 + 1e-9);
	});

	it("keeps interpolation alpha within one step", () => {
		const session = createLocalSession(5);
		session.advance(STEP * 2.5);
		const { alpha } = session.frame();
		expect(alpha).toBeGreaterThanOrEqual(0);
		expect(alpha).toBeLessThan(1);
	});

	it("reports a word that didn't count as a rejected event", () => {
		const session = createLocalSession(3);
		session.submit({
			wordId: "nope",
			text: "nope",
			keystrokes: { correct: 4, wrong: 0 },
		});
		expect(session.advance(0)).toContainEqual({
			type: "rejected",
			wordId: "nope",
			reason: "unknown-word",
		});
	});

	it("never runs again once disposed", () => {
		const session = createLocalSession(4);
		session.dispose();
		session.setPaused(false);
		session.advance(1);
		const target = session.frame().curr.floor.words[0];
		if (!target) throw new Error("no floor words");
		session.submit({
			wordId: target.id,
			text: target.text,
			keystrokes: { correct: target.text.length, wrong: 0 },
		});
		expect(session.frame().curr.time).toBe(0);
		expect(session.advance(1)).toEqual([]);
	});

	it("answers a word submitted while paused with a rejection", () => {
		const session = createLocalSession(6);
		session.setPaused(true);
		session.submit({
			wordId: "w",
			text: "w",
			keystrokes: { correct: 1, wrong: 0 },
		});
		expect(session.advance(0)).toContainEqual({
			type: "rejected",
			wordId: "w",
			reason: "not-playing",
		});
	});
});
