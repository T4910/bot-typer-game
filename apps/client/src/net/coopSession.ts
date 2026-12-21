import { boundedCity, type Snapshot } from "@bot-typer/sim";
import type {
	GameSession,
	SessionEvent,
	WordCompletion,
} from "../game/session";
import type { CoopLink } from "./coopLink";
import { Playback } from "./playback";

/** Every word in the snapshot, whoever it belongs to. */
const wordIds = ({ floor, enemies, players, sticky }: Snapshot) =>
	new Set([
		...floor.words.map((w) => w.id),
		...enemies.flatMap((e) => e.words.map((w) => w.id)),
		...players.flatMap((p) => (p.reviveWord ? [p.reviveWord.id] : [])),
		...[sticky.offer, sticky.sentence].flatMap((w) => (w ? [w.id] : [])),
	]);

function withoutWords(snapshot: Snapshot, hidden: ReadonlySet<string>) {
	if (hidden.size === 0) return snapshot;
	const isShown = ({ id }: { id: string }) => !hidden.has(id);
	const orNull = <T extends { id: string }>(word: T | null) =>
		word && isShown(word) ? word : null;
	const { floor, enemies, players, sticky } = snapshot;
	return {
		...snapshot,
		floor: { ...floor, words: floor.words.filter(isShown) },
		enemies: enemies.map((e) => ({ ...e, words: e.words.filter(isShown) })),
		players: players.map((p) => ({ ...p, reviveWord: orNull(p.reviveWord) })),
		sticky: {
			...sticky,
			offer: orNull(sticky.offer),
			sentence: orNull(sticky.sentence),
		},
	};
}

/**
 * Plays the room's current run. A typed word vanishes and a typed shot is drawn
 * at once; the server still decides what they did, and a rejected word returns.
 */
export function createCoopSession(link: CoopLink): GameSession {
	const { playerId } = link;
	const { seed, snapshot: first } = link.currentRun;
	const map = boundedCity(seed);
	const playback = new Playback(first);
	/** Words the server has yet to answer for, hidden until it does. */
	const unanswered = new Set<string>();
	/** Words whose shot is already on screen, so the server's copy is skipped. Kept until an update no longer has the word. */
	const drawn = new Set<string>();
	let pending: SessionEvent[] = [];
	let shown = first;
	let disposed = false;

	const refresh = () => {
		const { curr } = playback.frame();
		const present = wordIds(curr);
		for (const id of unanswered) if (!present.has(id)) unanswered.delete(id);
		shown = withoutWords(curr, unanswered);
	};

	const isAlreadyDrawn = (event: SessionEvent) =>
		event.type === "shot" &&
		event.playerId === playerId &&
		drawn.has(event.wordId);

	const stopListening = link.listen({
		update(snapshot, events) {
			playback.push(
				snapshot,
				events.filter((e) => !isAlreadyDrawn(e)),
			);
			const present = wordIds(snapshot);
			for (const id of drawn) if (!present.has(id)) drawn.delete(id);
		},
		resync(snapshot) {
			unanswered.clear();
			playback.reset(snapshot);
			refresh();
		},
		rejected(wordId, reason) {
			unanswered.delete(wordId);
			drawn.delete(wordId);
			pending.push({ type: "rejected", wordId, reason });
			refresh();
		},
	});

	const drawShot = (wordId: string) => {
		const me = shown.players.find((p) => p.id === playerId);
		const enemy = shown.enemies.find((e) =>
			e.words.some((w) => w.id === wordId),
		);
		if (!me || !enemy) return;
		drawn.add(wordId);
		pending.push({
			type: "shot",
			playerId,
			enemyId: enemy.id,
			wordId,
			from: { x: me.x, y: me.y },
			to: { x: enemy.x, y: enemy.y },
		});
	};

	return {
		playerId,
		map,
		pausable: false,
		frame: () => ({ ...playback.frame(), curr: shown }),
		advance(seconds) {
			if (disposed) return [];
			const before = playback.frame().curr;
			const events = [...pending, ...playback.advance(seconds)];
			pending = [];
			if (playback.frame().curr !== before) refresh();
			return events;
		},
		submit(completion: WordCompletion) {
			if (disposed) return;
			link.submit(completion);
			drawShot(completion.wordId);
			unanswered.add(completion.wordId);
			refresh();
		},
		setPaused() {},
		dispose() {
			disposed = true;
			stopListening();
		},
	};
}
