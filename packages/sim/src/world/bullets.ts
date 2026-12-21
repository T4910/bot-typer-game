import { CONFIG } from "../config";
import { firstBlockedAlong } from "../map";
import { firstCircleHit, pointAlong } from "../sweep";
import { type Vec, vec } from "../vec";
import { damagePlayer } from "./players";
import {
	type Bullet,
	type Enemy,
	emit,
	exposedPlayers,
	newId,
	type Player,
	type World,
} from "./state";

export function fireBullet(world: World, enemy: Enemy, aimAt: Vec) {
	const dx = aimAt.x - enemy.pos.x;
	const dy = aimAt.y - enemy.pos.y;
	const length = Math.hypot(dx, dy) || 1;
	const { speed, ttl } = CONFIG.bullet;
	const bullet: Bullet = {
		id: newId(world, "b"),
		ownerId: enemy.id,
		pos: vec(enemy.pos.x, enemy.pos.y),
		velocity: vec((dx / length) * speed, (dy / length) * speed),
		expiresAt: world.time + ttl,
	};
	world.bullets.set(bullet.id, bullet);
	emit(world, { type: "fired", enemyId: enemy.id, bulletId: bullet.id });
}

interface PlayerHit {
	readonly player: Player;
	readonly t: number;
}

function firstPlayerHit(world: World, from: Vec, to: Vec): PlayerHit | null {
	const reach = CONFIG.player.radius + CONFIG.bullet.radius;
	let first: PlayerHit | null = null;
	for (const player of exposedPlayers(world)) {
		const t = firstCircleHit(from, to, player.pos, reach);
		if (t !== null && (first === null || t < first.t)) first = { player, t };
	}
	return first;
}

export function updateBullets(world: World, dt: number) {
	for (const bullet of world.bullets.values()) {
		const from = bullet.pos;
		const to = vec(
			from.x + bullet.velocity.x * dt,
			from.y + bullet.velocity.y * dt,
		);
		const wallT = firstBlockedAlong(world.map, from, to);
		const hit = firstPlayerHit(world, from, to);
		const end = (t: number, hitPlayerId: string | null) => {
			world.bullets.delete(bullet.id);
			emit(world, {
				type: "bulletEnded",
				bulletId: bullet.id,
				pos: pointAlong(from, to, t),
				hitPlayerId,
			});
		};

		if (hit !== null && (wallT === null || hit.t < wallT)) {
			damagePlayer(world, hit.player, CONFIG.bullet.damage, "bullet", from);
			end(hit.t, hit.player.id);
		} else if (wallT !== null) {
			end(wallT, null);
		} else if (world.time >= bullet.expiresAt) {
			end(1, null);
		} else {
			bullet.pos = to;
		}
	}
}
