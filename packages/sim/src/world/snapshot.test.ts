import { describe, expect, it } from "vitest";
import { vec } from "../vec";
import { spawnEnemy } from "./enemies";
import { addPlayer, removePlayer } from "./players";
import { snapshot, typableWords } from "./snapshot";
import { createWorld, drainEvents } from "./state";
import { step } from "./step";
import { DT, downPlayer, quietWorld, submit } from "./test-world";

describe("determinism and snapshots", () => {
	it("replays identically through joins, departures, revives and contested words", () => {
		const play = () => {
			const world = createWorld({ seed: 99, mode: "coop" });
			addPlayer(world, "a", "A");
			addPlayer(world, "b", "B");
			const log: string[] = [];
			for (let i = 0; i < 900; i++) {
				step(world, DT);
				if (i === 200) addPlayer(world, "c", "C");
				if (i === 600) removePlayer(world, "b");
				const a = world.players.get("a");
				if (i === 300 && a) {
					a.hp = 1;
					spawnEnemy(world, "pincer", 1, vec(a.pos.x + 0.8, a.pos.y));
				}
				if (a?.state === "downed") {
					const reviver = world.players.get("c");
					if (reviver) reviver.pos = vec(a.pos.x, a.pos.y + 1);
				}
				const word = [...world.enemies.values()][0]?.words[0];
				if (i % 30 === 0 && word) {
					for (const id of ["a", "b", "c"]) {
						const r = world.players.has(id) ? submit(world, id, word) : null;
						log.push(`${i}:${id}:${JSON.stringify(r)}`);
					}
				}
				for (const p of world.players.values()) {
					const revive = p.reviveWord;
					if (revive)
						for (const id of ["a", "b", "c"]) submit(world, id, revive);
				}
				log.push(...drainEvents(world).map((e) => JSON.stringify(e)));
			}
			return { log, view: snapshot(world, "a") };
		};
		const first = play();
		const happened = (type: string) =>
			first.log.some((line) => line.includes(`"type":"${type}"`));
		expect(happened("playerDowned")).toBe(true);
		expect(happened("playerRevived")).toBe(true);
		expect(
			first.log.some((line) => line.includes('"reason":"unknown-word"')),
		).toBe(true);
		expect(first).toEqual(play());
	});

	it("only shows a player their own floor words", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		const b = addPlayer(world, "b", "B");
		const view = snapshot(world, "a");
		expect(view.floor.words.map((w) => w.id)).toEqual(
			a.floorWords.map((w) => w.id),
		);
		const bIds = new Set(b.floorWords.map((w) => w.id));
		expect(typableWords(view, "a").some((w) => bIds.has(w.id))).toBe(false);
	});

	it("offers no words to a downed player", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		expect(typableWords(snapshot(world, "a"), "a")).toEqual([]);
	});
});
