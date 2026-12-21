import { chunkOf, endlessCity } from "../city";
import { vec } from "../vec";
import type { World } from "./state";

/** Rebuilds an endless map around the player once they have walked into another chunk. */
export function followPlayer(world: World) {
	const { map } = world;
	const [player] = world.players.values();
	if (!map.endless || !player) return;
	const here = chunkOf(player.pos);
	const center = chunkOf(
		vec(map.origin.x + map.width / 2, map.origin.y + map.height / 2),
	);
	if (here.x === center.x && here.y === center.y) return;
	world.map = endlessCity(map.seed, player.pos);
	world.flow.clear();
}
