import { separateBodies } from "./bodies";
import { updateBullets } from "./bullets";
import { updateEnemies } from "./enemies";
import { updatePlayers } from "./players";
import { emit, type World } from "./state";
import { followPlayer } from "./terrain";
import { updateWaves } from "./waves";

export function step(world: World, dt: number) {
	if (world.phase !== "playing") return;
	world.time += dt;
	followPlayer(world);
	updatePlayers(world, dt);
	updateEnemies(world, dt);
	updateBullets(world, dt);
	separateBodies(world);
	updateWaves(world);

	const everyoneDown =
		world.players.size > 0 &&
		[...world.players.values()].every((p) => p.state === "downed");
	if (everyoneDown) {
		world.phase = "over";
		emit(world, { type: "gameOver" });
	}
}
