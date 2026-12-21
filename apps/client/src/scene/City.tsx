import { type Chunk, chunkOf, type Placement, type Vec } from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef, useState } from "react";
import { FRAME_ORDER, useRuntime } from "../game/runtime";
import { chunksAround, edgeBarriers } from "./chunks";
import { kitPiece, useCityKit, yawOfTurns } from "./kit";
import { Pieces } from "./Pieces";
import { Towers } from "./Towers";

/** Radians per second. */
const SWIRL_SPEED = 1.6;

const PortalSwirl = memo(function PortalSwirl({
	portal,
}: {
	portal: Placement;
}) {
	const kit = useCityKit();
	const swirl = useMemo(() => kitPiece(kit, "portal_swirl").clone(true), [kit]);
	useFrame((_, delta) => {
		swirl.rotation.z += delta * SWIRL_SPEED;
	}, FRAME_ORDER.effects);
	return (
		<group
			position={[portal.pos.x, 0, portal.pos.y]}
			rotation-y={yawOfTurns(portal.turns)}
		>
			<primitive object={swirl} />
		</group>
	);
});

/** The chunks around the player, changing only when they step into another one. */
function useNearbyChunks(): readonly Chunk[] {
	const runtime = useRuntime();
	const { session } = runtime;
	const [chunks, setChunks] = useState<readonly Chunk[]>([]);
	const center = useRef<Vec | null>(null);
	useFrame(() => {
		const me = runtime.poses.get(session.playerId);
		if (!me) return;
		const here = chunkOf(me);
		if (here.x === center.current?.x && here.y === center.current.y) return;
		center.current = here;
		setChunks((current) => chunksAround(session.map, me, current));
	}, FRAME_ORDER.place);
	return chunks;
}

export function City() {
	const { map } = useRuntime().session;
	const chunks = useNearbyChunks();
	const barriers = useMemo(() => edgeBarriers(map), [map]);
	const scenery = useMemo(() => chunks.flatMap((c) => c.scenery), [chunks]);
	const towers = useMemo(() => chunks.flatMap((c) => c.towers), [chunks]);
	return (
		<>
			<Pieces placements={scenery} castShadows />
			<Pieces placements={barriers} castShadows />
			<Towers towers={towers} />
			{scenery
				.filter((p) => p.piece === "portal")
				.map((p) => (
					<PortalSwirl key={`${p.pos.x},${p.pos.y}`} portal={p} />
				))}
		</>
	);
}
