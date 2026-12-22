import { CONFIG } from "../config";
import { type TileCoord, tileCenter, tileOf } from "../map";
import { findPath, neighbours } from "../path";
import { angleTo, dist, type Vec, vec } from "../vec";
import { moveTowards, pushAway, resolveWalls } from "./bodies";
import type { DamageSource } from "./events";
import { groundFor } from "./ground";
import {
	chargesIn,
	emit,
	isTypingSentence,
	type Player,
	type World,
} from "./state";
import { pickSharedWords, refreshFloorWords } from "./vocabulary";

const ARRIVAL_EPSILON = 1e-6;

export function addPlayer(world: World, id: string, name: string): Player {
	const existing = world.players.get(id);
	if (existing) return existing;
	const { spawns } = world.map;
	const spawn = spawns[world.players.size % spawns.length] as Vec;
	const player: Player = {
		id,
		name,
		joinedAt: world.time,
		pos: tileCenter(spawn),
		facing: 0,
		faceTargetUntil: 0,
		hp: CONFIG.player.maxHp,
		state: "alive",
		path: [],
		floorWords: [],
		floorVersion: 0,
		reviveWord: null,
		lastHurtAt: Number.NEGATIVE_INFINITY,
		score: 0,
		kills: 0,
		lettersTyped: 0,
		typos: 0,
		lastSeq: 0,
		letterBudget: CONFIG.input.burstLetters,
		letterBudgetAt: world.time,
		stickyCharges: chargesIn(world.wave.number),
		sticky: { phase: "idle" },
		nearPortalSince: null,
	};
	world.players.set(id, player);
	refreshFloorWords(world, player);
	return player;
}

export function removePlayer(world: World, id: string) {
	world.players.delete(id);
	endIfEveryoneIsDown(world);
}

export function endIfEveryoneIsDown(world: World) {
	const players = [...world.players.values()];
	const isOver =
		players.length > 0 && players.every((p) => p.state === "downed");
	if (!isOver || world.phase === "over") return;
	world.phase = "over";
	emit(world, { type: "gameOver" });
}

export function faceTowards(world: World, player: Player, target: Vec) {
	player.facing = angleTo(player.pos, target);
	player.faceTargetUntil = world.time + CONFIG.player.faceTargetFor;
}

export function updatePlayers(world: World, dt: number) {
	for (const player of world.players.values()) {
		if (player.state !== "alive" || isTypingSentence(player)) continue;
		walk(world, player, dt);
		regenerate(world, player, dt);
		refreshFloorWords(world, player);
	}
}

/** Tiles to walk to reach `destination`'s centre from where the player stands, or null if unreachable. */
export function routeTo(
	world: World,
	player: Player,
	destination: TileCoord,
): TileCoord[] | null {
	const path = findPath(world.map, tileOf(player.pos), destination);
	if (path === null) return null;
	const center = tileCenter(destination);
	const offCentre = player.pos.x !== center.x || player.pos.y !== center.y;
	return path.length === 0 && offCentre ? [destination] : path;
}

const sameTile = (a: TileCoord, b: TileCoord) => a.x === b.x && a.y === b.y;

/** Pushes, knockback or crowd relocation can leave the next waypoint out of reach; re-plan to the same destination. */
function keepRouteValid(world: World, player: Player) {
	const next = player.path[0];
	const destination = player.path.at(-1);
	if (!next || !destination) return;
	const here = tileOf(player.pos);
	const reachable =
		sameTile(here, next) ||
		neighbours(world.map, here).some((step) => sameTile(step.tile, next));
	if (!reachable) player.path = routeTo(world, player, destination) ?? [];
}

function walk(world: World, player: Player, dt: number) {
	keepRouteValid(world, player);
	let budget = CONFIG.player.speed * dt;
	while (budget > ARRIVAL_EPSILON && player.path.length > 0) {
		const target = tileCenter(player.path[0] as Vec);
		if (world.time >= player.faceTargetUntil) {
			player.facing = angleTo(player.pos, target);
		}
		budget -= moveTowards(player.pos, target, budget);
		if (player.pos.x === target.x && player.pos.y === target.y) {
			player.path.shift();
		}
	}
}

function regenerate(world: World, player: Player, dt: number) {
	if (world.time - player.lastHurtAt < CONFIG.player.regenDelay) return;
	player.hp = Math.min(
		CONFIG.player.maxHp,
		player.hp + CONFIG.player.regenPerSecond * dt,
	);
}

export function damagePlayer(
	world: World,
	player: Player,
	damage: number,
	source: DamageSource,
	from: Vec,
	knockback = 0,
) {
	if (player.state !== "alive") return;
	player.hp = Math.max(0, player.hp - damage);
	player.lastHurtAt = world.time;
	emit(world, {
		type: "playerHit",
		playerId: player.id,
		damage,
		source,
		from: vec(from.x, from.y),
	});
	if (knockback > 0) {
		pushAway(player.pos, from, knockback);
		resolveWalls(groundFor(world.map, "player"), player.pos);
	}
	if (player.hp === 0) downPlayer(world, player);
}

function downPlayer(world: World, player: Player) {
	player.state = "downed";
	player.path = [];
	if (world.mode === "coop") {
		player.reviveWord = pickSharedWords(world, "revive", 1)[0] ?? null;
	}
	emit(world, { type: "playerDowned", playerId: player.id });
}

export const inReviveRange = (downed: Vec, reviver: Vec) =>
	dist(downed, reviver) <= CONFIG.player.reviveRange;

export function revivePlayer(world: World, player: Player, by: Player) {
	player.state = "alive";
	player.hp = CONFIG.player.reviveHp;
	player.reviveWord = null;
	player.lastHurtAt = world.time;
	player.nearPortalSince = null;
	emit(world, { type: "playerRevived", playerId: player.id, by: by.id });
}
