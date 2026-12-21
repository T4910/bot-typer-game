import { VERSION_MISMATCH } from "@bot-typer/protocol";
import type { Snapshot } from "@bot-typer/sim";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useApp } from "../game/store";
import { connect, type RoomCallbacks } from "./connect";
import { CoopLink } from "./coopLink";
import { joinCoop } from "./joinCoop";
import { wakeServer } from "./server";

vi.mock("./connect", () => ({ connect: vi.fn() }));
vi.mock("./server", () => ({ wakeServer: vi.fn() }));

const leave = vi.fn();
const app = () => useApp.getState();
const send = vi.fn();
const link = () =>
	new CoopLink(
		{ code: "ABCDEF", playerId: "me", send },
		{ onNewRun: vi.fn(), onTeamPause: vi.fn() },
	);

/** Joins a room that has not started yet, and returns what the connection calls back. */
async function join(): Promise<RoomCallbacks> {
	await joinCoop({ kind: "quick" }, "Ada");
	const callbacks = vi.mocked(connect).mock.lastCall?.[2];
	if (!callbacks) throw new Error("never connected");
	return callbacks;
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(connect).mockResolvedValue(leave);
	app().openLobby();
});

describe("joinCoop", () => {
	it("plays once the room starts, and leaves it on quitting", async () => {
		const { onNewRun } = await join();
		expect(app().screen).toBe("lobby");
		onNewRun(link());
		expect(app()).toMatchObject({ screen: "playing", connecting: false });
		app().quit();
		expect(leave).toHaveBeenCalledOnce();
	});

	it("leaves a room that was backed out of before it started", async () => {
		const { onNewRun, onLost } = await join();
		app().quit();
		expect(leave).toHaveBeenCalledOnce();
		onNewRun(link());
		onLost();
		expect(app()).toMatchObject({ screen: "menu", game: null });
	});

	it("leaves a room that was backed out of before it connected", async () => {
		vi.mocked(connect).mockImplementation(async () => {
			app().quit();
			return leave;
		});
		await joinCoop({ kind: "quick" }, "Ada");
		expect(leave).toHaveBeenCalledOnce();
		expect(app().leaveRoom).toBeNull();
	});

	it("says when the server is waking up", async () => {
		vi.mocked(wakeServer).mockImplementationOnce(async (onSlow) => {
			onSlow();
			expect(app().connecting).toBe(true);
			expect(app().notice).toContain("Waking");
		});
		await join();
	});

	it("never joins a room if the player left while the server was waking", async () => {
		vi.mocked(wakeServer).mockImplementationOnce(async (onSlow) => {
			app().quit();
			onSlow();
		});
		await joinCoop({ kind: "quick" }, "Ada");
		expect(connect).not.toHaveBeenCalled();
		expect(app()).toMatchObject({ screen: "menu", notice: null });
	});

	it.each([
		[522, "That room doesn't exist or is full."],
		[VERSION_MISMATCH, "The game has been updated. Refresh the page to play."],
		[undefined, "Couldn't reach the game server. Try again in a moment."],
	])("explains a failure with code %s", async (code, notice) => {
		vi.mocked(connect).mockRejectedValue(
			Object.assign(new Error("no"), code ? { code } : {}),
		);
		await joinCoop({ kind: "quick" }, "Ada");
		expect(app()).toMatchObject({ screen: "lobby", connecting: false, notice });
	});

	it("stops everyone on a team pause, and only goes on when the room says so", async () => {
		const { onNewRun, onTeamPause } = await join();
		const started = link();
		started.receiveStart({
			run: 1,
			seed: 1,
			snapshot: {} as Snapshot,
			pausedBy: null,
		});
		onNewRun(started);
		app().pause();
		app().pauseTeam();
		expect(send).toHaveBeenLastCalledWith("pause", { run: 1 });
		onTeamPause("Bo");
		expect(app()).toMatchObject({ screen: "paused", pausedBy: "Bo" });
		app().resume();
		expect(send).toHaveBeenLastCalledWith("resume", { run: 1 });
		expect(app().screen).toBe("paused");
		onTeamPause(null);
		expect(app()).toMatchObject({ screen: "playing", pausedBy: null });
	});

	it("keeps your own menu open when the room starts again unpaused", async () => {
		const { onNewRun, onTeamPause } = await join();
		onNewRun(link());
		app().pause();
		onTeamPause(null);
		expect(app().screen).toBe("paused");
		app().resume();
		expect(app().screen).toBe("playing");
	});

	it("returns to the lobby when the room is lost", async () => {
		const { onNewRun, onLost } = await join();
		onNewRun(link());
		onLost();
		expect(app()).toMatchObject({ screen: "lobby", game: null });
		expect(app().notice).toContain("lost");
	});
});
