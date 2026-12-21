import { CONFIG, type EnemyKind, type Tier } from "../config";
import { type TileCoord, tileCenter } from "../map";
import { dist, type Vec } from "../vec";
import { spawnEnemy } from "./enemies";
import { alivePlayers, emit, type World } from "./state";

const { wave: WAVE } = CONFIG;

const ramp = (
	wave: number,
	{
		fromWave,
		perWave,
		max,
	}: { fromWave: number; perWave: number; max: number },
) => (wave < fromWave ? 0 : Math.min(max, (wave - fromWave + 1) * perWave));

export function waveSize(wave: number, players: number): number {
	const base = WAVE.baseCount + WAVE.countPerWave * wave;
	return Math.round(
		base * (1 + WAVE.extraPerTeammate * Math.max(0, players - 1)),
	);
}

export function spawnInterval(wave: number): number {
	const { start, perWave, min } = WAVE.spawnInterval;
	return Math.max(min, start - perWave * wave);
}

export function rollEnemy(world: World): { kind: EnemyKind; tier: Tier } {
	const wave = world.wave.number;
	const kind =
		world.rng.next() < ramp(wave, WAVE.gunnerShare) ? "gunner" : "pincer";
	const roll = world.rng.next();
	const tier3 = ramp(wave, WAVE.tier3);
	const tier: Tier =
		roll < tier3 ? 3 : roll < tier3 + ramp(wave, WAVE.tier2) ? 2 : 1;
	return { kind, tier };
}

const distanceToPlayers = (world: World, at: Vec) =>
	Math.min(...alivePlayers(world).map((p) => dist(p.pos, at)));

/** The nearest portals in spawn range. Word slots stand in where there are none, and small maps use any portal. */
function portalsInPlay(world: World): Vec[] {
	const { min, max } = WAVE.portalDistance;
	const within = (tiles: readonly TileCoord[], from: number) =>
		tiles
			.map(tileCenter)
			.map((pos) => ({ pos, away: distanceToPlayers(world, pos) }))
			.filter(({ away }) => away >= from && away <= max)
			.sort((a, b) => a.away - b.away)
			.map(({ pos }) => pos);
	const { portals, slots } = world.map;
	const searches = [
		() => within(portals, min),
		() => within(slots, min),
		() => within(portals, 0),
	];
	for (const search of searches) {
		const found = search();
		if (found.length > 0) return found.slice(0, WAVE.portalChoices);
	}
	return [];
}

function freePortal(world: World): Vec | null {
	const bodies = [...world.enemies.values(), ...world.players.values()];
	const portals = world.rng.shuffle(portalsInPlay(world));
	return (
		portals.find((p) =>
			bodies.every((b) => dist(b.pos, p) >= WAVE.portalClearance),
		) ?? null
	);
}

/** Enemies the players have outrun go back into the wave, to come out of a nearer portal. */
function recallStrays(world: World) {
	for (const enemy of world.enemies.values()) {
		if (distanceToPlayers(world, enemy.pos) <= CONFIG.enemy.recallDistance)
			continue;
		world.enemies.delete(enemy.id);
		world.wave.remaining++;
	}
}

export function updateWaves(world: World) {
	const { wave } = world;
	const players = world.players.size;
	if (alivePlayers(world).length === 0) return;
	recallStrays(world);

	const cleared =
		wave.number > 0 &&
		wave.nextWaveAt === null &&
		wave.remaining === 0 &&
		world.enemies.size === 0;
	if (cleared) {
		emit(world, { type: "waveCleared", wave: wave.number });
		wave.nextWaveAt = world.time + WAVE.breakTime;
	}

	if (wave.nextWaveAt !== null && world.time >= wave.nextWaveAt) {
		wave.number++;
		wave.remaining = waveSize(wave.number, players);
		wave.nextSpawnAt = world.time;
		wave.nextWaveAt = null;
		emit(world, { type: "waveStarted", wave: wave.number });
	}

	const maxAlive = WAVE.maxAliveBase + WAVE.maxAlivePerPlayer * players;
	if (
		wave.remaining > 0 &&
		world.time >= wave.nextSpawnAt &&
		world.enemies.size < maxAlive
	) {
		const portal = freePortal(world);
		if (portal === null) return;
		const { kind, tier } = rollEnemy(world);
		spawnEnemy(world, kind, tier, portal);
		wave.remaining--;
		wave.nextSpawnAt = world.time + spawnInterval(wave.number);
	}
}
