import { useFrame } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Group, MathUtils, type Vector3 } from "three";
import { FRAME_ORDER, type Leap, useRuntime, yawOf } from "../game/runtime";
import { useApp } from "../game/store";
import { type CastMember, castOf, robotPose, sameCast } from "./cast";
import { RobotModel } from "./models";
import { MODEL_FILES } from "./robot";

const LEAP_TIME = 0.45;
const LEAP_START_HEIGHT = 0.8;
const LEAP_ARC = 0.7;

/** Moves `at`, where a robot lands, back to where it is on its way there. */
function midLeap(at: Vector3, { from, born }: Leap, clock: number) {
	const done = Math.min(1, (clock - born) / LEAP_TIME);
	at.set(
		MathUtils.lerp(from.x, at.x, done),
		LEAP_START_HEIGHT * (1 - done) + Math.sin(done * Math.PI) * LEAP_ARC,
		MathUtils.lerp(from.y, at.z, done),
	);
}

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
	const onBeamSource = useCallback(
		(position: Vector3) => remember(runtime.beamSources, id, position),
		[runtime, id],
	);
	const beamFrom = useMemo(
		() =>
			projectedBy === null
				? null
				: () => runtime.beamSources.get(projectedBy) ?? null,
		[runtime, projectedBy],
	);

	useEffect(
		() => () => {
			runtime.anchors.delete(id);
			runtime.beamSources.delete(id);
			runtime.leaps.delete(id);
		},
		[runtime, id],
	);

	useFrame(() => {
		const placed = runtime.poses.get(id) ?? runtime.dying.get(id)?.pose;
		if (!placed || !root.current) return;
		root.current.position.set(placed.x, 0, placed.y);
		const leap = runtime.leaps.get(id);
		if (leap) midLeap(root.current.position, leap, runtime.clock);
		root.current.rotation.y = yawOf(placed.facing);
	}, FRAME_ORDER.place);

	return (
		<group ref={root}>
			<RobotModel
				kind={kind}
				pose={pose}
				onAnchor={onAnchor}
				onBeamSource={onBeamSource}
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
