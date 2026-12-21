import { CONFIG } from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { FRAME_ORDER, useRuntime } from "../game/runtime";
import { PALETTE } from "./palette";

const EDGE = 0.14;
/** Clear of the paint on the ground, which lies up to 0.016 above it. */
const HEIGHT = 0.04;
const { zone: RADIUS } = CONFIG.enemy.jammer;

/** The circle around the jammer, of which there is never more than one, in which the typed letters can't be cleared all at once. */
export function JamZone() {
	const runtime = useRuntime();
	const circle = useRef<Group>(null);
	useFrame(() => {
		if (!circle.current) return;
		const jammer = runtime.views.snapshot.enemies.find(
			(e) => e.kind === "jammer",
		);
		circle.current.visible = jammer !== undefined;
		if (!jammer) return;
		const { x, y } = runtime.poses.get(jammer.id) ?? jammer;
		circle.current.position.set(x, HEIGHT, y);
	}, FRAME_ORDER.effects);
	return (
		<group ref={circle} rotation-x={-Math.PI / 2} visible={false}>
			<mesh>
				<circleGeometry args={[RADIUS, 64]} />
				<meshBasicMaterial
					color={PALETTE.jam}
					transparent
					opacity={0.16}
					depthWrite={false}
				/>
			</mesh>
			<mesh>
				<ringGeometry args={[RADIUS - EDGE, RADIUS, 96]} />
				<meshBasicMaterial
					color={PALETTE.jam}
					transparent
					opacity={0.9}
					depthWrite={false}
				/>
			</mesh>
		</group>
	);
}
