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

export function swarmSize(wave: number): number {
	const { size, growsEvery, maxSize } = WAVE.swarm;
	const grown = Math.floor((wave - WAVE.swarmShare.fromWave) / growsEvery);
	return Math.min(maxSize, size + Math.max(0, grown));
}

export function rollEnemy(world: World): { kind: EnemyKind; tier: Tier } {
	const wave = world.wave.number;
	const swarms = ramp(wave, WAVE.swarmShare);
	const kindRoll = world.rng.next();
	if (kindRoll < swarms) return { kind: "runner", tier: 1 };
	const kind =
		kindRoll < swarms + ramp(wave, WAVE.gunnerShare) ? "gunner" : "pincer";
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

function freePortals(world: World): Vec[] {
	const bodies = [...world.enemies.values(), ...world.players.values()];
	return world.rng
		.shuffle(portalsInPlay(world))
		.filter((p) => bodies.every((b) => dist(b.pos, p) >= WAVE.portalClearance));
}

/** The free portal farthest from the runners already out, so a swarm closes in from several sides. */
function runnerPortal(world: World): Vec | null {
	const runners = [...world.enemies.values()].filter(
		(e) => e.kind === "runner",
	);
	const room = (portal: Vec) =>
		Math.min(
			WAVE.portalDistance.max,
			...runners.map((r) => dist(r.pos, portal)),
		);
	const [farthest] = freePortals(world)
		.map((portal) => ({ portal, room: room(portal) }))
		.sort((a, b) => b.room - a.room);
	return farthest?.portal ?? null;
}

/** Enemies the players have outrun go back into the wave, to come out of a nearer portal. */
function recallStrays(world: World) {
	for (const enemy of world.enemies.values()) {
		if (distanceToPlayers(world, enemy.pos) <= CONFIG.enemy.recallDistance)
			continue;
		world.enemies.delete(enemy.id);
		if (enemy.kind === "runner") world.wave.runnersDue++;
		else world.wave.remaining++;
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
		wave.runnersDue === 0 &&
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

	spawnNext(world);
	spawnRunner(world);
}

function spawnNext(world: World) {
	const { wave } = world;
	const maxAlive =
		WAVE.maxAliveBase + WAVE.maxAlivePerPlayer * world.players.size;
	const isDue = wave.remaining > 0 && world.time >= wave.nextSpawnAt;
	if (!isDue || world.enemies.size + wave.runnersDue >= maxAlive) return;
	const [portal] = freePortals(world);
	if (!portal) return;
	const { kind, tier } = rollEnemy(world);
	if (kind === "runner") wave.runnersDue += swarmSize(wave.number);
	else spawnEnemy(world, kind, tier, portal);
	wave.remaining--;
	wave.nextSpawnAt = world.time + spawnInterval(wave.number);
}

function spawnRunner(world: World) {
	const { wave } = world;
	if (wave.runnersDue === 0 || world.time < wave.nextRunnerAt) return;
	const portal = runnerPortal(world);
	if (portal === null) return;
	spawnEnemy(world, "runner", 1, portal);
	wave.runnersDue--;
	wave.nextRunnerAt = world.time + WAVE.swarm.spawnInterval;
}
