import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type { Group } from "three";
import { FRAME_ORDER, useRuntime } from "../game/runtime";
import { Zone } from "./zone";

/** The circle around the jammer, of which there is never more than one, in which the typed letters can't be cleared all at once. */
export function JamZone() {
	const runtime = useRuntime();
	const place = useRef<Group>(null);
	const zone = useRef<Zone | null>(null);
	useLayoutEffect(() => {
		const made = new Zone();
		zone.current = made;
		place.current?.add(made.mesh);
		return () => {
			zone.current = null;
			made.dispose();
		};
	}, []);
	useFrame(() => {
		if (!place.current) return;
		const jammer = runtime.views.snapshot.enemies.find(
			(e) => e.kind === "jammer",
		);
		place.current.visible = jammer !== undefined;
		if (!jammer) return;
		const { x, y } = runtime.poses.get(jammer.id) ?? jammer;
		place.current.position.set(x, 0, y);
		zone.current?.update(runtime.clock);
	}, FRAME_ORDER.effects);
	return <group ref={place} visible={false} />;
}
