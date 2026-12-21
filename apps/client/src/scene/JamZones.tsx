import { CONFIG } from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { DoubleSide, type InstancedMesh, Object3D } from "three";
import { FRAME_ORDER, useRuntime } from "../game/runtime";
import { PALETTE } from "./palette";

const MAX_ZONES = 4;
const EDGE = 0.14;
/** Clear of the paint on the ground, which lies up to 0.016 above it. */
const HEIGHT = 0.04;
const { zone: RADIUS } = CONFIG.enemy.jammer;

const spot = new Object3D();
spot.rotation.x = -Math.PI / 2;

/** The circle around a jammer in which the typed letters can't be cleared all at once. */
export function JamZones() {
	const runtime = useRuntime();
	const fill = useRef<InstancedMesh>(null);
	const edge = useRef<InstancedMesh>(null);
	useFrame(() => {
		const jammers = [...runtime.views.enemies.values()]
			.filter((e) => e.kind === "jammer")
			.slice(0, MAX_ZONES);
		for (const mesh of [fill.current, edge.current]) {
			if (!mesh) continue;
			mesh.count = jammers.length;
			jammers.forEach((jammer, i) => {
				const { x, y } = runtime.poses.get(jammer.id) ?? jammer;
				spot.position.set(x, HEIGHT, y);
				spot.updateMatrix();
				mesh.setMatrixAt(i, spot.matrix);
			});
			mesh.instanceMatrix.needsUpdate = true;
		}
	}, FRAME_ORDER.effects);
	return (
		<>
			<instancedMesh
				ref={fill}
				args={[undefined, undefined, MAX_ZONES]}
				frustumCulled={false}
			>
				<circleGeometry args={[RADIUS, 64]} />
				<meshBasicMaterial
					color={PALETTE.jam}
					transparent
					opacity={0.16}
					depthWrite={false}
					side={DoubleSide}
				/>
			</instancedMesh>
			<instancedMesh
				ref={edge}
				args={[undefined, undefined, MAX_ZONES]}
				frustumCulled={false}
			>
				<ringGeometry args={[RADIUS - EDGE, RADIUS, 96]} />
				<meshBasicMaterial
					color={PALETTE.jam}
					transparent
					opacity={0.9}
					depthWrite={false}
					side={DoubleSide}
				/>
			</instancedMesh>
		</>
	);
}
