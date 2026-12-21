import { CONFIG } from "../config";
import { dist, vec } from "../vec";
import { pickSentence, STICKY_WORD } from "../words";
import { destroyEnemy } from "./enemies";
import { award } from "./score";
import {
	emit,
	isTypingSentence,
	newId,
	type Player,
	type World,
} from "./state";

const { sticky: STICKY } = CONFIG;

export const chargesIn = (wave: number) =>
	Math.floor(Math.max(0, wave - 1) / STICKY.wavesPerCharge);

function isInTrouble(world: World, player: Player): boolean {
	if (player.state !== "alive" || player.hp > STICKY.maxHp) return false;
	const near = [...world.enemies.values()].filter(
		(e) =>
			e.projectedBy === null && dist(e.pos, player.pos) <= STICKY.nearRange,
	);
	return near.length >= STICKY.nearEnemies;
}

/** Offers the sticky move to whoever needs it, and ends it for whoever took too long. */
export function updateSticky(world: World) {
	for (const player of world.players.values()) {
		const { sticky } = player;
		if (sticky.phase === "sentence") {
			if (sticky.endsAt === null || world.time < sticky.endsAt) continue;
			player.sticky = { phase: "idle" };
			emit(world, { type: "stickyFailed", playerId: player.id });
			continue;
		}
		const canUse = player.stickyCharges > 0 && isInTrouble(world, player);
		if (canUse === (sticky.phase === "offered")) continue;
		player.sticky = canUse
			? {
					phase: "offered",
					word: { id: newId(world, "s"), text: STICKY_WORD },
				}
			: { phase: "idle" };
	}
}

/** Takes the sticky move one step further: from its word to its sentence, or from its sentence to the blast. */
export function advanceSticky(world: World, player: Player) {
	if (isTypingSentence(player)) blast(world, player);
	else startSentence(world, player);
}

function startSentence(world: World, player: Player) {
	const { mode, time, rng } = world;
	player.stickyCharges--;
	// A world that stands still never refills the budget, so the sentence gets a full one.
	player.letterBudget = CONFIG.input.burstLetters;
	player.sticky = {
		phase: "sentence",
		word: { id: newId(world, "s"), text: pickSentence(rng) },
		endsAt: mode === "coop" ? time + STICKY.coopTimeLimit : null,
	};
	emit(world, { type: "stickyStarted", playerId: player.id });
}

function blast(world: World, player: Player) {
	player.sticky = { phase: "idle" };
	emit(world, {
		type: "stickyBlast",
		playerId: player.id,
		pos: vec(player.pos.x, player.pos.y),
	});
	const caught = [...world.enemies.values()].filter(
		(e) => dist(e.pos, player.pos) <= STICKY.blastRadius,
	);
	for (const enemy of caught) {
		const vanishedWithItsJammer = !world.enemies.has(enemy.id);
		if (vanishedWithItsJammer) continue;
		destroyEnemy(world, enemy, player);
		if (enemy.projectedBy === null) award(player, 0, enemy.tier);
	}
}
