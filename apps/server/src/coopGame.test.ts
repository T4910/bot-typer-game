import { CONFIG } from "@bot-typer/sim";
import { describe, expect, it } from "vitest";
import { CoopGame } from "./coopGame";

const DT = 1 / CONFIG.tickRate;

function newGame() {
	let seed = 0;
	return new CoopGame(() => ++seed);
}

const playOut = (game: CoopGame) => {
	for (let t = 0; t < 600 && !game.isOver; t += DT) game.step(DT);
	expect(game.isOver).toBe(true);
};

describe("CoopGame", () => {
	it("sends floor words only when they change, and all of them at the start", () => {
		const game = newGame();
		game.join("a", "Ada");
		expect(game.viewFor("a").floor?.words.length).toBeGreaterThan(0);
		expect(game.viewFor("a").floor).toBeNull();
		expect(game.startFor("a").snapshot.floor.words.length).toBeGreaterThan(0);

		const [word] = game.startFor("a").snapshot.floor.words;
		if (!word) throw new Error("no floor words");
		game.submit("a", { seq: 1, wordId: word.id, text: word.text, typos: 0 });
		expect(game.viewFor("a").floor?.words).not.toContainEqual(word);
	});

	it("reports why a word didn't count", () => {
		const game = newGame();
		game.join("a", "Ada");
		expect(game.submit("a", { seq: 1, wordId: "x", text: "x", typos: 0 })).toBe(
			"unknown-word",
		);
	});

	it("restarts with everyone still here, but only once the run is over", () => {
		const game = newGame();
		game.join("a", "Ada");
		game.join("b", "Bo");
		game.join("c", "Cy");
		expect(game.restart()).toBe(false);
		playOut(game);
		game.leave("c");
		expect(game.restart()).toBe(true);
		const { run, seed, snapshot } = game.startFor("a");
		expect({ run, seed }).toEqual({ run: 2, seed: 2 });
		expect(snapshot.players.map((p) => p.name)).toEqual(["Ada", "Bo"]);
	});

	it("pauses for the whole team, naming who did it, until anyone resumes", () => {
		const game = newGame();
		game.join("a", "Ada");
		game.join("b", "Bo");
		const [word] = game.startFor("b").snapshot.floor.words;
		if (!word) throw new Error("no floor words");
		const submission = { seq: 1, wordId: word.id, text: word.text, typos: 0 };
		expect(game.pause("a")).toBe(true);
		expect(game.pause("b")).toBe(false);
		expect(game.startFor("b").pausedBy).toBe("Ada");
		expect(game.submit("b", submission)).toBe("not-playing");
		game.leave("a");
		expect(game.resume()).toBe(true);
		expect(game.resume()).toBe(false);
		expect(game.submit("b", submission)).toBeNull();
	});

	it("ends a paused run when the last player standing leaves it", () => {
		const game = newGame();
		game.join("a", "Ada");
		game.join("b", "Bo");
		const standing = () =>
			game.startFor("a").snapshot.players.filter((p) => p.state === "alive");
		for (let t = 0; t < 600 && standing().length === 2; t += DT) game.step(DT);
		const [survivor, ...others] = standing();
		if (!survivor || others.length > 0) throw new Error("nobody is alone");
		game.pause(survivor.id);
		expect(game.leave(survivor.id)).toBe(true);
		expect(game.isOver).toBe(true);
		expect(game.pausedBy).toBeNull();
		expect(game.join("c", "Cy")).toBe(true);
	});

	it("cannot pause a finished run or for a stranger", () => {
		const game = newGame();
		game.join("a", "Ada");
		expect(game.pause("stranger")).toBe(false);
		playOut(game);
		expect(game.pause("a")).toBe(false);
	});

	it("starts a new run for someone who joins a finished one", () => {
		const game = newGame();
		game.join("a", "Ada");
		playOut(game);
		expect(game.join("b", "Bo")).toBe(true);
		expect(game.isOver).toBe(false);
		expect(game.startFor("b").snapshot.players).toHaveLength(2);
	});
});
