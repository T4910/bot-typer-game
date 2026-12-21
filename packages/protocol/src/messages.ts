import type {
	GameEvent,
	RejectReason,
	Snapshot,
	WordSubmission,
} from "@bot-typer/sim";

export const COOP_ROOM = "coop";
export const DEFAULT_PORT = 2567;
export const MAX_PLAYERS = 4;
/** Raise it with any change that an already open page would not understand. */
export const PROTOCOL_VERSION = 5;
/** The error code for joining with another version. */
export const VERSION_MISMATCH = 4426;

export interface JoinOptions {
	readonly name: string;
	readonly version: number;
	/** Only used by whoever creates the room; keeps it out of quick play. */
	readonly private?: boolean;
}

/** Floor words rarely change, so they are null when the player already has them. */
export type SnapshotUpdate = Omit<Snapshot, "floor"> & {
	readonly floor: Snapshot["floor"] | null;
};

export interface ServerMessages {
	/** The current run in full: the answer to `ready`, and sent again when a new run begins. */
	start: {
		readonly run: number;
		readonly seed: number;
		readonly snapshot: Snapshot;
		readonly pausedBy: string | null;
	};
	/** Sent to everyone when the game stops or goes on; `pausedBy` is the name of whoever stopped it. */
	pause: { readonly pausedBy: string | null };
	update: {
		readonly snapshot: SnapshotUpdate;
		readonly events: readonly GameEvent[];
	};
	rejected: { readonly wordId: string; readonly reason: RejectReason };
}

/** Says which run a command is meant for, so one that arrives late never touches the next run. */
export interface InRun {
	readonly run: number;
}

export interface ClientMessages {
	/** The client is listening. Nothing is sent to it or accepted from it before this, or after a dropped connection until it repeats this. */
	ready: undefined;
	word: WordSubmission & InRun;
	/** Stops the game for the whole room until anyone sends `resume`. */
	pause: InRun;
	resume: InRun;
	/** Starts a new run; ignored unless the current one is over. */
	restart: InRun;
}
