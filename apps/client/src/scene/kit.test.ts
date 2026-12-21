import { type Placement, vec } from "@bot-typer/sim";
import {
	BoxGeometry,
	Group,
	Matrix4,
	Mesh,
	MeshBasicMaterial,
	Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { instancePieces } from "./kit";

const geometry = new BoxGeometry();
const material = new MeshBasicMaterial();

function testKit() {
	const kit = new Group();
	for (const name of ["ground_road", "cover_1_crate"]) {
		const mesh = new Mesh(geometry, material);
		mesh.name = name;
		kit.add(mesh);
	}
	return kit;
}

const at = (piece: string, x: number, y: number, turns = 0): Placement => ({
	piece,
	pos: vec(x, y),
	height: 2,
	turns,
});

describe("instancePieces", () => {
	it("draws each kind of piece once, with every copy in its place", () => {
		const [crates, road] = instancePieces(
			testKit(),
			[
				at("cover_1_crate", 5000, -3),
				at("ground_road", 0, 0),
				at("cover_1_crate", 1, 4, 1),
			],
			true,
		);
		expect([crates?.count, road?.count]).toEqual([2, 1]);
		expect([crates?.castShadow, road?.castShadow]).toEqual([true, false]);
		const matrix = new Matrix4();
		crates?.getMatrixAt(0, matrix);
		expect(new Vector3().setFromMatrixPosition(matrix)).toEqual(
			new Vector3(5000, 2, -3),
		);
	});

	it("leaves the kit's own geometry and materials alone when disposed", () => {
		const disposed = vi.fn();
		geometry.addEventListener("dispose", disposed);
		material.addEventListener("dispose", disposed);
		const meshes = instancePieces(testKit(), [at("ground_road", 0, 0)], true);
		for (const mesh of meshes) mesh.dispose();
		expect(meshes).toHaveLength(1);
		expect(disposed).not.toHaveBeenCalled();
	});

	it("names a piece the kit is missing", () => {
		expect(() =>
			instancePieces(testKit(), [at("tower_lost", 0, 0)], false),
		).toThrow("tower_lost");
	});
});
