import { useThree } from "@react-three/fiber";
import { type RefObject, useLayoutEffect, useRef } from "react";
import type { Object3D } from "three";
import { Hologram } from "./hologram";

/** Draws `model` as a hologram while `isHologram`; update it through the ref after the model has moved. */
export function useHologram(
	model: Object3D,
	isHologram: boolean,
): RefObject<Hologram | null> {
	const scene = useThree((s) => s.scene);
	const ref = useRef<Hologram | null>(null);
	useLayoutEffect(() => {
		if (!isHologram) return;
		const hologram = new Hologram(model);
		ref.current = hologram;
		scene.add(hologram.group);
		return () => {
			ref.current = null;
			hologram.dispose();
		};
	}, [model, isHologram, scene]);
	return ref;
}
