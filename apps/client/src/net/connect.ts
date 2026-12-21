import {
	COOP_ROOM,
	type JoinOptions,
	PROTOCOL_VERSION,
	type ServerMessages,
} from "@bot-typer/protocol";
import { Client } from "@colyseus/sdk";
import { CoopLink, type LinkEvents } from "./coopLink";
import { serverUrl } from "./server";

export type RoomRequest =
	| { readonly kind: "quick" }
	| { readonly kind: "create" }
	| { readonly kind: "code"; readonly code: string };

export interface RoomCallbacks extends LinkEvents {
	onConnection(online: boolean): void;
	/** The room is gone for good, whoever ended it. */
	onLost(): void;
}

/** About 26 seconds of trying; the server keeps the player's place for 30. */
const RECONNECT_TRIES = 9;

function requestRoom(request: RoomRequest, name: string) {
	const client = new Client(serverUrl());
	const options: JoinOptions = {
		name,
		version: PROTOCOL_VERSION,
		private: request.kind === "create",
	};
	switch (request.kind) {
		case "quick":
			return client.joinOrCreate(COOP_ROOM, options);
		case "create":
			return client.create(COOP_ROOM, options);
		case "code":
			return client.joinById(request.code, options);
	}
}

/** Joins a room and returns a way to leave it. The game begins when `onNewRun` is called. */
export async function connect(
	request: RoomRequest,
	name: string,
	callbacks: RoomCallbacks,
): Promise<() => void> {
	const room = await requestRoom(request, name);
	const link = new CoopLink(
		{
			code: room.roomId,
			playerId: room.sessionId,
			send: (type, message) => room.send(type, message),
		},
		callbacks,
	);
	room.reconnection.minUptime = 0;
	room.reconnection.maxRetries = RECONNECT_TRIES;
	room.onMessage("start", (message: ServerMessages["start"]) =>
		link.receiveStart(message),
	);
	room.onMessage("update", (message: ServerMessages["update"]) =>
		link.receiveUpdate(message),
	);
	room.onMessage("pause", (message: ServerMessages["pause"]) =>
		link.receivePause(message),
	);
	room.onMessage("rejected", (message: ServerMessages["rejected"]) =>
		link.receiveRejection(message),
	);
	room.onDrop(() => callbacks.onConnection(false));
	room.onReconnect(() => {
		callbacks.onConnection(true);
		room.send("ready");
	});
	room.onLeave(() => callbacks.onLost());
	room.send("ready");
	return () => void room.leave();
}
