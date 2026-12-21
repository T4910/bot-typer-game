import type { ClientMessages, ServerMessages } from "@bot-typer/protocol";
import type { GameEvent, RejectReason, Snapshot } from "@bot-typer/sim";
import type { WordCompletion } from "../game/session";

export interface Channel {
	readonly code: string;
	readonly playerId: string;
	send<T extends keyof ClientMessages>(
		type: T,
		message?: ClientMessages[T],
	): void;
}

export interface RunListener {
	update(snapshot: Snapshot, events: readonly GameEvent[]): void;
	/** The connection came back: this is the whole state, and anything sent or received meanwhile may be lost. */
	resync(snapshot: Snapshot): void;
	rejected(wordId: string, reason: RejectReason): void;
}

interface Run {
	readonly id: number;
	readonly seed: number;
	/** The newest state, with floor words filled in. */
	snapshot: Snapshot;
}

/** A place in a co-op room. It outlives the runs played there and any dropped connection. */
export class CoopLink {
	private run: Run | null = null;
	private listener: RunListener | null = null;
	private seq = 0;

	constructor(
		private readonly channel: Channel,
		private readonly onNewRun: (link: CoopLink) => void,
	) {}

	get code() {
		return this.channel.code;
	}

	get playerId() {
		return this.channel.playerId;
	}

	get currentRun(): Readonly<Run> {
		if (!this.run) throw new Error("the room has not started yet");
		return this.run;
	}

	/** Follows the current run until it ends or the returned function is called. */
	listen(listener: RunListener): () => void {
		this.listener = listener;
		return () => {
			if (this.listener === listener) this.listener = null;
		};
	}

	submit(completion: WordCompletion) {
		this.seq++;
		this.channel.send("word", { seq: this.seq, ...completion });
	}

	restart() {
		this.channel.send("restart");
	}

	receiveStart({ run: id, seed, snapshot }: ServerMessages["start"]) {
		if (this.run?.id === id) {
			this.run.snapshot = snapshot;
			this.listener?.resync(snapshot);
			return;
		}
		this.run = { id, seed, snapshot };
		this.listener = null;
		this.onNewRun(this);
	}

	receiveUpdate({ snapshot, events }: ServerMessages["update"]) {
		if (!this.run) return;
		const floor = snapshot.floor ?? this.run.snapshot.floor;
		this.run.snapshot = { ...snapshot, floor };
		this.listener?.update(this.run.snapshot, events);
	}

	receiveRejection({ wordId, reason }: ServerMessages["rejected"]) {
		this.listener?.rejected(wordId, reason);
	}
}
