import type {
	GameEvent,
	RejectReason,
	Snapshot,
	WordSubmission,
} from "@bot-typer/sim";

export const COOP_ROOM = "coop";
export const DEFAULT_PORT = 2567;
export const MAX_PLAYERS = 4;

export interface JoinOptions {
	readonly name: string;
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

export interface ClientMessages {
	/** The client is listening. Nothing is sent to it before this, or after a dropped connection until it repeats this. */
	ready: undefined;
	word: WordSubmission;
	/** Stops the game for the whole room until anyone sends `resume`. */
	pause: undefined;
	resume: undefined;
	/** Starts a new run; ignored unless the current one is over. */
	restart: undefined;
}
