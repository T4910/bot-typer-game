import {
	COOP_ROOM,
	type JoinOptions,
	PROTOCOL_VERSION,
	parseRoomCode,
	type ServerMessages,
	VERSION_MISMATCH,
} from "@bot-typer/protocol";
import { matchMaker } from "@colyseus/core";
import { Client, type Room } from "@colyseus/sdk";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createServer } from "./server";

const PORT = 25_670;
const server = createServer();
const client = new Client(`http://localhost:${PORT}`);

type Update = ServerMessages["update"];

interface Guest {
	readonly room: Room;
	readonly starts: ServerMessages["start"][];
	readonly updates: Update[];
	readonly pauses: ServerMessages["pause"][];
	readonly rejected: ServerMessages["rejected"][];
}

let guests: Guest[] = [];

async function enter(joining: Promise<Room>): Promise<Guest> {
	const room = await joining;
	const guest: Guest = {
		room,
		starts: [],
		updates: [],
		pauses: [],
		rejected: [],
	};
	guests.push(guest);
	room.onMessage("start", (m: ServerMessages["start"]) => guest.starts.push(m));
	room.onMessage("update", (m: Update) => guest.updates.push(m));
	room.onMessage("pause", (m: ServerMessages["pause"]) => guest.pauses.push(m));
	room.onMessage("rejected", (m: ServerMessages["rejected"]) =>
		guest.rejected.push(m),
	);
	room.reconnection.minUptime = 0;
	room.onReconnect(() => room.send("ready"));
	room.send("ready");
	await expect.poll(() => guest.starts.length).toBe(1);
	return guest;
}

const version = PROTOCOL_VERSION;

const create = (options: Omit<JoinOptions, "version">) =>
	enter(client.create(COOP_ROOM, { version, ...options }));

beforeAll(() => server.listen(PORT));
afterEach(async () => {
	await Promise.all(guests.map(({ room }) => room.leave()));
	guests = [];
});
afterAll(() => server.gracefullyShutdown(false));

describe("the co-op room", () => {
	it("is joined by its code, and both players see each other", async () => {
		const host = await create({ name: "Ada", private: true });
		expect(parseRoomCode(host.room.roomId)).toBe(host.room.roomId);
		const guest = await enter(
			client.joinById(host.room.roomId, { version, name: " Bo " }),
		);
		expect(guest.starts[0]?.seed).toBe(host.starts[0]?.seed);
		await expect
			.poll(() => host.updates.at(-1)?.snapshot.players.map((p) => p.name))
			.toEqual(["Ada", "Bo"]);
	});

	it("turns away a page from before an update, leaving the room alone", async () => {
		const host = await create({ name: "Ada", private: true });
		const outdated = client.joinById(host.room.roomId, { name: "Bo" });
		await expect(outdated).rejects.toMatchObject({ code: VERSION_MISMATCH });
		const seen = host.updates.length;
		await expect.poll(() => host.updates.length).toBeGreaterThan(seen);
		expect(host.updates.at(-1)?.snapshot.players).toHaveLength(1);
	});

	it("keeps private rooms out of quick play", async () => {
		const host = await create({ name: "Ada", private: true });
		const quick = () =>
			enter(client.joinOrCreate(COOP_ROOM, { version, name: "Q" }));
		const first = await quick();
		const second = await quick();
		expect(first.room.roomId).not.toBe(host.room.roomId);
		expect(second.room.roomId).toBe(first.room.roomId);
	});

	it("moves a player who types a floor word, and turns down a bad one", async () => {
		const { room, starts, updates, rejected } = await create({ name: "Ada" });
		const [word] = starts[0]?.snapshot.floor.words ?? [];
		if (!word) throw new Error("no floor words");
		room.send("word", {
			run: 1,
			seq: 1,
			wordId: word.id,
			text: word.text,
			typos: 0,
		});
		await expect
			.poll(() => updates.flatMap((u) => u.events).map((e) => e.type))
			.toContain("playerMoved");
		room.send("word", {
			run: 1,
			seq: 2,
			wordId: "nope",
			text: "nope",
			typos: 0,
		});
		room.send("word", "rubbish");
		await expect
			.poll(() => rejected)
			.toEqual([{ wordId: "nope", reason: "unknown-word" }]);
	});

	it("stands still while anyone has paused it, and tells newcomers", async () => {
		const host = await create({ name: "Ada", private: true });
		const join = (name: string) =>
			enter(client.joinById(host.room.roomId, { version, name }));
		const guest = await join("Bo");
		host.room.send("pause", { run: 1 });
		await expect.poll(() => guest.pauses).toEqual([{ pausedBy: "Ada" }]);
		const seen = guest.updates.length;
		const late = await join("Cy");
		expect(late.starts[0]?.pausedBy).toBe("Ada");
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(guest.updates).toHaveLength(seen);
		guest.room.send("resume", { run: 1 });
		await expect.poll(() => host.pauses.at(-1)).toEqual({ pausedBy: null });
		await expect.poll(() => guest.updates.length).toBeGreaterThan(seen);
	});

	it("ignores commands meant for another run, or sent before ready", async () => {
		const host = await create({ name: "Ada", private: true });
		const unready = await client.joinById(host.room.roomId, {
			version,
			name: "Bo",
		});
		unready.onMessage("*", () => {});
		unready.send("pause", { run: 1 });
		host.room.send("pause", { run: 2 });
		host.room.send("pause");
		const seen = host.updates.length;
		await expect.poll(() => host.updates.length).toBeGreaterThan(seen + 2);
		expect(host.pauses).toEqual([]);
		await unready.leave();
	});

	it("waits for a lone player who drops, then sends them everything again", async () => {
		const guest = await create({ name: "Ada" });
		await expect.poll(() => guest.updates.length).toBeGreaterThan(3);
		guest.room.connection.close();
		await expect.poll(() => guest.starts.length, { timeout: 5000 }).toBe(2);
		const [before, after] = guest.starts;
		expect(after?.run).toBe(before?.run);
		expect(after?.snapshot.floor.words.length).toBeGreaterThan(0);
		expect(after?.snapshot.players.map((p) => p.name)).toEqual(["Ada"]);
		const seen = guest.updates.at(-1)?.snapshot.time ?? 0;
		expect((after?.snapshot.time ?? 0) - seen).toBeLessThan(0.5);
	});

	it("survives a client that disappears halfway through joining", async () => {
		const { roomId, processId, sessionId } = await matchMaker.create(
			COOP_ROOM,
			{
				version,
				name: "Ada",
			},
		);
		const socket = new WebSocket(
			`ws://localhost:${PORT}/${processId}/${roomId}?sessionId=${sessionId}`,
		);
		await new Promise((resolve) => {
			socket.onmessage = resolve;
		});
		socket.close();
		const open = () => matchMaker.query({ name: COOP_ROOM });
		await expect.poll(open, { timeout: 5000 }).toEqual([]);
		await create({ name: "Bo" });
	});

	it("takes no more than four players", async () => {
		const host = await create({ name: "1", private: true });
		const join = () =>
			client.joinById(host.room.roomId, { version, name: "x" });
		for (let i = 0; i < 3; i++) await enter(join());
		await expect(join()).rejects.toThrow();
	});
});
