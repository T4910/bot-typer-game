import { boundedCity, endlessCity } from "../city";
import { CONFIG, type EnemyKind, type Tier } from "../config";
import { type GameMap, isWalkable, type TileCoord } from "../map";
import { createRng, type Rng } from "../rng";
import { type Vec, vec } from "../vec";
import type { GameEvent } from "./events";

export type GameMode = "single" | "coop";

export interface Word {
	readonly id: string;
	readonly text: string;
}

export interface FloorWord extends Word {
	readonly slot: TileCoord;
}

/** How far a player has got with the sticky move, and what to type to go on. */
export type Sticky =
	| { readonly phase: "idle" }
	| { readonly phase: "offered"; readonly word: Word }
	| {
			readonly phase: "sentence";
			readonly word: Word;
			readonly endsAt: number | null;
	  };

export interface Player {
	readonly id: string;
	readonly name: string;
	readonly joinedAt: number;
	pos: Vec;
	facing: number;
	faceTargetUntil: number;
	hp: number;
	state: "alive" | "downed";
	path: TileCoord[];
	floorWords: FloorWord[];
	floorVersion: number;
	reviveWord: Word | null;
	lastHurtAt: number;
	score: number;
	kills: number;
	lettersTyped: number;
	typos: number;
	lastSeq: number;
	letterBudget: number;
	letterBudgetAt: number;
	stickyCharges: number;
	sticky: Sticky;
	/** Since when the player has stood beside a portal; null while they keep away. */
	nearPortalSince: number | null;
}

export type EnemyAttack =
	| { readonly phase: "ready" }
	| { readonly phase: "windup"; readonly until: number }
	| { readonly phase: "aiming"; readonly until: number; readonly aimAt: Vec }
	| { readonly phase: "cooldown"; readonly until: number };

export interface Enemy {
	readonly id: string;
	readonly kind: EnemyKind;
	readonly tier: Tier;
	/** The jammer that projects this hologram; null for a real enemy. */
	readonly projectedBy: string | null;
	pos: Vec;
	facing: number;
	words: Word[];
	stunnedUntil: number;
	attack: EnemyAttack;
	gunReadyAt: number;
	/** Whether it keeps coming when the players run far away, rather than going back into the wave. */
	readonly follows: boolean;
	/** Bites a runner has left before it wears out. */
	bitesLeft: number;
	/** When every player started running away from it, off-screen; null while it keeps up. */
	leftBehindSince: number | null;
}

export interface Bullet {
	readonly id: string;
	readonly ownerId: string;
	readonly velocity: Vec;
	readonly expiresAt: number;
	pos: Vec;
}

/** A dead titan that has yet to break open. */
export interface Husk {
	readonly pos: Vec;
	readonly facing: number;
	readonly opensAt: number;
}

export interface WaveState {
	number: number;
	remaining: number;
	nextSpawnAt: number;
	/** Runners of a started swarm that have yet to come out of a portal. */
	runnersDue: number;
	nextRunnerAt: number;
	/** Where the latest swarm has come out so far. */
	swarmEntrances: Vec[];
	/** Enemies the players outran, waiting to come back as they were. */
	recalled: {
		readonly kind: EnemyKind;
		readonly tier: Tier;
		readonly wordsLeft: number;
	}[];
	/** Places in the wave still kept for titans and for jammers. */
	titansDue: number;
	jammersDue: number;
	/** Whether the jammer out may be joined by a second one. */
	jammerMayPair: boolean;
	/** Runners still to send after a trail this wave. */
	trailRunnersLeft: number;
	nextWaveAt: number | null;
}

export interface Flow {
	readonly key: string;
	readonly field: Float64Array;
}

export interface World {
	readonly mode: GameMode;
	map: GameMap;
	readonly rng: Rng;
	time: number;
	phase: "playing" | "over";
	wave: WaveState;
	readonly players: Map<string, Player>;
	readonly enemies: Map<string, Enemy>;
	readonly bullets: Map<string, Bullet>;
	husks: Husk[];
	nextId: number;
	events: GameEvent[];
	/** Walking distances to the players, for each map that enemies walk on. */
	readonly flow: Map<GameMap, Flow>;
	/** Where each robot last stood clear of everyone, keyed by `enemy:<id>` / `player:<id>`. */
	clearPositions: Map<string, Vec>;
}

export interface WorldOptions {
	readonly seed: number;
	readonly mode: GameMode;
	readonly map?: GameMap;
}

const WORLD_RNG_SALT = 0x9e3779b9;

export function assertPlayableMap(map: GameMap) {
	const problems = [
		map.width > 0 && map.height > 0 ? null : "map has no area",
		map.tiles.length === map.width * map.height
			? null
			: "tile count does not match size",
		map.spawns.length > 0 ? null : "map has no spawns",
		map.portals.length > 0 ? null : "map has no portals",
		[...map.spawns, ...map.portals, ...map.slots].every((t) =>
			isWalkable(map, t.x, t.y),
		)
			? null
			: "spawns, portals and slots must be on walkable tiles",
	].filter((p) => p !== null);
	if (problems.length > 0)
		throw new Error(`Unplayable map: ${problems.join("; ")}`);
}

export function createWorld({ seed, mode, map: custom }: WorldOptions): World {
	const map =
		custom ??
		(mode === "single" ? endlessCity(seed, vec(0, 0)) : boundedCity(seed));
	assertPlayableMap(map);
	return {
		mode,
		map,
		rng: createRng(seed ^ WORLD_RNG_SALT),
		time: 0,
		phase: "playing",
		wave: {
			number: 0,
			remaining: 0,
			nextSpawnAt: 0,
			runnersDue: 0,
			nextRunnerAt: 0,
			swarmEntrances: [],
			recalled: [],
			titansDue: 0,
			jammersDue: 0,
			jammerMayPair: false,
			trailRunnersLeft: 0,
			nextWaveAt: CONFIG.wave.firstWaveDelay,
		},
		players: new Map(),
		enemies: new Map(),
		bullets: new Map(),
		husks: [],
		nextId: 1,
		events: [],
		flow: new Map(),
		clearPositions: new Map(),
	};
}

export const newId = (world: World, prefix: string) =>
	`${prefix}${world.nextId++}`;

export const emit = (world: World, event: GameEvent) => {
	world.events.push(event);
};

export function drainEvents(world: World): GameEvent[] {
	const events = world.events;
	world.events = [];
	return events;
}

export const alivePlayers = (world: World) =>
	[...world.players.values()].filter((p) => p.state === "alive");

/** Sticky moves each player gets in a wave. */
export const chargesIn = (wave: number) =>
	Math.floor(Math.max(0, wave - 1) / CONFIG.sticky.wavesPerCharge);

export const isTypingSentence = ({ sticky }: Player) =>
	sticky.phase === "sentence";

/** Everyone the enemies can hunt and hurt: a player typing a sticky sentence is left alone. */
export const exposedPlayers = (world: World) =>
	alivePlayers(world).filter((p) => !isTypingSentence(p));
