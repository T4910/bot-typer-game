import { CONFIG, type EnemyKind, type Tier } from "../config";
import { isWalkable, type TileCoord, tileCenter } from "../map";
import { angleBetween, angleTo, dist, type Vec } from "../vec";
import { removeEnemy, spawnEnemy } from "./enemies";
import { groundFor } from "./ground";
import {
	alivePlayers,
	chargesIn,
	type Enemy,
	emit,
	type WaveState,
	type World,
} from "./state";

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

const hasJammer = ({ enemies, wave }: World) =>
	[...enemies.values(), ...wave.recalled].some((e) => e.kind === "jammer");

export function rollEnemy(world: World): { kind: EnemyKind; tier: Tier } {
	const wave = world.wave.number;
	const swarms = ramp(wave, WAVE.swarmShare);
	const kindRoll = world.rng.next();
	if (kindRoll < swarms) return { kind: "runner", tier: 1 };
	const gunners = swarms + ramp(wave, WAVE.gunnerShare);
	const jammers =
		gunners + (hasJammer(world) ? 0 : ramp(wave, WAVE.jammerShare));
	const kind =
		kindRoll < gunners ? "gunner" : kindRoll < jammers ? "jammer" : "pincer";
	const roll = world.rng.next();
	const tier3 = ramp(wave, WAVE.tier3);
	const tier: Tier =
		roll < tier3 ? 3 : roll < tier3 + ramp(wave, WAVE.tier2) ? 2 : 1;
	return { kind, tier };
}

const distanceToPlayers = (world: World, at: Vec) =>
	Math.min(...alivePlayers(world).map((p) => dist(p.pos, at)));

function entrancesIn(
	world: World,
	tiles: readonly TileCoord[],
	nearest: number,
): Vec[] {
	return tiles
		.map(tileCenter)
		.map((pos) => ({ pos, away: distanceToPlayers(world, pos) }))
		.filter(({ away }) => away >= nearest && away <= WAVE.portalDistance.max)
		.sort((a, b) => a.away - b.away)
		.map(({ pos }) => pos);
}

/** The nearest portals in spawn range. Word slots stand in where there are none, and small maps use any portal. */
function portalsInPlay(world: World): Vec[] {
	const { min } = WAVE.portalDistance;
	const { portals, slots } = world.map;
	const searches = [
		() => entrancesIn(world, portals, min),
		() => entrancesIn(world, slots, min),
		() => entrancesIn(world, portals, 0),
	];
	for (const search of searches) {
		const found = search();
		if (found.length > 0) return found.slice(0, WAVE.portalChoices);
	}
	return [];
}

/** The entrances with nobody in or near them, in random order. */
function freeOf(
	world: World,
	entrances: Vec[],
	clearance: number = WAVE.portalClearance,
): Vec[] {
	const bodies = [...world.enemies.values(), ...world.players.values()];
	return world.rng
		.shuffle(entrances)
		.filter((at) => bodies.every((b) => dist(b.pos, at) >= clearance));
}

/** The smallest angle, as the player nearest to `entrance` sees it, between it and any of `others`. */
function angleFrom(
	world: World,
	others: readonly Vec[],
	entrance: Vec,
): number {
	const [player] = alivePlayers(world).sort(
		(a, b) => dist(a.pos, entrance) - dist(b.pos, entrance),
	);
	if (!player) return Math.PI;
	const side = angleTo(player.pos, entrance);
	return Math.min(
		Math.PI,
		...others.map((at) => angleBetween(side, angleTo(player.pos, at))),
	);
}

/** Sometimes, while a jammer is about, a spot on the edge of its zone away from the players. */
function jammerRim(world: World): Vec | null {
	const jammer = [...world.enemies.values()].find((e) => e.kind === "jammer");
	const { share, band, playerGap } = WAVE.swarm.rim;
	if (!jammer || world.rng.next() >= share) return null;
	const { zone } = CONFIG.enemy.jammer;
	const spots = [...world.map.slots, ...world.map.portals]
		.map(tileCenter)
		.filter(
			(at) =>
				Math.abs(dist(at, jammer.pos) - zone) <= band &&
				distanceToPlayers(world, at) >= playerGap,
		);
	return freeOf(world, spots)[0] ?? null;
}

/** A swarm closes in from several sides, coming out at a word slot where no portal is on a new side. */
function swarmEntrance(world: World): Vec | null {
	const rim = jammerRim(world);
	if (rim) return rim;
	const { sides, minAngle } = WAVE.swarm;
	const used = world.wave.swarmEntrances;
	const [portal] = freeOf(world, portalsInPlay(world))
		.map((at) => ({ at, angle: angleFrom(world, used, at) }))
		.sort((a, b) => b.angle - a.angle);
	if (portal && (used.length >= sides || portal.angle >= minAngle))
		return portal.at;
	const slots = entrancesIn(world, world.map.slots, WAVE.portalDistance.min);
	const slot = freeOf(world, slots).find(
		(at) => angleFrom(world, used, at) >= minAngle,
	);
	return slot ?? portal?.at ?? null;
}

/** A titan needs room around it: the nearest portal that has some, or else a word slot. */
function titanEntrance(world: World): Vec | null {
	const { map } = groundFor(world.map, "titan");
	const { portals, slots } = world.map;
	for (const tiles of [portals, slots]) {
		const roomy = tiles.filter((t) => isWalkable(map, t.x, t.y));
		const found = entrancesIn(world, roomy, WAVE.portalDistance.min);
		const [entrance] = freeOf(
			world,
			found.slice(0, WAVE.portalChoices),
			WAVE.titan.clearance,
		);
		if (entrance) return entrance;
	}
	return null;
}

export const hasTitan = (wave: number) =>
	wave >= WAVE.titan.fromWave &&
	(wave - WAVE.titan.fromWave) % WAVE.titan.every === 0;

const recallDistance = ({ follows }: Enemy) =>
	follows ? CONFIG.enemy.followers.recallDistance : CONFIG.enemy.recallDistance;

/** Enemies the players have outrun go back into the wave, to come out of a nearer portal as they were. */
function recallStrays(world: World) {
	for (const enemy of world.enemies.values()) {
		if (distanceToPlayers(world, enemy.pos) <= recallDistance(enemy)) continue;
		removeEnemy(world, enemy);
		if (enemy.projectedBy !== null) continue;
		const { kind, tier } = enemy;
		if (kind === "runner") world.wave.runnersDue++;
		else {
			world.wave.remaining++;
			world.wave.recalled.push({ kind, tier });
		}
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
		world.enemies.size === 0 &&
		world.husks.length === 0;
	if (cleared) {
		emit(world, { type: "waveCleared", wave: wave.number });
		wave.nextWaveAt = world.time + WAVE.breakTime;
	}

	if (wave.nextWaveAt !== null && world.time >= wave.nextWaveAt) {
		wave.number++;
		wave.remaining = waveSize(wave.number, players);
		wave.titanDue = hasTitan(wave.number);
		wave.nextSpawnAt = world.time;
		wave.nextWaveAt = null;
		for (const player of world.players.values())
			player.stickyCharges = chargesIn(wave.number);
		emit(world, { type: "waveStarted", wave: wave.number });
	}

	spawnNext(world);
	ambush(world);
	spawnRunner(world);
}

function realEnemies(world: World): number {
	let count = 0;
	for (const { projectedBy } of world.enemies.values())
		if (projectedBy === null) count++;
	return count;
}

type Arrival = WaveState["recalled"][number];

const TITAN: Arrival = { kind: "titan", tier: 3 };

/** Whose turn it is: an enemy that was outrun, the titan in its last place, or a new roll (null). With `titanFirst`, a waiting titan goes ahead of everyone. */
function nextInLine(wave: WaveState, titanFirst: boolean): Arrival | null {
	const { recalled, titanDue, remaining } = wave;
	const titan = recalled.find((e) => e.kind === "titan") ?? (titanDue && TITAN);
	if (titanFirst && titan) return titan;
	return recalled[0] ?? (titanDue && remaining === 1 ? TITAN : null);
}

function hasRoom(world: World) {
	const { wave, players } = world;
	const maxAlive = WAVE.maxAliveBase + WAVE.maxAlivePerPlayer * players.size;
	return wave.remaining > 0 && realEnemies(world) + wave.runnersDue < maxAlive;
}

function spawnNext(world: World) {
	if (!hasRoom(world) || world.time < world.wave.nextSpawnAt) return;
	const next = nextInLine(world.wave, false);
	const entrance =
		next?.kind === "titan"
			? titanEntrance(world)
			: (freeOf(world, portalsInPlay(world))[0] ?? null);
	if (entrance) letOut(world, next, entrance);
}

/** A player who comes close to a portal may draw the next enemy out of it, a waiting titan first. */
function ambush(world: World) {
	if (!hasRoom(world)) return;
	const { reach, chancePerSecond } = WAVE.ambush;
	const near = world.map.portals
		.map(tileCenter)
		.filter((at) => distanceToPlayers(world, at) <= reach);
	const [portal] = freeOf(world, near);
	if (!portal || world.rng.next() >= chancePerSecond / CONFIG.tickRate) return;
	const roomForTitan =
		isWalkable(
			groundFor(world.map, "titan").map,
			portal.x - 0.5,
			portal.y - 0.5,
		) && freeOf(world, [portal], WAVE.titan.clearance).length > 0;
	const next = nextInLine(world.wave, roomForTitan);
	if (next?.kind !== "titan" || roomForTitan) letOut(world, next, portal);
}

function letOut(world: World, next: Arrival | null, entrance: Vec) {
	const { wave } = world;
	if (next === null) spawnRolled(world, entrance);
	else {
		spawnEnemy(world, next.kind, next.tier, entrance);
		const place = wave.recalled.indexOf(next);
		if (place >= 0) wave.recalled.splice(place, 1);
		else wave.titanDue = false;
	}
	wave.remaining--;
	wave.nextSpawnAt = world.time + spawnInterval(wave.number);
}

function spawnRolled(world: World, entrance: Vec) {
	const { kind, tier } = rollEnemy(world);
	if (kind === "runner") startSwarm(world);
	else spawnEnemy(world, kind, tier, entrance);
}

export function startSwarm({ wave }: World) {
	wave.runnersDue += swarmSize(wave.number);
	wave.swarmEntrances = [];
}

function spawnRunner(world: World) {
	const { wave } = world;
	if (wave.runnersDue === 0 || world.time < wave.nextRunnerAt) return;
	const entrance = swarmEntrance(world);
	if (entrance === null) return;
	spawnEnemy(world, "runner", 1, entrance);
	wave.swarmEntrances.push(entrance);
	wave.runnersDue--;
	wave.nextRunnerAt = world.time + WAVE.swarm.spawnInterval;
}
