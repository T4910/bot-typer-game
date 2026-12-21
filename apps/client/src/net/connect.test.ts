import { Client, CloseCode } from "@colyseus/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { connect } from "./connect";

function fakeRoom() {
	const hooks = new Map<string, (value?: unknown) => void>();
	const on = (name: string) => (callback: () => void) =>
		void hooks.set(name, callback);
	return {
		hooks,
		room: {
			roomId: "ABCDEF",
			sessionId: "me",
			reconnection: {},
			send: vi.fn(),
			leave: vi.fn(),
			onMessage: (type: string, callback: () => void) => on(type)(callback),
			onDrop: on("drop"),
			onReconnect: on("reconnect"),
			onLeave: on("leave"),
		},
	};
}

const callbacks = {
	onNewRun: vi.fn(),
	onTeamPause: vi.fn(),
	onConnection: vi.fn(),
	onLost: vi.fn(),
};

async function connected() {
	const { hooks, room } = fakeRoom();
	vi.spyOn(Client.prototype, "joinOrCreate").mockResolvedValue(room as never);
	const leave = await connect({ kind: "quick" }, "Ada", callbacks);
	return { hooks, room, leave };
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal("location", { protocol: "http:", hostname: "localhost" });
});

describe("connect", () => {
	it("says it is listening, and again after every reconnection", async () => {
		const { hooks, room } = await connected();
		expect(room.send.mock.calls).toEqual([["ready"]]);
		hooks.get("drop")?.();
		hooks.get("reconnect")?.();
		expect(callbacks.onConnection.mock.calls).toEqual([[false], [true]]);
		expect(room.send.mock.calls).toEqual([["ready"], ["ready"]]);
	});

	it.each([CloseCode.CONSENTED, CloseCode.FAILED_TO_RECONNECT])(
		"reports the room as lost when it closes with code %i",
		async (code) => {
			const { hooks } = await connected();
			hooks.get("leave")?.(code);
			expect(callbacks.onLost).toHaveBeenCalledOnce();
		},
	);

	it("leaves the room when asked", async () => {
		const { room, leave } = await connected();
		leave();
		expect(room.leave).toHaveBeenCalledOnce();
	});
});
