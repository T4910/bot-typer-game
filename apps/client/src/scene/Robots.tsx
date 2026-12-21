import { useFrame } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Group, Vector3 } from "three";
import { FRAME_ORDER, useRuntime, yawOf } from "../game/runtime";
import { useApp } from "../game/store";
import { type CastMember, castOf, robotPose, sameCast } from "./cast";
import { RobotModel } from "./models";
import { MODEL_FILES } from "./robot";

/** From a jammer's label down to the top of its body, where its beams start. */
const LENS_BELOW_LABEL = 0.4;

function remember(places: Map<string, Vector3>, id: string, at: Vector3) {
	const known = places.get(id);
	if (known) known.copy(at);
	else places.set(id, at.clone());
}

function Robot({ id, kind, projectedBy }: CastMember) {
	const runtime = useRuntime();
	const approved = useApp((s) => s.approvedModels.includes(MODEL_FILES[kind]));
	const root = useRef<Group>(null);
	const pose = useCallback(() => robotPose(runtime, id), [runtime, id]);
	const onAnchor = useCallback(
		(position: Vector3) => remember(runtime.anchors, id, position),
		[runtime, id],
	);
	const onMuzzle = useCallback(
		(position: Vector3) => remember(runtime.muzzles, id, position),
		[runtime, id],
	);
	const beamFrom = useMemo(() => {
		if (projectedBy === null) return null;
		const lens = new Vector3();
		return () => {
			const label = runtime.anchors.get(projectedBy);
			return label ? lens.copy(label).setY(label.y - LENS_BELOW_LABEL) : null;
		};
	}, [runtime, projectedBy]);

	useEffect(
		() => () => {
			runtime.anchors.delete(id);
			runtime.muzzles.delete(id);
		},
		[runtime, id],
	);

	useFrame(() => {
		const placed = runtime.poses.get(id) ?? runtime.dying.get(id)?.pose;
		if (!placed || !root.current) return;
		root.current.position.set(placed.x, 0, placed.y);
		root.current.rotation.y = yawOf(placed.facing);
	}, FRAME_ORDER.place);

	return (
		<group ref={root}>
			<RobotModel
				kind={kind}
				pose={pose}
				onAnchor={onAnchor}
				onMuzzle={onMuzzle}
				beamFrom={beamFrom}
				approved={approved}
			/>
		</group>
	);
}

export function Robots() {
	const runtime = useRuntime();
	const [cast, setCast] = useState(() => castOf(runtime));
	const seen = useRef({ views: runtime.views, dying: runtime.dying.size });

	useFrame(() => {
		if (
			seen.current.views === runtime.views &&
			seen.current.dying === runtime.dying.size
		)
			return;
		seen.current = { views: runtime.views, dying: runtime.dying.size };
		const next = castOf(runtime);
		setCast((last) => (sameCast(last, next) ? last : next));
	}, FRAME_ORDER.place);

	return (
		<>
			{cast.map((member) => (
				<Robot key={member.id} {...member} />
			))}
		</>
	);
}
