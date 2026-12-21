import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { DirectionalLight } from "three";
import { FRAME_ORDER, useRuntime } from "../game/runtime";
import { type CameraMode, useApp } from "../game/store";
import { PALETTE } from "./palette";

const SUN_OFFSET = { x: -14, y: 22, z: -6 };
const SHADOW_REACH = 26;
/** Distances from the camera, so the far-off iso camera needs its own. */
const FOG_RANGE: Record<CameraMode, readonly [near: number, far: number]> = {
	iso: [77, 123],
	top: [26, 64],
	chase: [26, 64],
};

/** Daylight whose shadows follow the player. */
export function Lighting() {
	const runtime = useRuntime();
	const mode = useApp((s) => s.cameraMode);
	const sun = useRef<DirectionalLight>(null);

	useFrame(() => {
		const me = runtime.poses.get(runtime.session.playerId);
		if (!sun.current || !me) return;
		// Whole steps keep the shadow edges from crawling.
		const x = Math.round(me.x);
		const z = Math.round(me.y);
		sun.current.target.position.set(x, 0, z);
		sun.current.target.updateMatrixWorld();
		sun.current.position.set(x + SUN_OFFSET.x, SUN_OFFSET.y, z + SUN_OFFSET.z);
	}, FRAME_ORDER.place);

	return (
		<>
			<color attach="background" args={[PALETTE.sky]} />
			<fog key={mode} attach="fog" args={[PALETTE.fog, ...FOG_RANGE[mode]]} />
			<hemisphereLight args={[PALETTE.skyLight, PALETTE.groundLight, 1.8]} />
			<directionalLight
				ref={sun}
				castShadow
				color={PALETTE.sun}
				intensity={2.9}
				shadow-mapSize={[4096, 4096]}
				shadow-bias={-0.0004}
				shadow-normalBias={0.04}
				shadow-camera-left={-SHADOW_REACH}
				shadow-camera-right={SHADOW_REACH}
				shadow-camera-top={SHADOW_REACH}
				shadow-camera-bottom={-SHADOW_REACH}
				shadow-camera-far={80}
			/>
		</>
	);
}
