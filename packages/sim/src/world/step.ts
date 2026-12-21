import { separateBodies } from "./bodies";
import { updateBullets } from "./bullets";
import { updateEnemies } from "./enemies";
import { updateHusks } from "./husks";
import { endIfEveryoneIsDown, updatePlayers } from "./players";
import { isTypingSentence, type World } from "./state";
import { updateSticky } from "./sticky";
import { followPlayer } from "./terrain";
import { updateWaves } from "./waves";

/** Playing alone, the world waits while the sticky sentence is typed. */
const standsStill = ({ mode, players }: World) =>
	mode === "single" && [...players.values()].some(isTypingSentence);

export function step(world: World, dt: number) {
	if (world.phase !== "playing" || standsStill(world)) return;
	world.time += dt;
	followPlayer(world);
	updatePlayers(world, dt);
	updateEnemies(world, dt);
	updateBullets(world, dt);
	updateHusks(world);
	separateBodies(world);
	updateWaves(world);
	updateSticky(world);
	endIfEveryoneIsDown(world);
}
