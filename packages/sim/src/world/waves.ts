import { CONFIG, type EnemyKind, type Tier } from "../config";
import { isWalkable, type TileCoord, tileCenter, tileOf } from "../map";
import { angleBetween, angleTo, dist, type Vec } from "../vec";
import { isOnTrail, removeEnemy, spawnEnemy } from "./enemies";
import { groundFor } from "./ground";
import {
	alivePlayers,
	chargesIn,
	type Enemy,
	emit,
	isTypingSentence,
	type Player,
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

/** Jammers alive or outrun and waiting to come back. */
const jammersOut = ({ enemies, wave }: World) =>
	[...enemies.values(), ...wave.recalled].filter((e) => e.kind === "jammer")
		.length;

/** A jammer out alone that rolled a partner brings it next. */
const isPartnerDue = (world: World) =>
	world.wave.jammerMayPair && jammersOut(world) === 1;

/** One jammer at a time, or two when the first one out rolled a partner. */
function canLetOutJammer(world: World): boolean {
	const out = jammersOut(world);
	if (out === 0) return true;
	return out < WAVE.jammer.maxOut && world.wave.jammerMayPair;
}

interface KeptCount {
	readonly fromWave: number;
	readonly first: number;
	readonly growsEvery: number;
	readonly max: number;
}

const countIn = (
	wave: number,
	{ fromWave, first, growsEvery, max }: KeptCount,
) =>
	wave < fromWave
		? 0
		: Math.min(max, first + Math.floor((wave - fromWave) / growsEvery));

export const titansIn = (wave: number) => countIn(wave, WAVE.titan);
export const jammersIn = (wave: number) => countIn(wave, WAVE.jammer);

function rollTier(world: World): Tier {
	const wave = world.wave.number;
	const roll = world.rng.next();
	const tier3 = ramp(wave, WAVE.tier3);
	return roll < tier3 ? 3 : roll < tier3 + ramp(wave, WAVE.tier2) ? 2 : 1;
}

export function rollEnemy(world: World): { kind: EnemyKind; tier: Tier } {
	const wave = world.wave.number;
	const swarms = ramp(wave, WAVE.swarmShare);
	const kindRoll = world.rng.next();
	if (kindRoll < swarms) return { kind: "runner", tier: 1 };
	const gunners = swarms + ramp(wave, WAVE.gunnerShare);
	const kind = kindRoll < gunners ? "gunner" : "pincer";
	return { kind, tier: rollTier(world) };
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

/** The nearest portals in spawn range, of those that pass `isWanted`. Word slots stand in only where no portal is in range, and small maps use any portal. */
function portalsInPlay(
	world: World,
	isWanted: (at: Vec) => boolean = () => true,
): Vec[] {
	const { min } = WAVE.portalDistance;
	const { portals, slots } = world.map;
	const searches = [
		() => entrancesIn(world, portals, min),
		() => entrancesIn(world, slots, min),
		() => entrancesIn(world, portals, 0),
	];
	for (const search of searches) {
		const found = search();
		if (found.length > 0)
			return found.filter(isWanted).slice(0, WAVE.portalChoices);
	}
	return [];
}

const isFree = (world: World, at: Vec, clearance: number) =>
	[...world.enemies.values(), ...world.players.values()].every(
		(b) => dist(b.pos, at) >= clearance,
	);

/** The entrances with nobody in or near them, in random order. */
function freeOf(
	world: World,
	entrances: Vec[],
	clearance: number = WAVE.portalClearance,
): Vec[] {
	return world.rng
		.shuffle(entrances)
		.filter((at) => isFree(world, at, clearance));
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

/** While a jammer is about, a spot on the edge of its zone away from the players. */
function jammerRim(world: World): Vec | null {
	const jammer = [...world.enemies.values()].find((e) => e.kind === "jammer");
	const { band, playerGap } = WAVE.swarm.rim;
	if (!jammer) return null;
	const { zone } = CONFIG.enemy.jammer;
	const inReach = (at: Vec) => {
		const away = distanceToPlayers(world, at);
		return away >= playerGap && away <= WAVE.portalDistance.max;
	};
	const spots = [...world.map.slots, ...world.map.portals]
		.map(tileCenter)
		.filter(
			(at) => Math.abs(dist(at, jammer.pos) - zone) <= band && inReach(at),
		);
	return freeOf(world, spots)[0] ?? null;
}

/** A swarm comes in at the rim of a live jammer, or else closes in from several sides, coming out at a word slot where no portal is on a new side. */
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

const fitsTitan = (world: World, { x, y }: TileCoord) =>
	isWalkable(groundFor(world.map, "titan").map, x, y);

/** A titan needs room around it: the nearest portals that have some, or else word slots. */
function titanEntrances(
	world: World,
	isWanted: (at: Vec) => boolean = () => true,
): Vec[] {
	const { portals, slots } = world.map;
	const { clearance } = WAVE.titan;
	const nearest = (found: Vec[]) => found.slice(0, WAVE.portalChoices);
	for (const tiles of [portals, slots]) {
		const roomy = tiles.filter((t) => fitsTitan(world, t));
		const found = entrancesIn(world, roomy, WAVE.portalDistance.min);
		if (nearest(found).some((at) => isFree(world, at, clearance)))
			return freeOf(world, nearest(found.filter(isWanted)), clearance);
	}
	return [];
}

/** A player typing a sticky sentence hides from the hunt, but not from those already following. */
const keepsFollowing = (world: World, enemy: Enemy) =>
	enemy.follows &&
	(alivePlayers(world).some(isTypingSentence) || isOnTrail(world, enemy));

const isOutrun = (world: World, enemy: Enemy) => {
	const isFar =
		distanceToPlayers(world, enemy.pos) > CONFIG.enemy.recallDistance;
	return isFar && !keepsFollowing(world, enemy);
};

const isRunning = (player: Player) =>
	player.path.length > 0 && !isTypingSentence(player);

/** Where a player is running, judged a few steps along so a nudge doesn't swing it; null while they don't run. */
function runHeading(player: Player): number | null {
	const { path, pos } = player;
	const along =
		path[Math.min(path.length, CONFIG.enemy.trail.headingSteps) - 1];
	if (!along || !isRunning(player)) return null;
	const towards = tileCenter(along);
	return dist(pos, towards) < 1 ? player.facing : angleTo(pos, towards);
}

/** Running with more than the last tile of the route to go. */
const isRunningOn = (player: Player) => player.path.length > 1;

const isAnyoneRunning = (world: World) => alivePlayers(world).some(isRunning);

/** How far `at` lies from straight ahead, for the player whose way it is most nearly: where they run, or else where they face. */
const offAhead = (world: World, at: Vec) =>
	Math.min(
		...alivePlayers(world).map((p) =>
			angleBetween(runHeading(p) ?? p.facing, angleTo(p.pos, at)),
		),
	);

const isAhead = (world: World, at: Vec) =>
	offAhead(world, at) <= CONFIG.enemy.trail.behind;

/** Off-screen, with every player running away from it. */
function isLeftBehind(world: World, enemy: Enemy) {
	const { distance, behind } = CONFIG.enemy.trail;
	if (enemy.projectedBy !== null) return false;
	if (distanceToPlayers(world, enemy.pos) <= distance) return false;
	return alivePlayers(world).every((player) => {
		const heading = isRunningOn(player) ? runHeading(player) : null;
		const away = angleTo(player.pos, enemy.pos);
		return heading !== null && angleBetween(heading, away) > behind;
	});
}

const portalsAhead = (world: World) =>
	portalsInPlay(world, (at) => isAhead(world, at));

const hasPortalAhead = (world: World) =>
	portalsAhead(world).some((at) => isFree(world, at, WAVE.portalClearance));

type RecallReason = "outrun" | "trailing";

/** Sends an enemy back into the wave; outrun runners rejoin their swarm, the rest come back one by one. */
function recall(world: World, enemy: Enemy, reason: RecallReason) {
	removeEnemy(world, enemy);
	if (enemy.projectedBy !== null) return;
	const { kind, tier, words } = enemy;
	if (kind === "runner" && reason === "outrun") world.wave.runnersDue++;
	else {
		world.wave.remaining++;
		world.wave.recalled.push({ kind, tier, wordsLeft: words.length });
	}
}

/** Enemies the players have outrun, or left behind in a crowd, go back into the wave to come out ahead as they were. */
function recallStrays(world: World) {
	const { crowd, after } = CONFIG.enemy.trail;
	const isTrailCrowd = realEnemies(world) + world.wave.recalled.length >= crowd;
	let canMoveAhead: boolean | null = null;
	let moved = 0;
	for (const enemy of world.enemies.values()) {
		if (isOutrun(world, enemy)) {
			recall(world, enemy, "outrun");
			continue;
		}
		const isBehind = isTrailCrowd && isLeftBehind(world, enemy);
		enemy.leftBehindSince = isBehind
			? (enemy.leftBehindSince ?? world.time)
			: null;
		const isTrailing =
			enemy.leftBehindSince !== null &&
			world.time - enemy.leftBehindSince >= after;
		if (!isTrailing) continue;
		canMoveAhead ??= hasPortalAhead(world);
		if (!canMoveAhead) continue;
		recall(world, enemy, "trailing");
		moved++;
	}
	sendRunnersAfterTrail(world.wave, moved);
}

function sendRunnersAfterTrail(wave: WaveState, moved: number) {
	if (wave.number < WAVE.swarmShare.fromWave) return;
	const extra = Math.min(moved, wave.trailRunnersLeft);
	wave.runnersDue += extra;
	wave.trailRunnersLeft -= extra;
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
		wave.titansDue = titansIn(wave.number);
		wave.jammersDue = jammersIn(wave.number);
		wave.remaining = Math.max(
			waveSize(wave.number, players),
			wave.titansDue + wave.jammersDue + 1,
		);
		wave.trailRunnersLeft = CONFIG.enemy.trail.runnersPerWave;
		wave.nextSpawnAt = world.time;
		wave.nextWaveAt = null;
		for (const player of world.players.values())
			player.stickyCharges = chargesIn(wave.number);
		emit(world, { type: "waveStarted", wave: wave.number });
	}

	spawnNext(world);
	punishLingering(world);
	spawnRunner(world);
}

function realEnemies(world: World): number {
	let count = 0;
	for (const { projectedBy } of world.enemies.values())
		if (projectedBy === null) count++;
	return count;
}

type Recalled = WaveState["recalled"][number];

/** Whose turn it is to come out of a portal. */
type Arrival =
	| { readonly from: "recalled"; readonly enemy: Recalled }
	| { readonly from: "kept"; readonly kind: "titan" | "jammer" }
	| { readonly from: "roll" };

const isTitan = (arrival: Arrival) =>
	(arrival.from === "kept" && arrival.kind === "titan") ||
	(arrival.from === "recalled" && arrival.enemy.kind === "titan");

/** Who may come out: everyone in line, everyone but titans, or only enemies new to the wave. */
type LineOrder = "inLine" | "titansWait" | "newOnly";

/** Recalled enemies come back first; new places then go at random to kept titans and jammers or to rolled enemies, so the kept ones spread through the wave. */
function nextInLine(world: World, order: LineOrder): Arrival | null {
	const { recalled } = world.wave;
	const first = firstRecalled(recalled, order);
	if (first) return { from: "recalled", enemy: first };
	return nextNew(world, order);
}

function nextNew(world: World, order: LineOrder): Arrival | null {
	const { remaining, recalled, titansDue, jammersDue } = world.wave;
	const rolled = Math.max(
		0,
		remaining - recalled.length - titansDue - jammersDue,
	);
	const titans = order === "titansWait" ? 0 : titansDue;
	if (jammersDue > 0 && isPartnerDue(world))
		return { from: "kept", kind: "jammer" };
	const jammers = canLetOutJammer(world) ? jammersDue : 0;
	const total = titans + jammers + rolled;
	if (total === 0) return null;
	const pick = world.rng.next() * total;
	if (pick < titans) return { from: "kept", kind: "titan" };
	if (pick < titans + jammers) return { from: "kept", kind: "jammer" };
	return { from: "roll" };
}

function firstRecalled(
	recalled: readonly Recalled[],
	order: LineOrder,
): Recalled | undefined {
	if (order === "newOnly") return undefined;
	if (order === "titansWait") return recalled.find((e) => e.kind !== "titan");
	return recalled[0];
}

const maxAlive = ({ players }: World) =>
	WAVE.maxAliveBase + WAVE.maxAlivePerPlayer * players.size;

const isCrowded = (world: World) =>
	realEnemies(world) + world.wave.runnersDue >= maxAlive(world);

const hasRoomForMore = (world: World) =>
	world.wave.remaining > 0 && !isCrowded(world);

/** Free entrances for `arrival`, ahead of running players where there are any. A recalled enemy waits for one ahead, and takes the one most in front. */
function entrancesFor(world: World, arrival: Arrival): Vec[] {
	const running = isAnyoneRunning(world);
	const ahead = running ? freeAhead(world, arrival) : [];
	if (arrival.from === "recalled") {
		const fit = running ? ahead : freeAnywhere(world, arrival);
		return fit.sort((a, b) => offAhead(world, a) - offAhead(world, b));
	}
	return ahead.length > 0 ? ahead : freeAnywhere(world, arrival);
}

const freeAnywhere = (world: World, arrival: Arrival) =>
	isTitan(arrival)
		? titanEntrances(world)
		: freeOf(world, portalsInPlay(world));

const freeAhead = (world: World, arrival: Arrival) =>
	isTitan(arrival)
		? titanEntrances(world, (at) => isAhead(world, at))
		: freeOf(world, portalsAhead(world));

/** The first in line that has a free entrance comes out; those without one let the rest pass. */
function spawnNext(world: World) {
	if (!hasRoomForMore(world) || world.time < world.wave.nextSpawnAt) return;
	let stuck = tryLetOut(world, "inLine");
	if (stuck && isTitan(stuck)) stuck = tryLetOut(world, "titansWait");
	if (stuck?.from === "recalled") tryLetOut(world, "newOnly");
}

/** Lets the next in line out; returns it instead if no entrance was free for it. */
function tryLetOut(world: World, order: LineOrder): Arrival | null {
	const next = nextInLine(world, order);
	if (!next) return null;
	const [entrance] = entrancesFor(world, next);
	if (!entrance) return next;
	letOut(world, next, entrance);
	return null;
}

const isWaveOn = ({ wave }: World) =>
	wave.number > 0 && wave.nextWaveAt === null;

/** A player who stays beside a portal during a wave draws extra enemies out of it, on top of the wave. */
function punishLingering(world: World) {
	const { after, chancePerSecond } = WAVE.linger;
	for (const player of world.players.values()) {
		const portal =
			player.state === "alive" ? portalBeside(world, player) : null;
		if (!portal || !isWaveOn(world)) {
			player.nearPortalSince = null;
			continue;
		}
		player.nearPortalSince ??= world.time;
		if (world.time - player.nearPortalSince < after) continue;
		if (isCrowded(world)) continue;
		if (world.rng.next() >= chancePerSecond / CONFIG.tickRate) continue;
		if (letOutExtra(world, portal)) player.nearPortalSince = world.time;
	}
}

function portalBeside(world: World, player: Player): Vec | null {
	const { reach } = WAVE.linger;
	const portal = world.map.portals.find(
		(tile) => dist(tileCenter(tile), player.pos) <= reach,
	);
	return portal ? tileCenter(portal) : null;
}

/** An extra enemy, not one of the wave's: sometimes a titan where one fits, otherwise a rolled one. */
function letOutExtra(world: World, portal: Vec): boolean {
	const { titanChance } = WAVE.linger;
	const titanFits =
		titansIn(world.wave.number) > 0 &&
		fitsTitan(world, tileOf(portal)) &&
		isFree(world, portal, WAVE.titan.clearance);
	if (titanFits && world.rng.next() < titanChance) {
		spawnEnemy(world, "titan", 3, portal);
		return true;
	}
	if (!isFree(world, portal, WAVE.portalClearance)) return false;
	const { kind, tier } = rollEnemy(world);
	spawnEnemy(world, kind, tier, portal);
	return true;
}

function letOut(world: World, arrival: Arrival, entrance: Vec) {
	const { wave } = world;
	if (arrival.from === "roll") spawnRolled(world, entrance);
	else if (arrival.from === "kept") letOutKept(world, arrival.kind, entrance);
	else {
		const { kind, tier, wordsLeft } = arrival.enemy;
		const enemy = spawnEnemy(world, kind, tier, entrance);
		enemy.words = enemy.words.slice(-wordsLeft);
		wave.recalled.splice(wave.recalled.indexOf(arrival.enemy), 1);
	}
	wave.remaining--;
	wave.nextSpawnAt = world.time + spawnInterval(wave.number);
}

/** A kept titan, or a jammer that brings a swarm of real runners in at the edge of its zone. */
function letOutKept(world: World, kind: "titan" | "jammer", entrance: Vec) {
	const { wave } = world;
	if (kind === "titan") {
		spawnEnemy(world, "titan", 3, entrance);
		wave.titansDue--;
		return;
	}
	wave.jammerMayPair =
		jammersOut(world) === 0 && world.rng.next() < WAVE.jammer.pairChance;
	spawnEnemy(world, "jammer", rollTier(world), entrance);
	wave.jammersDue--;
	startSwarm(world);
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
