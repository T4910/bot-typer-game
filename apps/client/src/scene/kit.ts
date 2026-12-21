import type { Placement } from "@bot-typer/sim";
import { useGLTF } from "@react-three/drei";
import { InstancedMesh, type Mesh, Object3D } from "three";

const KIT_URL = "/models/env/city_kit.glb";
const FLAT_PIECES = ["ground_", "slot_"];

export type Kit = Object3D;

export const useCityKit = (): Kit => useGLTF(KIT_URL).scene;

export const preloadCityKit = () => useGLTF.preload(KIT_URL);

export function kitPiece(kit: Kit, name: string): Object3D {
	const piece = kit.getObjectByName(name);
	if (!piece) throw new Error(`The city kit has no piece named ${name}`);
	return piece;
}

export function meshesOf(object: Object3D): Mesh[] {
	const meshes: Mesh[] = [];
	object.traverse((o) => {
		if ("isMesh" in o) meshes.push(o as Mesh);
	});
	return meshes;
}

export const yawOfTurns = (turns: number) => (turns * Math.PI) / 2;

export function place(
	object: Object3D,
	{ pos, height, turns }: Placement,
): void {
	object.position.set(pos.x, height, pos.y);
	object.rotation.y = yawOfTurns(turns);
}

/** One instanced mesh for each piece and material. */
export function instancePieces(
	kit: Kit,
	placements: readonly Placement[],
	castShadows: boolean,
): InstancedMesh[] {
	const slot = new Object3D();
	return [...Map.groupBy(placements, (p) => p.piece)].flatMap(([name, group]) =>
		meshesOf(kitPiece(kit, name)).map((source) => {
			const mesh = new InstancedMesh(
				source.geometry,
				source.material,
				group.length,
			);
			mesh.castShadow =
				castShadows && !FLAT_PIECES.some((prefix) => name.startsWith(prefix));
			mesh.receiveShadow = true;
			group.forEach((placement, i) => {
				place(slot, placement);
				slot.updateMatrix();
				mesh.setMatrixAt(i, slot.matrix);
			});
			return mesh;
		}),
	);
}
