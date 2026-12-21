import type { GameEvent, Snapshot } from "@bot-typer/sim";
import type { Frame } from "../game/session";

/** Seconds shown behind the newest snapshot, so one that arrives late leaves no gap. */
const DELAY = 0.1;
/** How quickly the shown time drifts back to `DELAY`, as a share of the error per second. */
const DRIFT_RATE = 2;
/** Further behind than this, skip ahead instead of drifting. */
const MAX_LAG = 0.6;
/** A hidden tab stops playing but still receives, so only the latest arrivals are kept. */
const MAX_QUEUED = 30;

interface Arrival {
	readonly snapshot: Snapshot;
	readonly events: readonly GameEvent[];
}

/** Plays snapshots back smoothly although they arrive unevenly. Each one's events come out as it starts to show. */
export class Playback {
	private prev: Snapshot;
	private curr: Snapshot;
	private time: number;
	private readonly queue: Arrival[] = [];

	constructor(first: Snapshot) {
		this.prev = first;
		this.curr = first;
		this.time = first.time;
	}

	push(snapshot: Snapshot, events: readonly GameEvent[]) {
		this.queue.push({ snapshot, events });
		if (this.queue.length > MAX_QUEUED) this.queue.shift();
	}

	advance(seconds: number): GameEvent[] {
		const newest = (this.queue.at(-1)?.snapshot ?? this.curr).time;
		const target = newest - DELAY;
		const drift = (target - this.time) * Math.min(1, DRIFT_RATE * seconds);
		const next =
			target - this.time > MAX_LAG ? target : this.time + seconds + drift;
		this.time = Math.min(newest, Math.max(this.time, next));

		const events: GameEvent[] = [];
		while (this.isNextDue()) {
			const arrival = this.queue.shift() as Arrival;
			if (!this.isRevision(arrival)) this.prev = this.curr;
			this.curr = arrival.snapshot;
			events.push(...arrival.events);
		}
		return events;
	}

	/** Shows `snapshot` at once and forgets whatever was still waiting. */
	reset(snapshot: Snapshot) {
		this.queue.length = 0;
		this.prev = snapshot;
		this.curr = snapshot;
		this.time = snapshot.time;
	}

	/** The game's clock stands still while it is paused, so its state can change without it. */
	private isRevision({ snapshot }: Arrival) {
		return snapshot.time <= this.curr.time;
	}

	private isNextDue() {
		const [next] = this.queue;
		if (!next) return false;
		return this.curr.time < this.time || this.isRevision(next);
	}

	frame(): Frame {
		const { prev, curr, time } = this;
		const span = curr.time - prev.time;
		const alpha = span > 0 ? Math.min(1, (time - prev.time) / span) : 1;
		return { prev, curr, alpha };
	}
}
