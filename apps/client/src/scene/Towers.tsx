import type { Tower } from "@bot-typer/sim";
import { type RootState, useFrame } from "@react-three/fiber";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	Group,
	type InstancedMesh,
	type Material,
	MathUtils,
	Object3D,
	OrthographicCamera,
} from "three";
import { FRAME_ORDER, type GameRuntime, useRuntime } from "../game/runtime";
import { type Kit, kitPiece, meshesOf, place, useCityKit } from "./kit";
import { Pieces } from "./Pieces";
import { hidesBot } from "./seeThrough";

const GHOST_OPACITY = 0.08;
/** Opacity change per second. */
const FADE_RATE = 4;
const SHADOW_HEIGHT = 2.4;
/** How much narrower a tower's body is than its plinth. */
const SHADOW_INSET = 1;

const towerKey = ({ center }: Tower) => `${center.x},${center.y}`;

function hidesPlayer(
	tower: Tower,
	{ poses, session }: GameRuntime,
	{ camera }: RootState,
): boolean {
	const bot = poses.get(session.playerId);
	if (!bot) return false;
	return hidesBot(tower, {
		bot,
		camera: camera.position,
		parallel: camera instanceof OrthographicCamera,
	});
}

/** The tower's parts with materials of their own, so it can fade by itself. */
function createGhost(kit: Kit, tower: Tower) {
	const model = new Group();
	const materials = new Map<Material, Material>();
	const seeThrough = (material: Material) => {
		const known = materials.get(material);
		if (known) return known;
		const copy = material.clone();
		copy.transparent = true;
		copy.depthWrite = false;
		materials.set(material, copy);
		return copy;
	};
	for (const placement of tower.parts) {
		const part = kitPiece(kit, placement.piece).clone(true);
		place(part, placement);
		for (const mesh of meshesOf(part))
			mesh.material = seeThrough(mesh.material as Material);
		model.add(part);
	}
	return { model, materials: [...materials.values()] };
}

function GhostTower({
	tower,
	onSolid,
}: {
	tower: Tower;
	onSolid: (tower: Tower) => void;
}) {
	const runtime = useRuntime();
	const kit = useCityKit();
	const { model, materials } = useMemo(
		() => createGhost(kit, tower),
		[kit, tower],
	);
	const opacity = useRef(1);

	useEffect(
		() => () => {
			for (const material of materials) material.dispose();
		},
		[materials],
	);

	useFrame((state, delta) => {
		const goal = hidesPlayer(tower, runtime, state) ? GHOST_OPACITY : 1;
		const step = FADE_RATE * delta;
		opacity.current += MathUtils.clamp(goal - opacity.current, -step, step);
		for (const material of materials) material.opacity = opacity.current;
		if (opacity.current === 1) onSolid(tower);
	}, FRAME_ORDER.fade);

	return <primitive object={model} />;
}

/** Whole towers would shade the entire street, so a low invisible block casts for each one. */
function TowerShadows({ towers }: { towers: readonly Tower[] }) {
	const mesh = useRef<InstancedMesh>(null);
	useLayoutEffect(() => {
		const blocks = mesh.current;
		if (!blocks) return;
		const block = new Object3D();
		towers.forEach(({ center, w, h }, i) => {
			block.position.set(center.x, SHADOW_HEIGHT / 2, center.y);
			block.scale.set(w - SHADOW_INSET, SHADOW_HEIGHT, h - SHADOW_INSET);
			block.updateMatrix();
			blocks.setMatrixAt(i, block.matrix);
		});
		blocks.instanceMatrix.needsUpdate = true;
		blocks.computeBoundingSphere();
	}, [towers]);
	return (
		<instancedMesh
			ref={mesh}
			args={[undefined, undefined, towers.length]}
			castShadow
		>
			<boxGeometry />
			<meshBasicMaterial colorWrite={false} depthWrite={false} />
		</instancedMesh>
	);
}

/** Solid towers, except any the player is behind. */
export function Towers({ towers }: { towers: readonly Tower[] }) {
	const runtime = useRuntime();
	const [ghosts, setGhosts] = useState<ReadonlySet<string>>(new Set());
	const solid = useMemo(
		() => towers.filter((t) => !ghosts.has(towerKey(t))),
		[towers, ghosts],
	);
	const parts = useMemo(() => solid.flatMap((t) => t.parts), [solid]);

	useFrame((state) => {
		const hiding = solid.filter((t) => hidesPlayer(t, runtime, state));
		if (hiding.length > 0)
			setGhosts((current) => new Set([...current, ...hiding.map(towerKey)]));
	}, FRAME_ORDER.fade);

	const solidify = useCallback((tower: Tower) => {
		setGhosts((current) => {
			const rest = new Set(current);
			rest.delete(towerKey(tower));
			return rest;
		});
	}, []);

	return (
		<>
			<Pieces placements={parts} />
			<TowerShadows towers={solid} />
			{towers
				.filter((t) => ghosts.has(towerKey(t)))
				.map((t) => (
					<GhostTower key={towerKey(t)} tower={t} onSolid={solidify} />
				))}
		</>
	);
}
