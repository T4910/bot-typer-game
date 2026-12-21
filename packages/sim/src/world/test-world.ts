import { expect } from "vitest";
import { CONFIG } from "../config";
import { type GameMap, isWalkable } from "../map";
import { gridMap } from "../test-grid";
import { vec } from "../vec";
import { prefixConflict } from "../words";
import { submitWord } from "./commands";
import { spawnEnemy } from "./enemies";
import type { GameEvent } from "./events";
import { createWorld, drainEvents, type GameMode, type World } from "./state";
import { step } from "./step";

export const DT = 1 / CONFIG.tickRate;
export const OPEN_ROWS = Array.from({ length: 12 }, () => ".".repeat(12));

export function arena(rows: readonly string[] = OPEN_ROWS): GameMap {
	return {
		...gridMap(rows),
		spawns: [vec(5, 5), vec(6, 5)],
		portals: [vec(0, 0), vec(11, 11)],
		slots: [vec(1, 1), vec(5, 1), vec(9, 1), vec(1, 9), vec(9, 9), vec(5, 9)],
	};
}

export function quietWorld(mode: GameMode = "single", map = arena()): World {
	const world = createWorld({ seed: 7, mode, map });
	world.wave.nextWaveAt = Number.POSITIVE_INFINITY;
	return world;
}

export function run(world: World, seconds: number): GameEvent[] {
	const events: GameEvent[] = [];
	for (let t = 0; t < seconds; t += DT) {
		step(world, DT);
		events.push(...drainEvents(world));
	}
	return events;
}

export function submit(
	world: World,
	playerId: string,
	word: { id: string; text: string } | undefined,
	typos = 0,
) {
	if (!word) throw new Error("missing word");
	const seq = (world.players.get(playerId)?.lastSeq ?? 0) + 1;
	return submitWord(world, playerId, {
		seq,
		wordId: word.id,
		text: word.text,
		typos,
	});
}

export function deepestOverlap(world: World): number {
	const bodies = [
		...[...world.players.values()]
			.filter((p) => p.state === "alive")
			.map((p) => ({ pos: p.pos, r: CONFIG.player.radius })),
		...[...world.enemies.values()].map((e) => ({
			pos: e.pos,
			r: CONFIG.enemy[e.kind].radius,
		})),
	];
	let deepest = 0;
	for (const [i, a] of bodies.entries()) {
		for (const b of bodies.slice(i + 1)) {
			const gap = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
			deepest = Math.max(deepest, a.r + b.r - gap);
		}
		for (let ty = Math.floor(a.pos.y) - 1; ty <= a.pos.y + 1; ty++) {
			for (let tx = Math.floor(a.pos.x) - 1; tx <= a.pos.x + 1; tx++) {
				if (isWalkable(world.map, tx, ty)) continue;
				const nx = Math.min(Math.max(a.pos.x, tx), tx + 1);
				const ny = Math.min(Math.max(a.pos.y, ty), ty + 1);
				const gap = Math.hypot(a.pos.x - nx, a.pos.y - ny);
				deepest = Math.max(deepest, a.r - gap);
			}
		}
	}
	return deepest;
}

export function player0(world: World) {
	const [player] = world.players.values();
	if (!player) throw new Error("no player");
	return player;
}

export function downPlayer(world: World, id: string) {
	const player = world.players.get(id);
	if (!player) throw new Error("no player");
	player.hp = 5;
	const enemy = spawnEnemy(
		world,
		"pincer",
		1,
		vec(player.pos.x - 1, player.pos.y),
	);
	while (player.state === "alive") step(world, DT);
	world.enemies.delete(enemy.id);
	drainEvents(world);
}

export const sharedTexts = (world: World) => [
	...[...world.enemies.values()].flatMap((e) => e.words.map((w) => w.text)),
	...[...world.players.values()].flatMap((p) =>
		p.reviveWord ? [p.reviveWord.text] : [],
	),
];

export function expectPrefixSafeFor(world: World, playerId: string) {
	const player = world.players.get(playerId);
	const visible = [
		...(player?.floorWords.map((w) => w.text) ?? []),
		...sharedTexts(world),
	];
	for (const [i, a] of visible.entries()) {
		for (const b of visible.slice(i + 1))
			expect(prefixConflict(a, b)).toBe(false);
	}
}
