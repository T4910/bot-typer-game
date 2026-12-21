import type { ServerMessages } from "@bot-typer/protocol";
import {
	addPlayer,
	createWorld,
	type GameEvent,
	type Snapshot,
	snapshot,
} from "@bot-typer/sim";
import { describe, expect, it, vi } from "vitest";
import { CoopLink } from "./coopLink";
import { createCoopSession } from "./coopSession";
import { Playback } from "./playback";

const ME = "me";
const FRAME = 1 / 60;
const INTERVAL = 1 / 15;

function firstSnapshot(): Snapshot {
	const world = createWorld({ seed: 1, mode: "coop" });
	addPlayer(world, ME, "Me");
	const [x, y, facing] = [4, 0, 0];
	const words = ["bolt", "gear", "spring"].map((text) => ({ id: text, text }));
	return {
		...snapshot(world, ME),
		enemies: [
			{
				id: "e1",
				kind: "pincer",
				tier: 1,
				projectedBy: null,
				x,
				y,
				facing,
				words,
				attack: "ready",
				aimAt: null,
				stunned: false,
			},
		],
	};
}

const FIRST = firstSnapshot();
const at = (time: number): Snapshot => ({ ...FIRST, time });
const wave = (n: number): GameEvent => ({ type: "waveStarted", wave: n });

describe("Playback", () => {
	const shownTime = (playback: Playback) => {
		const { prev, curr, alpha } = playback.frame();
		return prev.time + (curr.time - prev.time) * alpha;
	};

	it("moves forward smoothly although snapshots arrive in bursts", () => {
		const playback = new Playback(at(0));
		let sent = 0;
		let last = 0;
		for (let frame = 1; frame < 600; frame++) {
			const now = frame * FRAME;
			const isBurst = frame % 8 === 0;
			while (isBurst && (sent + 1) * INTERVAL <= now)
				playback.push(at(++sent * INTERVAL), []);
			playback.advance(FRAME);
			const time = shownTime(playback);
			if (now > 2) {
				expect(time - last).toBeGreaterThan(FRAME * 0.5);
				expect(time - last).toBeLessThan(FRAME * 1.5);
				expect(now - time).toBeLessThan(0.4);
			}
			last = time;
		}
	});

	it("hands over each snapshot's events once, when it starts to show", () => {
		const playback = new Playback(at(0));
		playback.push(at(0.1), [wave(1)]);
		playback.push(at(0.2), [wave(2)]);
		const seen: GameEvent[] = [];
		for (let t = 0; t < 1; t += FRAME) seen.push(...playback.advance(FRAME));
		expect(seen).toEqual([wave(1), wave(2)]);
		expect(shownTime(playback)).toBeCloseTo(0.2);
	});

	it("shows a change made while the clock stood still, and its events once", () => {
		const playback = new Playback(at(1));
		playback.advance(FRAME);
		playback.push({ ...at(1), phase: "over" }, [{ type: "gameOver" }]);
		expect(playback.advance(FRAME)).toEqual([{ type: "gameOver" }]);
		expect(playback.advance(FRAME)).toEqual([]);
		expect(playback.frame().curr.phase).toBe("over");
	});

	it("skips ahead after a long gap and forgets what a hidden tab missed", () => {
		const playback = new Playback(at(0));
		for (let i = 1; i <= 900; i++) playback.push(at(i * INTERVAL), [wave(i)]);
		expect(playback.advance(FRAME).length).toBeLessThanOrEqual(30);
		expect(60 - shownTime(playback)).toBeLessThan(0.2);
	});
});

function joined() {
	const send = vi.fn();
	const onNewRun = vi.fn();
	const onTeamPause = vi.fn();
	const link = new CoopLink(
		{ code: "ABCDEF", playerId: ME, send },
		{ onNewRun, onTeamPause },
	);
	const start: ServerMessages["start"] = {
		run: 1,
		seed: 1,
		snapshot: firstSnapshot(),
		pausedBy: null,
	};
	link.receiveStart(start);
	return { link, send, onNewRun, onTeamPause, start };
}

describe("CoopLink", () => {
	it("keeps the last floor words when an update leaves them out", () => {
		const { link, start } = joined();
		link.receiveUpdate({ snapshot: { ...at(1), floor: null }, events: [] });
		expect(link.currentRun.snapshot.time).toBe(1);
		expect(link.currentRun.snapshot.floor).toEqual(start.snapshot.floor);
	});

	it("announces a new run, but not the same one again after reconnecting", () => {
		const { link, onNewRun, start } = joined();
		link.receiveStart({ ...start, snapshot: at(5) });
		expect(onNewRun).toHaveBeenCalledTimes(1);
		expect(link.currentRun.snapshot.time).toBe(5);
		link.receiveStart({ ...start, run: 2 });
		expect(onNewRun).toHaveBeenCalledTimes(2);
	});

	it("reports a team pause as it happens, and again after reconnecting", () => {
		const { link, onTeamPause, start } = joined();
		link.receivePause({ pausedBy: "Bo" });
		expect(onTeamPause).toHaveBeenLastCalledWith("Bo");
		link.receiveStart({ ...start, pausedBy: null });
		expect(onTeamPause).toHaveBeenLastCalledWith(null);
	});

	it("stops telling an old run's listener about a new one", () => {
		const { link, start } = joined();
		const update = vi.fn();
		link.listen({ update, resync: vi.fn(), rejected: vi.fn() });
		link.receiveStart({ ...start, run: 2 });
		link.receiveUpdate({ snapshot: at(1), events: [] });
		expect(update).not.toHaveBeenCalled();
	});
});

describe("createCoopSession", () => {
	const bolt = { wordId: "bolt", text: "bolt", typos: 0 };
	const enemyWords = (session: ReturnType<typeof createCoopSession>) =>
		session.frame().curr.enemies[0]?.words.map((w) => w.text);

	it("draws a shot at once and hides its word, then ignores the server's copy", () => {
		const { link, send } = joined();
		const session = createCoopSession(link);
		session.submit(bolt);
		expect(send).toHaveBeenCalledWith("word", { run: 1, seq: 1, ...bolt });
		expect(enemyWords(session)).toEqual(["gear", "spring"]);
		const [shot] = session.advance(0);
		expect(shot).toMatchObject({ type: "shot", enemyId: "e1" });

		const hit = at(0.1);
		const [enemy] = hit.enemies;
		if (!enemy) throw new Error("no enemy");
		const words = enemy.words.slice(1);
		link.receiveUpdate({
			snapshot: { ...hit, enemies: [{ ...enemy, words }] },
			events: [shot as GameEvent, wave(1)],
		});
		expect(session.advance(0.5)).toEqual([wave(1)]);
		expect(enemyWords(session)).toEqual(["gear", "spring"]);
	});

	it("still draws a teammate's shot", () => {
		const { link } = joined();
		const session = createCoopSession(link);
		const shot: GameEvent = {
			type: "shot",
			playerId: "mate",
			enemyId: "e1",
			wordId: "bolt",
			from: { x: 0, y: 0 },
			to: { x: 4, y: 0 },
		};
		link.receiveUpdate({ snapshot: at(0.1), events: [shot] });
		expect(session.advance(0.5)).toEqual([shot]);
	});

	it("skips the server's copy of a shot only once", () => {
		const { link } = joined();
		const session = createCoopSession(link);
		session.submit(bolt);
		const [shot] = session.advance(0);
		const update = (time: number) =>
			link.receiveUpdate({
				snapshot: { ...at(time), enemies: [] },
				events: [shot as GameEvent],
			});
		update(0.1);
		expect(session.advance(0.5)).toEqual([]);
		update(0.2);
		expect(session.advance(0.5)).toEqual([shot]);
	});

	it("brings a rejected word back", () => {
		const { link } = joined();
		const session = createCoopSession(link);
		session.submit(bolt);
		session.advance(0);
		link.receiveRejection({ wordId: "bolt", reason: "too-fast" });
		expect(enemyWords(session)).toEqual(["bolt", "gear", "spring"]);
		expect(session.advance(0)).toEqual([
			{ type: "rejected", wordId: "bolt", reason: "too-fast" },
		]);
	});

	it("hides a sticky word until the server answers with its sentence", () => {
		const { link } = joined();
		const session = createCoopSession(link);
		const offer = { id: "s1", text: "sticky" };
		const sentence = { id: "s2", text: "go on", timeLeft: 12 };
		const sticky = { charges: 1, offer, sentence: null };
		link.receiveUpdate({ snapshot: { ...at(0.1), sticky }, events: [] });
		session.advance(0.5);
		expect(session.frame().curr.sticky).toEqual(sticky);
		session.submit({ wordId: "s1", text: "sticky", typos: 0 });
		expect(session.frame().curr.sticky.offer).toBeNull();
		const started = { charges: 0, offer: null, sentence };
		link.receiveUpdate({
			snapshot: { ...at(0.6), sticky: started },
			events: [],
		});
		session.advance(0.5);
		expect(session.frame().curr.sticky).toEqual(started);
	});

	it("brings back words whose fate was lost with the connection", () => {
		const { link, start } = joined();
		const session = createCoopSession(link);
		session.submit(bolt);
		link.receiveStart({ ...start, snapshot: at(0.1) });
		session.advance(0.5);
		expect(enemyWords(session)).toEqual(["bolt", "gear", "spring"]);
	});

	it("shows how a paused game ended, live or after reconnecting", () => {
		const ended: Snapshot = { ...FIRST, phase: "over" };
		const live = joined();
		const watching = createCoopSession(live.link);
		live.link.receiveUpdate({
			snapshot: ended,
			events: [{ type: "gameOver" }],
		});
		expect(watching.advance(FRAME)).toEqual([{ type: "gameOver" }]);
		expect(watching.frame().curr.phase).toBe("over");

		const dropped = joined();
		const returning = createCoopSession(dropped.link);
		dropped.link.receiveUpdate({ snapshot: at(0.1), events: [wave(1)] });
		dropped.link.receiveStart({ ...dropped.start, snapshot: ended });
		expect(returning.advance(FRAME)).toEqual([]);
		expect(returning.frame().curr.phase).toBe("over");
	});

	it("draws a shot once even if it reaches the server after a reconnection", () => {
		const { link, start } = joined();
		const session = createCoopSession(link);
		session.submit(bolt);
		const [shot] = session.advance(0);
		link.receiveStart({ ...start, snapshot: at(0.1) });
		link.receiveUpdate({ snapshot: at(0.2), events: [shot as GameEvent] });
		expect(session.advance(0.5)).toEqual([]);
	});

	it("says nothing once disposed", () => {
		const { link, send } = joined();
		const session = createCoopSession(link);
		session.dispose();
		session.submit(bolt);
		link.receiveUpdate({ snapshot: at(0.1), events: [wave(1)] });
		expect(session.advance(0.5)).toEqual([]);
		expect(send).not.toHaveBeenCalled();
	});
});
