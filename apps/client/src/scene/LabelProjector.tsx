import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import { floorKey, type LabelTarget } from "../game/labels";
import { FRAME_ORDER, type GameRuntime, useRuntime } from "../game/runtime";
import { ENEMY_INSET, MATE_INSET, pinToEdge } from "./edge";

const NEAR_FLOOR = 6;
const FLOOR_LIFT = 0.05;
const ROBOT_LIFT = 1.4;
const point = new Vector3();
const projected = new Vector3();

function locate(runtime: GameRuntime, target: LabelTarget): Vector3 | null {
	if ("tile" in target)
		return point.set(target.tile.x + 0.5, FLOOR_LIFT, target.tile.y + 0.5);
	const anchor = runtime.anchors.get(target.robotId);
	if (anchor) return point.copy(anchor);
	const pose = runtime.poses.get(target.robotId);
	return pose ? point.set(pose.x, ROBOT_LIFT, pose.y) : null;
}

/**
 * Moves every DOM label onto its robot or slot after robots and the camera
 * have moved. Off screen, robots and the floor word being typed pin their label to
 * the edge with an arrow; distant floor words fade back but stay typable.
 */
export function LabelProjector() {
	const runtime = useRuntime();
	const camera = useThree((s) => s.camera);
	const size = useThree((s) => s.size);

	useFrame(() => {
		camera.updateMatrixWorld();
		const me = runtime.poses.get(runtime.session.playerId);
		const { lockedId } = runtime.input.typing;
		const lockedFloor = lockedId && floorKey(lockedId);
		for (const [key, element] of runtime.labelElements) {
			const target = runtime.labelTargets.get(key);
			const at = target ? locate(runtime, target) : null;
			if (!target || !at) {
				element.style.visibility = "hidden";
				continue;
			}
			if (me && "tile" in target) {
				element.classList.toggle(
					"far",
					Math.hypot(at.x - me.x, at.z - me.y) > NEAR_FLOOR,
				);
			}
			projected.copy(at).project(camera);
			const behind = projected.z > 1;
			let x = (projected.x * 0.5 + 0.5) * size.width;
			let y = (-projected.y * 0.5 + 0.5) * size.height;
			if (behind) {
				x = size.width - x;
				y = size.height - y;
			}
			const offscreen =
				behind || x < 0 || y < 0 || x > size.width || y > size.height;
			const pinned = offscreen && (!("tile" in target) || key === lockedFloor);
			element.style.visibility = offscreen && !pinned ? "hidden" : "visible";
			if (pinned) {
				const inset = key.startsWith("mate:") ? MATE_INSET : ENEMY_INSET;
				const pin = pinToEdge({ x, y }, size, inset);
				x = pin.x;
				y = pin.y;
				element.style.setProperty("--arrow", `${pin.angle}rad`);
			}
			element.classList.toggle("pinned", pinned);
			element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
			element.style.setProperty(
				"--depth",
				String(Math.round((1 - projected.z) * 10000)),
			);
		}
	}, FRAME_ORDER.project);

	return null;
}
