import { separateBodies } from "./bodies";
import { updateBullets } from "./bullets";
import { updateEnemies } from "./enemies";
import { updateHusks } from "./husks";
import { endIfEveryoneIsDown, updatePlayers } from "./players";
import type { World } from "./state";
import { followPlayer } from "./terrain";
import { updateWaves } from "./waves";

export function step(world: World, dt: number) {
	if (world.phase !== "playing") return;
	world.time += dt;
	followPlayer(world);
	updatePlayers(world, dt);
	updateEnemies(world, dt);
	updateBullets(world, dt);
	updateHusks(world);
	separateBodies(world);
	updateWaves(world);
	endIfEveryoneIsDown(world);
}
