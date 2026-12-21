import { CONFIG, type EnemyKind, type Tier } from "../config";
import {
	type GameMap,
	hasLineOfSight,
	isInside,
	isWalkable,
	type TileCoord,
	tileCenter,
	tileIndex,
	tileOf,
} from "../map";
import { distanceField, downhill, uphill } from "../path";
import type { Rng } from "../rng";
import { angleTo, dist, type Vec, vec } from "../vec";
import type { WordPool } from "../words";
import { enemyRadius, moveTowards, pushAway, resolveWalls } from "./bodies";
import { fireBullet } from "./bullets";
import type { DamageSource } from "./events";
import { groundFor } from "./ground";
import { damagePlayer } from "./players";
import { award } from "./score";
import {
	type Enemy,
	emit,
	exposedPlayers,
	newId,
	type Player,
	type World,
} from "./state";
import { pickSharedWords } from "./vocabulary";

const POOL_BY_TIER: Record<Tier, WordPool> = {
	1: "tier1",
	2: "tier2",
	3: "tier3",
};

function wordPool(
	kind: EnemyKind,
	tier: Tier,
	projectedBy: string | null,
): WordPool {
	if (projectedBy !== null) return "misspelt";
	return kind === "runner" ? "floor" : POOL_BY_TIER[tier];
}

const FOLLOWER_KINDS: readonly EnemyKind[] = CONFIG.enemy.followers.kinds;

const rollFollows = (world: World, kind: EnemyKind) =>
	FOLLOWER_KINDS.includes(kind) &&
	world.rng.next() < CONFIG.enemy.followers.share;

function rollBites(rng: Rng): number {
	const odds = CONFIG.enemy.runner.biteOdds;
	let roll = rng.next();
	for (const [i, chance] of odds.entries()) {
		roll -= chance;
		if (roll < 0) return i + 1;
	}
	return odds.length;
}

interface Origin {
	readonly projectedBy?: string | null;
	readonly releasedFrom?: Vec | null;
	readonly follows?: boolean;
}

export function spawnEnemy(
	world: World,
	kind: EnemyKind,
	tier: Tier,
	pos: Vec,
	{ projectedBy = null, releasedFrom = null, follows }: Origin = {},
): Enemy {
	const enemy: Enemy = {
		id: newId(world, "e"),
		kind,
		tier,
		projectedBy,
		pos: vec(pos.x, pos.y),
		facing: 0,
		words: pickSharedWords(
			world,
			wordPool(kind, tier, projectedBy),
			CONFIG.enemy[kind].words,
		),
		stunnedUntil: 0,
		attack: { phase: "ready" },
		gunReadyAt: 0,
		follows: follows ?? rollFollows(world, kind),
		bitesLeft:
			kind === "runner" && projectedBy === null ? rollBites(world.rng) : 0,
		leftBehindSince: null,
	};
	world.enemies.set(enemy.id, enemy);
	emit(world, {
		type: "enemySpawned",
		enemyId: enemy.id,
		projectedBy,
		releasedFrom,
		pos: vec(pos.x, pos.y),
	});
	return enemy;
}

/** Takes an enemy out of the world, along with any holograms it projects. */
export function removeEnemy(world: World, enemy: Enemy) {
	world.enemies.delete(enemy.id);
	if (enemy.projectedBy !== null) {
		emit(world, {
			type: "hologramVanished",
			enemyId: enemy.id,
			projectedBy: enemy.projectedBy,
			pos: vec(enemy.pos.x, enemy.pos.y),
		});
	}
	for (const hologram of hologramsOf(world, enemy))
		removeEnemy(world, hologram);
}

const hologramsOf = (world: World, jammer: Enemy) =>
	[...world.enemies.values()].filter((e) => e.projectedBy === jammer.id);

export function destroyEnemy(world: World, enemy: Enemy, by: Player | null) {
	removeEnemy(world, enemy);
	if (enemy.projectedBy !== null) return;
	emit(world, {
		type: "enemyDied",
		enemyId: enemy.id,
		kind: enemy.kind,
		tier: enemy.tier,
		pos: vec(enemy.pos.x, enemy.pos.y),
		playerId: by?.id ?? null,
	});
	if (enemy.kind === "titan") {
		world.husks.push({
			pos: vec(enemy.pos.x, enemy.pos.y),
			facing: enemy.facing,
			opensAt: world.time + CONFIG.enemy.titan.opensAfter,
		});
	}
}

const isRealRunner = (enemy: Enemy) =>
	enemy.kind === "runner" && enemy.projectedBy === null;

/** A runner blowing up as it dies: every enemy beside it but a titan loses a word, and if nobody shot it, the players beside it are hurt. */
function explode(world: World, runner: Enemy, shooter: Player | null) {
	const { radius, damage } = CONFIG.enemy.runner.explosion;
	const at = vec(runner.pos.x, runner.pos.y);
	emit(world, { type: "exploded", enemyId: runner.id, pos: at });
	if (shooter === null) {
		for (const player of exposedPlayers(world))
			if (dist(player.pos, at) <= radius + CONFIG.player.radius)
				damagePlayer(world, player, damage, "blast", at);
	}
	const caught = [...world.enemies.values()].filter(
		(e) =>
			e.kind !== "titan" && dist(e.pos, at) <= radius + enemyRadius(e.kind),
	);
	for (const enemy of caught)
		if (world.enemies.has(enemy.id)) loseWord(world, enemy, shooter, at);
}

function loseWord(
	world: World,
	enemy: Enemy,
	shooter: Player | null,
	blastAt: Vec,
) {
	if (enemy.words.length > 1) {
		enemy.words = enemy.words.slice(1);
		flinch(world, enemy, blastAt);
		emit(world, { type: "blasted", enemyId: enemy.id });
		return;
	}
	destroyEnemy(world, enemy, shooter);
	if (shooter && enemy.projectedBy === null) award(shooter, 0, enemy.tier);
	if (isRealRunner(enemy)) explode(world, enemy, shooter);
}

/** Removes one word; returns true if that was the enemy's last word. */
export function hitEnemy(
	world: World,
	enemy: Enemy,
	wordId: string,
	shooter: Player,
): boolean {
	enemy.words = enemy.words.filter((w) => w.id !== wordId);
	if (enemy.words.length === 0) {
		destroyEnemy(world, enemy, shooter);
		if (isRealRunner(enemy)) explode(world, enemy, shooter);
		return true;
	}
	flinch(world, enemy, shooter.pos);
	return false;
}

/** Staggers a struck enemy away from `from`, breaking off any attack it was winding up. */
function flinch(world: World, enemy: Enemy, from: Vec) {
	enemy.stunnedUntil = Math.max(
		enemy.stunnedUntil,
		world.time + CONFIG.enemy.stun,
	);
	if (enemy.attack.phase === "windup" || enemy.attack.phase === "aiming") {
		const recovery = CONFIG.enemy[enemy.kind].interruptedCooldown;
		enemy.attack = {
			phase: "cooldown",
			until: world.time + CONFIG.enemy.stun + recovery,
		};
	}
	pushAway(enemy.pos, from, CONFIG.enemy[enemy.kind].knockback);
	resolveWalls(groundFor(world.map, enemy.kind), enemy.pos);
}

const NEARBY = 2;

/** The tile itself, or the nearest ones an enemy can stand on when it doesn't fit there. */
function groundNear(map: GameMap, t: TileCoord): TileCoord[] {
	if (isWalkable(map, t.x, t.y)) return [t];
	const side = Array.from({ length: 2 * NEARBY + 1 }, (_, i) => i - NEARBY);
	const free = side
		.flatMap((dy) => side.map((dx) => vec(t.x + dx, t.y + dy)))
		.filter(({ x, y }) => isWalkable(map, x, y));
	if (free.length === 0) return [];
	const nearest = Math.min(...free.map((at) => dist(at, t)));
	return free.filter((at) => dist(at, t) === nearest);
}

function chaseField(world: World, map: GameMap): Float64Array {
	const players = exposedPlayers(world).map((p) => tileOf(p.pos));
	const key = players
		.map((t) => tileIndex(map, t))
		.sort()
		.join(",");
	const known = world.flow.get(map);
	if (known?.key === key) return known.field;
	const sources = players.flatMap((t) => groundNear(map, t));
	const field = distanceField(map, sources, CONFIG.enemy.chaseWalk);
	world.flow.set(map, { key, field });
	return field;
}

/** Whether the enemy is near enough on foot to find its way to a player. */
export function isOnTrail(world: World, enemy: Enemy): boolean {
	const { map } = groundFor(world.map, enemy.kind);
	const here = tileOf(enemy.pos);
	if (!isInside(map, here.x, here.y)) return false;
	const steps = chaseField(world, map)[tileIndex(map, here)] as number;
	return Number.isFinite(steps);
}

function nearestPlayer(world: World, from: Vec): Player | null {
	let nearest: Player | null = null;
	let best = Number.POSITIVE_INFINITY;
	for (const player of exposedPlayers(world)) {
		const d = dist(player.pos, from);
		if (d < best) {
			best = d;
			nearest = player;
		}
	}
	return nearest;
}

type Behaviour = (
	world: World,
	enemy: Enemy,
	target: Player,
	dt: number,
) => void;

const BEHAVIOURS: Record<EnemyKind, Behaviour> = {
	pincer: updatePincer,
	gunner: updateGunner,
	runner: updateRunner,
	jammer: updateJammer,
	titan: updateTitan,
};

export function updateEnemies(world: World, dt: number) {
	for (const enemy of world.enemies.values()) {
		const target = nearestPlayer(world, enemy.pos);
		if (target === null) {
			standDown(enemy);
			continue;
		}
		if (enemy.attack.phase === "cooldown" && world.time >= enemy.attack.until) {
			enemy.attack = { phase: "ready" };
		}
		BEHAVIOURS[enemy.kind](world, enemy, target, dt);
	}
}

function standDown(enemy: Enemy) {
	const { phase } = enemy.attack;
	if (phase === "windup" || phase === "aiming")
		enemy.attack = { phase: "ready" };
}

function advance(world: World, enemy: Enemy, towards: Vec, dt: number) {
	if (world.time < enemy.stunnedUntil) return;
	const speed = CONFIG.enemy[enemy.kind].speed[enemy.tier];
	enemy.facing = angleTo(enemy.pos, towards);
	moveTowards(enemy.pos, towards, speed * dt);
}

/** Returns false when no neighbouring tile is any better. */
function followField(
	world: World,
	enemy: Enemy,
	direction: "towards" | "away",
	dt: number,
): boolean {
	const { map } = groundFor(world.map, enemy.kind);
	const field = chaseField(world, map);
	const here = tileOf(enemy.pos);
	const next =
		direction === "towards"
			? downhill(map, field, here)
			: uphill(map, field, here);
	if (next === null) return false;
	advance(world, enemy, tileCenter(next), dt);
	return true;
}

function updatePincer(world: World, enemy: Enemy, target: Player, dt: number) {
	chaseAndStrike(world, enemy, CONFIG.enemy.pincer, "claw", target, dt);
}

function updateRunner(world: World, enemy: Enemy, target: Player, dt: number) {
	const config = CONFIG.enemy.runner;
	if (enemy.projectedBy !== null && gapTo(enemy, target) <= config.reach) {
		removeEnemy(world, enemy);
		return;
	}
	const bite = chaseAndStrike(world, enemy, config, "bite", target, dt);
	if (bite !== "hit") return;
	enemy.bitesLeft--;
	if (enemy.bitesLeft > 0) return;
	destroyEnemy(world, enemy, null);
	if (world.rng.next() < config.explosion.wornOutChance)
		explode(world, enemy, null);
}

const gapTo = (enemy: Enemy, target: Player) =>
	dist(enemy.pos, target.pos) - enemyRadius(enemy.kind) - CONFIG.player.radius;

function updateJammer(world: World, enemy: Enemy, target: Player, dt: number) {
	const { standOff, projectRange, projectEvery, maxHolograms } =
		CONFIG.enemy.jammer;
	const range = dist(enemy.pos, target.pos);
	const inSight = hasLineOfSight(world.map, enemy.pos, target.pos);
	if (range > standOff || !inSight) approach(world, enemy, target, dt);
	else enemy.facing = angleTo(enemy.pos, target.pos);

	const canProject =
		inSight &&
		range <= projectRange &&
		enemy.attack.phase === "ready" &&
		world.time >= enemy.stunnedUntil &&
		hologramsOf(world, enemy).length < maxHolograms;
	if (!canProject) return;
	enemy.attack = { phase: "cooldown", until: world.time + projectEvery };
	const at = vec(enemy.pos.x, enemy.pos.y);
	moveTowards(at, target.pos, enemyRadius("jammer") + enemyRadius("runner"));
	spawnEnemy(world, "runner", 1, at, { projectedBy: enemy.id });
}

type Melee = (typeof CONFIG.enemy)["pincer" | "runner" | "titan"];

/** Returns how a strike went on the tick it lands, and null on every other. */
function chaseAndStrike(
	world: World,
	enemy: Enemy,
	config: Melee,
	source: DamageSource,
	target: Player,
	dt: number,
): "hit" | "miss" | null {
	if (enemy.attack.phase === "windup") {
		if (world.time < enemy.attack.until) return null;
		enemy.attack = { phase: "cooldown", until: world.time + config.cooldown };
		return strike(world, enemy, config, source, target);
	}

	if (gapTo(enemy, target) <= config.reach) {
		enemy.facing = angleTo(enemy.pos, target.pos);
		if (enemy.attack.phase === "ready" && world.time >= enemy.stunnedUntil) {
			enemy.attack = { phase: "windup", until: world.time + config.windup };
			emit(world, { type: "strikeStart", enemyId: enemy.id });
		}
		return null;
	}

	approach(world, enemy, target, dt);
	return null;
}

function approach(world: World, enemy: Enemy, target: Player, dt: number) {
	const { map } = groundFor(world.map, enemy.kind);
	const close =
		dist(enemy.pos, target.pos) <= CONFIG.enemy.directChaseRange &&
		hasLineOfSight(map, enemy.pos, target.pos);
	if (close || !followField(world, enemy, "towards", dt))
		advance(world, enemy, target.pos, dt);
}

function strike(
	world: World,
	enemy: Enemy,
	config: Melee,
	source: DamageSource,
	target: Player,
): "hit" | "miss" {
	const { damage, playerKnockback, hitReach, hitsEveryone } = config;
	const aimedAt = hitsEveryone ? exposedPlayers(world) : [target];
	const struck = aimedAt.filter((p) => gapTo(enemy, p) <= hitReach);
	for (const player of struck)
		damagePlayer(world, player, damage, source, enemy.pos, playerKnockback);
	return struck.length > 0 ? "hit" : "miss";
}

/** Shoots from afar without breaking stride, and slams whoever is near. */
function updateTitan(world: World, enemy: Enemy, target: Player, dt: number) {
	const config = CONFIG.enemy.titan;
	if (takeAim(world, enemy, config.gun, target)) {
		if (gapTo(enemy, target) > config.reach) approach(world, enemy, target, dt);
		return;
	}
	const slam = chaseAndStrike(world, enemy, config, "slam", target, dt);
	if (slam === null) return;
	enemy.stunnedUntil = world.time + config.slamRecovery;
	emit(world, { type: "slammed", enemyId: enemy.id });
}

type Gun = typeof CONFIG.enemy.gunner | typeof CONFIG.enemy.titan.gun;

/** Aims and fires whenever it can; returns true while it is busy with that. */
function takeAim(
	world: World,
	enemy: Enemy,
	gun: Gun,
	target: Player,
): boolean {
	const { attack } = enemy;
	if (attack.phase === "aiming") {
		if (world.time < attack.until) return true;
		fireBullet(world, enemy, attack.aimAt);
		enemy.attack = { phase: "ready" };
		enemy.gunReadyAt = world.time + gun.cooldown;
		return true;
	}

	const range = dist(enemy.pos, target.pos);
	const canAim =
		attack.phase === "ready" &&
		world.time >= enemy.stunnedUntil &&
		world.time >= enemy.gunReadyAt &&
		range >= gun.minRange &&
		range <= gun.maxRange &&
		hasLineOfSight(world.map, enemy.pos, target.pos);
	if (!canAim) return false;
	const aimAt = vec(target.pos.x, target.pos.y);
	enemy.facing = angleTo(enemy.pos, aimAt);
	enemy.attack = { phase: "aiming", until: world.time + gun.aimTime, aimAt };
	emit(world, {
		type: "aimStart",
		enemyId: enemy.id,
		from: vec(enemy.pos.x, enemy.pos.y),
		to: aimAt,
	});
	return true;
}

function updateGunner(world: World, enemy: Enemy, target: Player, dt: number) {
	const config = CONFIG.enemy.gunner;
	if (takeAim(world, enemy, config, target)) return;
	const range = dist(enemy.pos, target.pos);
	const inSight = hasLineOfSight(world.map, enemy.pos, target.pos);
	if (!inSight || range > config.maxRange)
		followField(world, enemy, "towards", dt);
	else if (range < config.minRange) followField(world, enemy, "away", dt);
	else enemy.facing = angleTo(enemy.pos, target.pos);
}
