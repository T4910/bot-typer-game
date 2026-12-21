import { CONFIG } from "../config";
import { type TileCoord, tileCenter, tileIndex } from "../map";
import { dist } from "../vec";
import { pickWord, type WordPool } from "../words";
import {
	type FloorWord,
	newId,
	type Player,
	type Word,
	type World,
} from "./state";

const sharedTexts = (world: World) => [
	...[...world.enemies.values()].flatMap((e) => e.words.map((w) => w.text)),
	...[...world.players.values()].flatMap((p) =>
		p.reviveWord ? [p.reviveWord.text] : [],
	),
];

export function pickFloorWord(
	world: World,
	player: Player,
	slot: TileCoord,
): FloorWord {
	const own = player.floorWords.map((w) => w.text);
	const nearby = player.floorWords
		.filter((w) => dist(w.slot, slot) <= CONFIG.floorWords.nearby)
		.map((w) => w.text);
	const text = pickWord(world.rng, "floor", {
		taken: [...own, ...sharedTexts(world)],
		nearby,
	});
	return { id: newId(world, "f"), text, slot };
}

/** Drops the words a player has left behind and puts new ones on slots that have come into reach. */
export function refreshFloorWords(world: World, player: Player) {
	const { reach, keepReach } = CONFIG.floorWords;
	const kept = player.floorWords.filter(
		(w) => dist(tileCenter(w.slot), player.pos) <= keepReach,
	);
	const taken = new Set(kept.map((w) => tileIndex(world.map, w.slot)));
	const opened = world.map.slots.filter(
		(slot) =>
			dist(tileCenter(slot), player.pos) <= reach &&
			!taken.has(tileIndex(world.map, slot)),
	);
	if (opened.length === 0 && kept.length === player.floorWords.length) return;
	player.floorWords = kept;
	for (const slot of opened) {
		player.floorWords.push(pickFloorWord(world, player, slot));
	}
	player.floorVersion++;
}

/** Enemy and revive words are visible to everyone, so they must be prefix-safe against every player's floor words. */
export function pickSharedWords(
	world: World,
	pool: WordPool,
	count: number,
): Word[] {
	const shared = sharedTexts(world);
	const taken = [
		...[...world.players.values()].flatMap((p) =>
			p.floorWords.map((w) => w.text),
		),
		...shared,
	];
	const picked: Word[] = [];
	for (let i = 0; i < count; i++) {
		const text = pickWord(world.rng, pool, {
			taken,
			nearby: [...shared, ...picked.map((w) => w.text)],
		});
		taken.push(text);
		picked.push({ id: newId(world, "w"), text });
	}
	return picked;
}
