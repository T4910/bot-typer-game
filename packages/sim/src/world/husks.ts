import { CONFIG } from "../config";
import { isWalkable, tileCenter, tileOf } from "../map";
import { dist, type Vec, vec } from "../vec";
import { spawnEnemy } from "./enemies";
import { emit, type Husk, type World } from "./state";

const { passengers, landing, passengerStun } = CONFIG.enemy.titan;

/** A dead titan lies still for a moment, then lets its passengers out around it. */
export function updateHusks(world: World) {
	const opening = world.husks.filter((h) => world.time >= h.opensAt);
	if (opening.length === 0) return;
	world.husks = world.husks.filter((h) => !opening.includes(h));
	for (const husk of opening) release(world, husk);
}

function release(world: World, { pos, facing }: Husk) {
	emit(world, { type: "titanOpened", pos });
	for (const [i, kind] of passengers.entries()) {
		const angle = facing + (i / passengers.length) * 2 * Math.PI;
		const enemy = spawnEnemy(world, kind, 1, landingSpot(world, pos, angle), {
			releasedFrom: pos,
		});
		enemy.stunnedUntil = world.time + passengerStun;
	}
}

/** The free tile around the wreck that is nearest to where a jump at `angle` would land. */
function landingSpot(world: World, from: Vec, angle: number): Vec {
	const { distance, reach, clearance } = landing;
	const aim = vec(
		from.x + Math.cos(angle) * distance,
		from.y + Math.sin(angle) * distance,
	);
	const bodies = [...world.enemies.values(), ...world.players.values()];
	const here = tileOf(from);
	const side = Array.from({ length: 2 * reach + 1 }, (_, i) => i - reach);
	const [nearest] = side
		.flatMap((dy) => side.map((dx) => vec(here.x + dx, here.y + dy)))
		.filter((t) => isWalkable(world.map, t.x, t.y))
		.map(tileCenter)
		.filter((at) => bodies.every((b) => dist(b.pos, at) >= clearance))
		.sort((a, b) => dist(a, aim) - dist(b, aim));
	return nearest ?? from;
}
