import { useApp } from "../game/store";
import type { RoomRequest } from "./connect";
import { wakeServer } from "./server";

/** Colyseus's code for a room that is missing, full or closed. */
const ROOM_UNAVAILABLE = 522;

const joinProblem = (error: unknown) =>
	error instanceof Error && "code" in error && error.code === ROOM_UNAVAILABLE
		? "That room doesn't exist or is full."
		: "Couldn't reach the game server. Try again in a moment.";

/** Joins a room from the lobby and starts playing, or says why it couldn't. */
export async function joinCoop(request: RoomRequest, name: string) {
	const app = useApp.getState();
	const attempt = app.startConnecting();
	const isCurrent = () => useApp.getState().attempt === attempt;
	try {
		await wakeServer(() => {
			if (isCurrent()) app.showWaking();
		});
		if (!isCurrent()) return;
		const { connect } = await import("./connect");
		const leave = await connect(request, name, {
			onNewRun: (link) => {
				if (isCurrent()) app.startCoop(link);
			},
			onTeamPause: (pausedBy) => {
				if (isCurrent()) app.setTeamPause(pausedBy);
			},
			onConnection: (online) => {
				if (isCurrent()) app.setOnline(online);
			},
			onLost: () => {
				if (isCurrent()) app.openLobby("The connection to the room was lost.");
			},
		});
		if (isCurrent()) app.enterRoom(leave);
		else leave();
	} catch (error) {
		if (isCurrent()) app.openLobby(joinProblem(error));
	}
}
