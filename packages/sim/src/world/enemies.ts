import { CONFIG, type EnemyKind, type Tier } from "../config";
import { hasLineOfSight, tileCenter, tileIndex, tileOf } from "../map";
import { distanceField, downhill, uphill } from "../path";
import { angleTo, dist, type Vec, vec } from "../vec";
import type { WordPool } from "../words";
import { enemyRadius, moveTowards, pushAway, resolveWalls } from "./bodies";
import { fireBullet } from "./bullets";
import type { DamageSource } from "./events";
import { damagePlayer } from "./players";
import {
	alivePlayers,
	type Enemy,
	emit,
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

const wordPool = (kind: EnemyKind, tier: Tier): WordPool =>
	kind === "runner" ? "floor" : POOL_BY_TIER[tier];

export function spawnEnemy(
	world: World,
	kind: EnemyKind,
	tier: Tier,
	pos: Vec,
): Enemy {
	const enemy: Enemy = {
		id: newId(world, "e"),
		kind,
		tier,
		pos: vec(pos.x, pos.y),
		facing: 0,
		words: pickSharedWords(
			world,
			wordPool(kind, tier),
			CONFIG.enemy[kind].words,
		),
		stunnedUntil: 0,
		attack: { phase: "ready" },
	};
	world.enemies.set(enemy.id, enemy);
	emit(world, {
		type: "enemySpawned",
		enemyId: enemy.id,
		pos: vec(pos.x, pos.y),
	});
	return enemy;
}

export function destroyEnemy(world: World, enemy: Enemy, by: Player | null) {
	world.enemies.delete(enemy.id);
	emit(world, {
		type: "enemyDied",
		enemyId: enemy.id,
		kind: enemy.kind,
		tier: enemy.tier,
		pos: vec(enemy.pos.x, enemy.pos.y),
		playerId: by?.id ?? null,
	});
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
		return true;
	}
	enemy.stunnedUntil = world.time + CONFIG.enemy.stun;
	if (enemy.attack.phase === "windup" || enemy.attack.phase === "aiming") {
		const recovery = CONFIG.enemy[enemy.kind].interruptedCooldown;
		enemy.attack = {
			phase: "cooldown",
			until: world.time + CONFIG.enemy.stun + recovery,
		};
	}
	pushAway(enemy.pos, shooter.pos, CONFIG.enemy.knockback);
	resolveWalls(world, enemy.pos, enemyRadius(enemy.kind));
	return false;
}

function chaseField(world: World): Float64Array {
	const sources = alivePlayers(world).map((p) => tileOf(p.pos));
	const key = sources
		.map((t) => tileIndex(world.map, t))
		.sort()
		.join(",");
	if (world.flow?.key !== key) {
		world.flow = {
			key,
			field: distanceField(world.map, sources, CONFIG.enemy.chaseWalk),
		};
	}
	return world.flow.field;
}

function nearestPlayer(world: World, from: Vec): Player | null {
	let nearest: Player | null = null;
	let best = Number.POSITIVE_INFINITY;
	for (const player of alivePlayers(world)) {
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
	field: Float64Array,
	dt: number,
) => void;

const BEHAVIOURS: Record<EnemyKind, Behaviour> = {
	pincer: updatePincer,
	gunner: updateGunner,
	runner: updateRunner,
};

export function updateEnemies(world: World, dt: number) {
	if (alivePlayers(world).length === 0) return;
	const field = chaseField(world);
	for (const enemy of world.enemies.values()) {
		const target = nearestPlayer(world, enemy.pos);
		if (target === null) continue;
		if (enemy.attack.phase === "cooldown" && world.time >= enemy.attack.until) {
			enemy.attack = { phase: "ready" };
		}
		BEHAVIOURS[enemy.kind](world, enemy, target, field, dt);
	}
}

function advance(world: World, enemy: Enemy, towards: Vec, dt: number) {
	if (world.time < enemy.stunnedUntil) return;
	const speed = CONFIG.enemy[enemy.kind].speed[enemy.tier];
	enemy.facing = angleTo(enemy.pos, towards);
	moveTowards(enemy.pos, towards, speed * dt);
}

function followField(
	world: World,
	enemy: Enemy,
	field: Float64Array,
	direction: "towards" | "away",
	dt: number,
) {
	const here = tileOf(enemy.pos);
	const next =
		direction === "towards"
			? downhill(world.map, field, here)
			: uphill(world.map, field, here);
	if (next !== null) advance(world, enemy, tileCenter(next), dt);
}

function updatePincer(
	world: World,
	enemy: Enemy,
	target: Player,
	field: Float64Array,
	dt: number,
) {
	chaseAndStrike(world, enemy, CONFIG.enemy.pincer, "claw", target, field, dt);
}

function updateRunner(
	world: World,
	enemy: Enemy,
	target: Player,
	field: Float64Array,
	dt: number,
) {
	const config = CONFIG.enemy.runner;
	const hasBitten = chaseAndStrike(
		world,
		enemy,
		config,
		"bite",
		target,
		field,
		dt,
	);
	if (hasBitten) destroyEnemy(world, enemy, null);
}

type Melee = (typeof CONFIG.enemy)["pincer" | "runner"];

/** Returns true on the tick a strike lands. */
function chaseAndStrike(
	world: World,
	enemy: Enemy,
	config: Melee,
	source: DamageSource,
	target: Player,
	field: Float64Array,
	dt: number,
): boolean {
	const gap =
		dist(enemy.pos, target.pos) - config.radius - CONFIG.player.radius;

	if (enemy.attack.phase === "windup") {
		if (world.time < enemy.attack.until) return false;
		const lands = gap <= config.hitReach;
		if (lands) {
			damagePlayer(
				world,
				target,
				config.damage,
				source,
				enemy.pos,
				config.playerKnockback,
			);
		}
		enemy.attack = { phase: "cooldown", until: world.time + config.cooldown };
		return lands;
	}

	if (gap <= config.reach) {
		enemy.facing = angleTo(enemy.pos, target.pos);
		if (enemy.attack.phase === "ready" && world.time >= enemy.stunnedUntil) {
			enemy.attack = { phase: "windup", until: world.time + config.windup };
			emit(world, { type: "strikeStart", enemyId: enemy.id });
		}
		return false;
	}

	const close =
		dist(enemy.pos, target.pos) <= CONFIG.enemy.directChaseRange &&
		hasLineOfSight(world.map, enemy.pos, target.pos);
	if (close) advance(world, enemy, target.pos, dt);
	else followField(world, enemy, field, "towards", dt);
	return false;
}

function updateGunner(
	world: World,
	enemy: Enemy,
	target: Player,
	field: Float64Array,
	dt: number,
) {
	const config = CONFIG.enemy.gunner;
	const attack = enemy.attack;

	if (attack.phase === "aiming") {
		if (world.time < attack.until) return;
		fireBullet(world, enemy, attack.aimAt);
		enemy.attack = { phase: "cooldown", until: world.time + config.cooldown };
		return;
	}

	const range = dist(enemy.pos, target.pos);
	const inSight = hasLineOfSight(world.map, enemy.pos, target.pos);
	const inBand = range >= config.minRange && range <= config.maxRange;

	if (
		inSight &&
		inBand &&
		attack.phase === "ready" &&
		world.time >= enemy.stunnedUntil
	) {
		const aimAt = vec(target.pos.x, target.pos.y);
		enemy.facing = angleTo(enemy.pos, aimAt);
		enemy.attack = {
			phase: "aiming",
			until: world.time + config.aimTime,
			aimAt,
		};
		emit(world, {
			type: "aimStart",
			enemyId: enemy.id,
			from: vec(enemy.pos.x, enemy.pos.y),
			to: aimAt,
		});
		return;
	}

	if (!inSight || range > config.maxRange)
		followField(world, enemy, field, "towards", dt);
	else if (range < config.minRange)
		followField(world, enemy, field, "away", dt);
	else enemy.facing = angleTo(enemy.pos, target.pos);
}
