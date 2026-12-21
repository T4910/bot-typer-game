import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cityChunk } from "@bot-typer/sim";
import { describe, expect, it } from "vitest";
import { DEATH_CLIP_MAX } from "../game/events";
import { MODEL_FILES, REQUIRED_CLIPS, type RobotKind } from "./robot";

const MODELS = join(import.meta.dirname, "../../public/models");
const GLB_JSON_CHUNK = 0x4e4f534a;

interface Gltf {
	readonly nodes?: readonly { readonly name?: string }[];
	readonly accessors?: readonly { readonly max?: readonly number[] }[];
	readonly animations?: readonly {
		readonly name?: string;
		readonly samplers: readonly { readonly input: number }[];
	}[];
}

function readGltf(file: string): Gltf {
	const bytes = readFileSync(join(MODELS, file));
	const length = bytes.readUInt32LE(12);
	if (bytes.readUInt32LE(16) !== GLB_JSON_CHUNK)
		throw new Error(`${file}: no JSON chunk`);
	return JSON.parse(bytes.toString("utf8", 20, 20 + length)) as Gltf;
}

const clipLengths = (gltf: Gltf) =>
	new Map(
		(gltf.animations ?? []).map((a) => [
			a.name ?? "",
			Math.max(
				...a.samplers.map((s) => gltf.accessors?.[s.input]?.max?.[0] ?? 0),
			),
		]),
	);

const models = readdirSync(MODELS).filter((f) => f.endsWith(".glb"));

describe.runIf(models.length > 0)("model clips", () => {
	it.each(models)(
		"%s finishes its death before the robot falls apart",
		(file) => {
			const death = clipLengths(readGltf(file)).get("death");
			expect(death).toBeDefined();
			expect(death).toBeLessThanOrEqual(DEATH_CLIP_MAX);
		},
	);

	it.each(models)("%s ships every clip its kind needs", (file) => {
		const kind = (Object.keys(MODEL_FILES) as RobotKind[]).find(
			(k) => `${MODEL_FILES[k]}.glb` === file,
		);
		expect(kind).toBeDefined();
		const clips = [...clipLengths(readGltf(file)).keys()];
		expect(clips).toEqual(
			expect.arrayContaining([...REQUIRED_CLIPS[kind ?? "player"]]),
		);
	});
});

describe("the city kit", () => {
	it("has every piece the city can place", () => {
		const { nodes = [] } = readGltf("env/city_kit.glb");
		const kit = new Set(nodes.map((n) => n.name));
		const placed = new Set(
			Array.from({ length: 200 }, (_, i) => cityChunk(i, 0, 0))
				.flatMap((c) => [...c.scenery, ...c.towers.flatMap((t) => t.parts)])
				.map((p) => p.piece),
		);
		expect([...placed, "portal_swirl"].filter((p) => !kit.has(p))).toEqual([]);
	});
});
