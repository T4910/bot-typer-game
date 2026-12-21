import type { ServerMessages } from "@bot-typer/protocol";
import {
	addPlayer,
	createWorld,
	drainEvents,
	type GameEvent,
	type RejectReason,
	removePlayer,
	snapshot,
	step,
	submitWord,
	type WordSubmission,
	type World,
} from "@bot-typer/sim";

interface Member {
	readonly name: string;
	/** The floor words this player was last sent. */
	floorVersion: number;
}

/** One room's game across its runs, with no knowledge of the network. */
export class CoopGame {
	private readonly members = new Map<string, Member>();
	private runNumber = 0;
	private seed = 0;
	private world: World;
	private pauser: string | null = null;

	constructor(private readonly nextSeed: () => number) {
		this.world = this.beginRun();
	}

	get run() {
		return this.runNumber;
	}

	get isOver() {
		return this.world.phase === "over";
	}

	get pausedBy() {
		return this.pauser;
	}

	/** Returns whether the game was running and has now stopped. */
	pause(id: string): boolean {
		const member = this.members.get(id);
		if (!member || this.pauser !== null || this.isOver) return false;
		this.pauser = member.name;
		return true;
	}

	/** Returns whether the game was paused and now goes on. */
	resume(): boolean {
		if (this.pauser === null) return false;
		this.pauser = null;
		return true;
	}

	/** Returns whether the newcomer brought a finished game back to life. */
	join(id: string, name: string): boolean {
		this.members.set(id, { name, floorVersion: 0 });
		if (this.restart()) return true;
		addPlayer(this.world, id, name);
		return false;
	}

	/** Returns whether that ended the run, because everyone left is down. */
	leave(id: string): boolean {
		const wasOver = this.isOver;
		this.members.delete(id);
		removePlayer(this.world, id);
		if (this.isOver) this.pauser = null;
		return this.isOver && !wasOver;
	}

	/** Begins a new run with everyone still here; does nothing while one is being played. */
	restart(): boolean {
		if (!this.isOver) return false;
		this.world = this.beginRun();
		return true;
	}

	step(dt: number) {
		step(this.world, dt);
	}

	submit(id: string, submission: WordSubmission): RejectReason | null {
		if (this.pauser !== null) return "not-playing";
		const result = submitWord(this.world, id, submission);
		return result.ok ? null : result.reason;
	}

	startFor(id: string): ServerMessages["start"] {
		const view = snapshot(this.world, id);
		this.rememberFloor(id, view.floor.version);
		return {
			run: this.runNumber,
			seed: this.seed,
			snapshot: view,
			pausedBy: this.pauser,
		};
	}

	viewFor(id: string): ServerMessages["update"]["snapshot"] {
		const view = snapshot(this.world, id);
		const isKnown = this.members.get(id)?.floorVersion === view.floor.version;
		this.rememberFloor(id, view.floor.version);
		return isKnown ? { ...view, floor: null } : view;
	}

	takeEvents(): GameEvent[] {
		return drainEvents(this.world);
	}

	private rememberFloor(id: string, version: number) {
		const member = this.members.get(id);
		if (member) member.floorVersion = version;
	}

	private beginRun(): World {
		this.runNumber++;
		this.seed = this.nextSeed();
		const world = createWorld({ seed: this.seed, mode: "coop" });
		for (const [id, { name }] of this.members) addPlayer(world, id, name);
		return world;
	}
}
