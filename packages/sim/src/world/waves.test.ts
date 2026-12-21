import { describe, expect, it } from "vitest";
import { CONFIG } from "../config";
import type { GameEvent } from "./events";
import { addPlayer } from "./players";
import { createWorld, drainEvents } from "./state";
import { step } from "./step";
import { arena, DT, run, submit } from "./test-world";

describe("waves", () => {
	it("starts after a delay, spawns the wave, and starts the next once cleared", () => {
		const world = createWorld({ seed: 3, mode: "single", map: arena() });
		addPlayer(world, "p", "P");
		expect(run(world, CONFIG.wave.firstWaveDelay + 0.1)).toContainEqual({
			type: "waveStarted",
			wave: 1,
		});
		const cleared: GameEvent[] = [];
		for (let i = 0; i < 40 * CONFIG.tickRate && cleared.length === 0; i++) {
			step(world, DT);
			for (const enemy of [...world.enemies.values()]) {
				for (const word of [...enemy.words]) submit(world, "p", word);
			}
			cleared.push(
				...drainEvents(world).filter((e) => e.type === "waveCleared"),
			);
		}
		expect(cleared).toEqual([{ type: "waveCleared", wave: 1 }]);
		expect(run(world, CONFIG.wave.breakTime + 0.1)).toContainEqual({
			type: "waveStarted",
			wave: 2,
		});
	});
});
