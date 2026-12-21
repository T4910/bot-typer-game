import { OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import {
	MathUtils,
	type OrthographicCamera as Ortho,
	type PerspectiveCamera as Persp,
	Vector3,
} from "three";
import { FRAME_ORDER, useRuntime } from "../game/runtime";
import { useApp } from "../game/store";

const ISO_PITCH = Math.atan(1 / Math.SQRT2);
const ISO_YAW = Math.PI / 4;
/** Far enough back that the near plane never cuts into a tower. */
const ISO_DISTANCE = 61;
const ISO_VISIBLE_TILES = 15;
const TOP_PITCH = MathUtils.degToRad(55);
const TOP_DISTANCE = 17;
const CHASE_BACK = 5.5;
const CHASE_UP = 3.6;
const CHASE_LOOK_AHEAD = 3;
const FOLLOW_RATE = 6;
const SHAKE = 0.06;
const HEADING_FOLLOW = 0.5;
const target = new Vector3();
const look = new Vector3();
const forward = new Vector3();
const ahead = new Vector3();

const isoOffset = new Vector3(
	Math.cos(ISO_PITCH) * Math.sin(ISO_YAW),
	Math.sin(ISO_PITCH),
	Math.cos(ISO_PITCH) * Math.cos(ISO_YAW),
).multiplyScalar(ISO_DISTANCE);
const topOffset = new Vector3(
	0,
	Math.sin(TOP_PITCH),
	Math.cos(TOP_PITCH),
).multiplyScalar(TOP_DISTANCE);

export function CameraRig() {
	const mode = useApp((s) => s.cameraMode);
	const runtime = useRuntime();
	const size = useThree((s) => s.size);
	const ortho = useRef<Ortho>(null);
	const persp = useRef<Persp>(null);
	const focus = useRef(new Vector3());
	const heading = useRef(0);
	const placed = useRef(false);

	useFrame((_, delta) => {
		const me = runtime.poses.get(runtime.session.playerId);
		if (!me) return;
		const follow = placed.current ? 1 - Math.exp(-FOLLOW_RATE * delta) : 1;
		focus.current.lerp(target.set(me.x, 0, me.y), follow);
		heading.current +=
			Math.atan2(
				Math.sin(me.facing - heading.current),
				Math.cos(me.facing - heading.current),
			) *
			follow *
			HEADING_FOLLOW;
		placed.current = true;

		look.copy(focus.current);
		if (runtime.clock < runtime.shakeUntil) {
			const t = runtime.clock;
			look.x += Math.sin(t * 97) * SHAKE;
			look.z += Math.cos(t * 83) * SHAKE;
		}

		if (mode === "iso" && ortho.current) {
			ortho.current.position.copy(look).add(isoOffset);
			ortho.current.zoom = size.height / ISO_VISIBLE_TILES;
			ortho.current.updateProjectionMatrix();
			ortho.current.lookAt(look);
		} else if (persp.current) {
			forward.set(Math.cos(heading.current), 0, Math.sin(heading.current));
			if (mode === "top") {
				persp.current.position.copy(look).add(topOffset);
				persp.current.lookAt(look);
			} else {
				persp.current.position
					.copy(look)
					.addScaledVector(forward, -CHASE_BACK)
					.setY(CHASE_UP);
				persp.current.lookAt(
					ahead.copy(look).addScaledVector(forward, CHASE_LOOK_AHEAD),
				);
			}
		}
	}, FRAME_ORDER.camera);

	return mode === "iso" ? (
		<OrthographicCamera ref={ortho} makeDefault near={0.1} far={400} />
	) : (
		<PerspectiveCamera
			ref={persp}
			makeDefault
			fov={mode === "top" ? 45 : 60}
			near={0.1}
			far={400}
		/>
	);
}
