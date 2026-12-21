import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import type { GameMap } from "../map";
import { vec } from "../vec";
import { submitWord } from "./commands";
import { spawnEnemy } from "./enemies";
import { addPlayer, removePlayer } from "./players";
import { snapshot, typableWords } from "./snapshot";
import { createWorld, drainEvents } from "./state";
import { step } from "./step";
import {
	arena,
	DT,
	downPlayer,
	expectPrefixSafeFor,
	OPEN_ROWS,
	quietWorld,
	run,
	submit,
} from "./test-world";

describe("world creation", () => {
	it.each<[string, Partial<GameMap>]>([
		["no spawns", { spawns: [] }],
		["no portals", { portals: [] }],
		["a spawn inside a wall", { spawns: [vec(3, 3)] }],
		["no area", { width: 0, height: 0, tiles: new Uint8Array() }],
	])("rejects a map with %s", (_, override) => {
		const rows = [...OPEN_ROWS];
		rows[3] = "...#........";
		const map = { ...arena(rows), ...override };
		expect(() => createWorld({ seed: 1, mode: "single", map })).toThrow(
			/Unplayable map/,
		);
	});
});

describe("players and floor words", () => {
	it("gives each player a prefix-safe word on every slot in reach", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		expect(a.floorWords.map((w) => w.slot)).toEqual(world.map.slots);
		expectPrefixSafeFor(world, "a");
		expectPrefixSafeFor(world, "b");
	});

	it("keeps a late joiner's floor words prefix-safe against existing enemy words", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		for (let i = 0; i < 6; i++) spawnEnemy(world, "pincer", 1, vec(10.5, 10.5));
		addPlayer(world, "late", "Late");
		expectPrefixSafeFor(world, "late");
	});

	it("walks to a typed floor word and replaces that word", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const target = player.floorWords[0];
		expect(submit(world, "p", target)).toEqual({ ok: true, kind: "move" });
		expect(player.floorWords[0]?.slot).toEqual(target?.slot);
		expect(player.floorWords[0]?.id).not.toBe(target?.id);
		run(world, 3);
		expect(player.pos).toEqual(vec(1.5, 1.5));
	});

	it("re-centres on a floor word in the tile the player already stands in", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		player.pos = vec(1.2, 1.5);
		submit(world, "p", player.floorWords[0]);
		run(world, 1);
		expect(player.pos).toEqual(vec(1.5, 1.5));
	});

	it("refuses an unreachable floor word without using it up", () => {
		const rows = [...OPEN_ROWS];
		rows[0] = "...#........";
		rows[1] = "...#........";
		rows[2] = "####........";
		const world = quietWorld("single", arena(rows));
		const player = addPlayer(world, "p", "P");
		const walledOff = player.floorWords[0];
		expect(submit(world, "p", walledOff)).toEqual({
			ok: false,
			reason: "unreachable",
		});
		expect(player.floorWords[0]).toBe(walledOff);
	});

	it("rejects unknown, mismatched, stale and replayed submissions", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const word = player.floorWords[0];
		if (!word) throw new Error("no word");
		expect(
			submitWord(world, "p", {
				seq: 1,
				wordId: word.id,
				text: "nope",
				typos: 0,
			}),
		).toEqual({
			ok: false,
			reason: "unknown-word",
		});
		expect(
			submitWord(world, "p", {
				seq: 1,
				wordId: word.id,
				text: word.text,
				typos: 0,
			}),
		).toEqual({
			ok: false,
			reason: "stale",
		});
		expect(submit(world, "p", word).ok).toBe(true);
		expect(submit(world, "p", word)).toEqual({
			ok: false,
			reason: "unknown-word",
		});
		expect(submit(world, "ghost", word)).toEqual({
			ok: false,
			reason: "not-playing",
		});
	});

	it("measures accuracy by the letters of accepted words against typos within reason", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		submit(world, "p", { id: "nope", text: "nope" }, 9);
		expect(player).toMatchObject({ lettersTyped: 0, typos: 0 });
		const [first, second] = player.floorWords;
		submit(world, "p", first, -5);
		expect(player).toMatchObject({
			lettersTyped: first?.text.length,
			typos: 0,
		});
		submit(world, "p", second, 1e9);
		expect(player.typos).toBe(CONFIG.input.maxTyposPerWord);
	});

	it("caps how fast a player can complete words, refilling over time", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		const words = [0, 1, 2].flatMap(
			() => spawnEnemy(world, "pincer", 3, vec(10.5, 10.5)).words,
		);
		const results = words.map((w) => submit(world, "p", w));
		expect(results[0]?.ok).toBe(true);
		expect(results.at(-1)).toEqual({ ok: false, reason: "too-fast" });
		const refused = words[results.findIndex((r) => !r.ok)];
		run(world, CONFIG.input.burstLetters / CONFIG.input.lettersPerSecond);
		expect(submit(world, "p", refused).ok).toBe(true);
		expect(player.lettersTyped).toBeLessThanOrEqual(
			CONFIG.input.burstLetters * 2 + (refused?.text.length ?? 0),
		);
	});

	it("regenerates only after going unhurt for a while", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		player.hp = 50;
		player.lastHurtAt = 0;
		run(world, CONFIG.player.regenDelay - 0.5);
		expect(player.hp).toBe(50);
		run(world, 1.5);
		expect(player.hp).toBeGreaterThan(50);
	});
});

describe("downed, revive, leaving and game over", () => {
	it("ends a single-player game when the player goes down", () => {
		const world = quietWorld();
		const player = addPlayer(world, "p", "P");
		player.hp = 5;
		spawnEnemy(world, "pincer", 1, vec(6.5, 5.5));
		const events = run(world, 3);
		expect(player.state).toBe("downed");
		expect(player.reviveWord).toBeNull();
		expect(world.phase).toBe("over");
		expect(events.at(-1)).toEqual({ type: "gameOver" });
	});

	it("lets a nearby teammate revive a downed player with a long word", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		const revive = a.reviveWord;
		expect(revive?.text.length).toBeGreaterThanOrEqual(10);
		expect(typableWords(snapshot(world, "b"), "b")).toContainEqual(revive);
		expect(submit(world, "b", revive ?? undefined)).toEqual({
			ok: true,
			kind: "revive",
		});
		expect(a.state).toBe("alive");
		expect(a.hp).toBe(CONFIG.player.reviveHp);
		expect(world.phase).toBe("playing");
	});

	it("refuses a revive from out of range without spending the reviver's budget", () => {
		const world = quietWorld("coop");
		const a = addPlayer(world, "a", "A");
		const b = addPlayer(world, "b", "B");
		downPlayer(world, "a");
		b.pos = vec(10.5, 10.5);
		const budget = b.letterBudget;
		expect(typableWords(snapshot(world, "b"), "b")).not.toContainEqual(
			a.reviveWord,
		);
		expect(submit(world, "b", a.reviveWord ?? undefined)).toEqual({
			ok: false,
			reason: "out-of-range",
		});
		expect(b.letterBudget).toBe(budget);
	});

	it("ends a co-op game only when everyone is down", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		expect(world.phase).toBe("playing");
		downPlayer(world, "b");
		step(world, DT);
		expect(world.phase).toBe("over");
	});

	it("ends the game when the last standing teammate leaves", () => {
		const world = quietWorld("coop");
		addPlayer(world, "a", "A");
		addPlayer(world, "b", "B");
		downPlayer(world, "a");
		removePlayer(world, "b");
		expect(world.phase).toBe("over");
		expect(drainEvents(world).at(-1)).toEqual({ type: "gameOver" });
	});

	it("idles safely with no players: no waves, no game over", () => {
		const world = createWorld({ seed: 1, mode: "coop", map: arena() });
		addPlayer(world, "a", "A");
		removePlayer(world, "a");
		const events = run(world, CONFIG.wave.firstWaveDelay + 5);
		expect(events).toEqual([]);
		expect(world.phase).toBe("playing");
		expect(world.enemies.size).toBe(0);
	});
});
