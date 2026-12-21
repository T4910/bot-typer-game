import { CONFIG } from "../config";
import { type TileCoord, tileCenter } from "../map";
import { dist, vec } from "../vec";
import { hitEnemy } from "./enemies";
import { faceTowards, revivePlayer, routeTo } from "./players";
import {
	type Enemy,
	emit,
	type FloorWord,
	type Keystrokes,
	type Player,
	type Word,
	type World,
} from "./state";
import { pickFloorWord } from "./vocabulary";

export interface WordSubmission {
	/** Strictly increasing per player; replays and duplicates are rejected. */
	readonly seq: number;
	readonly wordId: string;
	readonly text: string;
	/** Keystrokes since the player's previous submission, as counted by their client. */
	readonly keystrokes?: Keystrokes;
}

export type RejectReason =
	| "not-playing"
	| "stale"
	| "unknown-word"
	| "out-of-range"
	| "unreachable"
	| "too-fast";

export type SubmitResult =
	| { readonly ok: true; readonly kind: "move" | "shot" | "kill" | "revive" }
	| { readonly ok: false; readonly reason: RejectReason };

const reject = (reason: RejectReason): SubmitResult => ({ ok: false, reason });

const matches = (word: Word, { wordId, text }: WordSubmission) =>
	word.id === wordId && word.text === text;

export function submitWord(
	world: World,
	playerId: string,
	submission: WordSubmission,
): SubmitResult {
	const player = world.players.get(playerId);
	if (world.phase !== "playing" || player?.state !== "alive") {
		return reject("not-playing");
	}
	if (!Number.isInteger(submission.seq) || submission.seq <= player.lastSeq) {
		return reject("stale");
	}
	player.lastSeq = submission.seq;

	return resolve(world, player, submission);
}

function resolve(
	world: World,
	player: Player,
	submission: WordSubmission,
): SubmitResult {
	const floorWord = player.floorWords.find((w) => matches(w, submission));
	const enemy = [...world.enemies.values()].find((e) =>
		e.words.some((w) => matches(w, submission)),
	);
	const downed = [...world.players.values()].find(
		(p) => p.reviveWord !== null && matches(p.reviveWord, submission),
	);
	if (!floorWord && !enemy && !downed) return reject("unknown-word");
	if (downed && dist(downed.pos, player.pos) > CONFIG.player.reviveRange) {
		return reject("out-of-range");
	}
	const path = floorWord ? routeTo(world, player, floorWord.slot) : [];
	if (path === null) return reject("unreachable");
	if (!spendLetters(world, player, submission.text.length)) {
		return reject("too-fast");
	}
	recordKeystrokes(player, submission.keystrokes);

	if (floorWord) return moveTo(world, player, floorWord, path);
	if (enemy) return shoot(world, player, enemy, submission);
	return revive(world, player, downed as Player);
}

function spendLetters(world: World, player: Player, letters: number): boolean {
	const { lettersPerSecond, burstLetters } = CONFIG.input;
	const refilled =
		player.letterBudget +
		(world.time - player.letterBudgetAt) * lettersPerSecond;
	player.letterBudget = Math.min(burstLetters, refilled);
	player.letterBudgetAt = world.time;
	if (player.letterBudget < letters) return false;
	player.letterBudget -= letters;
	return true;
}

function moveTo(
	world: World,
	player: Player,
	word: FloorWord,
	path: TileCoord[],
): SubmitResult {
	const center = tileCenter(word.slot);
	player.path = path;
	player.lettersTyped += word.text.length;
	const index = player.floorWords.indexOf(word);
	player.floorWords[index] = pickFloorWord(world, player, word.slot);
	player.floorVersion++;
	emit(world, { type: "playerMoved", playerId: player.id, to: center });
	return { ok: true, kind: "move" };
}

function shoot(
	world: World,
	player: Player,
	enemy: Enemy,
	{ wordId, text }: WordSubmission,
): SubmitResult {
	const target = vec(enemy.pos.x, enemy.pos.y);
	faceTowards(world, player, target);
	emit(world, {
		type: "shot",
		playerId: player.id,
		enemyId: enemy.id,
		wordId,
		from: vec(player.pos.x, player.pos.y),
		to: target,
	});
	const killed = hitEnemy(world, enemy, wordId, player.pos);
	award(player, text.length, killed ? enemy.tier : 0);
	if (!killed) return { ok: true, kind: "shot" };
	emit(world, {
		type: "enemyDied",
		enemyId: enemy.id,
		kind: enemy.kind,
		tier: enemy.tier,
		pos: target,
		playerId: player.id,
	});
	return { ok: true, kind: "kill" };
}

function revive(world: World, player: Player, downed: Player): SubmitResult {
	player.lettersTyped += downed.reviveWord?.text.length ?? 0;
	revivePlayer(world, downed, player);
	return { ok: true, kind: "revive" };
}

function recordKeystrokes(player: Player, keystrokes: Keystrokes | undefined) {
	if (!keystrokes) return;
	const clamp = (n: number) =>
		Number.isFinite(n)
			? Math.min(CONFIG.input.maxKeystrokesPerWord, Math.max(0, Math.floor(n)))
			: 0;
	player.keystrokes.correct += clamp(keystrokes.correct);
	player.keystrokes.wrong += clamp(keystrokes.wrong);
}

export function accuracy({ correct, wrong }: Keystrokes): number {
	const total = correct + wrong;
	return total === 0 ? 1 : correct / total;
}

function award(player: Player, letters: number, killedTier: number) {
	const multiplier = CONFIG.score.baseMultiplier + accuracy(player.keystrokes);
	player.lettersTyped += letters;
	player.score += Math.round(letters * CONFIG.score.perLetter * multiplier);
	if (killedTier > 0) {
		player.kills++;
		player.score += Math.round(
			killedTier * CONFIG.score.killBonusPerTier * multiplier,
		);
	}
}
