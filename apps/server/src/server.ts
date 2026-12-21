import { COOP_ROOM } from "@bot-typer/protocol";
import { defineRoom, defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { CoopRoom } from "./CoopRoom";

export const createServer = () =>
	defineServer({
		transport: new WebSocketTransport(),
		greet: false,
		rooms: { [COOP_ROOM]: defineRoom(CoopRoom) },
	});
