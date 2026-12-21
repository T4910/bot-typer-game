import { randomInt } from "node:crypto";
import {
	MAX_PLAYERS,
	PROTOCOL_VERSION,
	parseName,
	parseRun,
	parseSubmission,
	roomCode,
	type ServerMessages,
	VERSION_MISMATCH,
} from "@bot-typer/protocol";
import { CONFIG } from "@bot-typer/sim";
import { type Client, matchMaker, Room, ServerError } from "@colyseus/core";
import { CoopGame } from "./coopGame";

const RECONNECT_SECONDS = 30;
const STEPS_PER_UPDATE = 2;
const MAX_SEED = 2 ** 31;

type CoopClient = Client<{ messages: ServerMessages }>;

async function unusedCode(): Promise<string> {
	const code = roomCode(randomInt);
	const [taken] = await matchMaker.query({ roomId: code });
	return taken ? unusedCode() : code;
}

export class CoopRoom extends Room<{ client: CoopClient }> {
	override maxClients = MAX_PLAYERS;
	override maxMessagesPerSecond = 40;
	private readonly game = new CoopGame(() => randomInt(MAX_SEED));
	private readonly listening = new Set<CoopClient>();
	private steps = 0;

	override messages = {
		ready: (client: CoopClient) => {
			this.listening.add(client);
			client.send("start", this.game.startFor(client.sessionId));
		},
		word: (client: CoopClient, message: unknown) => {
			const submission = parseSubmission(message);
			if (!submission || !this.isInRun(client, message)) return;
			const reason = this.game.submit(client.sessionId, submission);
			if (reason)
				client.send("rejected", { wordId: submission.wordId, reason });
		},
		pause: (client: CoopClient, message: unknown) => {
			if (!this.isInRun(client, message)) return;
			if (!this.game.pause(client.sessionId)) return;
			this.sendUpdates();
			this.announcePause();
		},
		resume: (client: CoopClient, message: unknown) => {
			if (!this.isInRun(client, message)) return;
			if (this.game.resume()) this.announcePause();
		},
		restart: (client: CoopClient, message: unknown) => {
			if (!this.isInRun(client, message)) return;
			if (this.game.restart()) this.announceRun();
		},
	};

	override async onCreate(options?: { private?: unknown }) {
		this.roomId = await unusedCode();
		if (options?.private === true) await this.setPrivate(true);
		this.setFixedTimestep(({ dt }) => this.advance(dt), CONFIG.tickRate);
	}

	override onJoin(
		client: CoopClient,
		options?: { name?: unknown; version?: unknown },
	) {
		if (options?.version !== PROTOCOL_VERSION)
			throw new ServerError(VERSION_MISMATCH, "version mismatch");
		const restarted = this.game.join(
			client.sessionId,
			parseName(options?.name),
		);
		if (restarted) this.announceRun();
	}

	override onDrop(client: CoopClient) {
		this.stopSendingTo(client.sessionId);
		// Rejects when the wait runs out or the client never finished joining; Colyseus then calls `onLeave`.
		this.allowReconnection(client, RECONNECT_SECONDS).catch(() => {});
	}

	override onLeave(client: CoopClient) {
		this.stopSendingTo(client.sessionId);
		if (!this.game.leave(client.sessionId)) return;
		this.sendUpdates();
		this.announcePause();
	}

	private isInRun(client: CoopClient, message: unknown) {
		return this.listening.has(client) && parseRun(message) === this.game.run;
	}

	/** The game waits while nobody is connected, so a lone player who drops comes back to the same moment. */
	private advance(dt: number) {
		const isWaiting = this.listening.size === 0 || this.game.pausedBy !== null;
		if (isWaiting || this.game.isOver) return;
		this.game.step(dt);
		this.steps++;
		if (this.steps % STEPS_PER_UPDATE === 0 || this.game.isOver)
			this.sendUpdates();
	}

	private sendUpdates() {
		const events = this.game.takeEvents();
		for (const client of this.listening) {
			const snapshot = this.game.viewFor(client.sessionId);
			client.send("update", { snapshot, events });
		}
	}

	private announceRun() {
		for (const client of this.listening)
			client.send("start", this.game.startFor(client.sessionId));
	}

	private announcePause() {
		const { pausedBy } = this.game;
		for (const client of this.listening) client.send("pause", { pausedBy });
	}

	private stopSendingTo(sessionId: string) {
		for (const client of this.listening)
			if (client.sessionId === sessionId) this.listening.delete(client);
	}
}
