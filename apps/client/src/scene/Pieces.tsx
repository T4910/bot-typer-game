import type { Placement } from "@bot-typer/sim";
import { useEffect, useMemo } from "react";
import { instancePieces, useCityKit } from "./kit";

export function Pieces({
	placements,
	castShadows = false,
}: {
	placements: readonly Placement[];
	castShadows?: boolean;
}) {
	const kit = useCityKit();
	const meshes = useMemo(
		() => instancePieces(kit, placements, castShadows),
		[kit, placements, castShadows],
	);
	useEffect(
		() => () => {
			for (const mesh of meshes) mesh.dispose();
		},
		[meshes],
	);
	return meshes.map((mesh) => <primitive key={mesh.uuid} object={mesh} />);
}
