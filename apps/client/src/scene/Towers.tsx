import type { Tower, Vec } from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import {
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type Camera,
	Group,
	type InstancedMesh,
	type Material,
	MathUtils,
	Object3D,
} from "three";
import { FRAME_ORDER, type GameRuntime, useRuntime } from "../game/runtime";
import { type Kit, kitPiece, meshesOf, place, useCityKit } from "./kit";
import { Pieces } from "./Pieces";
import { hidesBot, isOnScreen, viewpointOf } from "./seeThrough";

const GHOST_OPACITY = 0.08;
/** Opacity change per second. */
const FADE_RATE = 4;
const SHADOW_HEIGHT = 2.4;
/** How much narrower a tower's body is than its plinth. */
const SHADOW_INSET = 1;

const towerKey = ({ center }: Tower) => `${center.x},${center.y}`;

/** You and every enemy in view; towers fade so none of you is hidden. */
function botsToShow(
	{ poses, session, views }: GameRuntime,
	camera: Camera,
): Vec[] {
	return [session.playerId, ...views.enemies.keys()].flatMap((id) => {
		const pose = poses.get(id);
		return pose && isOnScreen(pose, camera) ? [pose] : [];
	});
}

function towersInTheWay(
	towers: readonly Tower[],
	runtime: GameRuntime,
	camera: Camera,
): ReadonlySet<string> {
	camera.updateMatrixWorld();
	const bots = botsToShow(runtime, camera);
	const viewpoint = viewpointOf(camera);
	const hiding = towers.filter((tower) =>
		bots.some((bot) => hidesBot(tower, bot, viewpoint)),
	);
	return new Set(hiding.map(towerKey));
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
	inTheWay,
	onSolid,
}: {
	tower: Tower;
	inTheWay: RefObject<ReadonlySet<string>>;
	onSolid: (tower: Tower) => void;
}) {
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

	useFrame((_, delta) => {
		const goal = inTheWay.current.has(towerKey(tower)) ? GHOST_OPACITY : 1;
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

/** Solid towers, except any with you or an enemy behind it. */
export function Towers({ towers }: { towers: readonly Tower[] }) {
	const runtime = useRuntime();
	const inTheWay = useRef<ReadonlySet<string>>(new Set());
	const [ghosts, setGhosts] = useState<ReadonlySet<string>>(new Set());
	const solid = useMemo(
		() => towers.filter((t) => !ghosts.has(towerKey(t))),
		[towers, ghosts],
	);
	const parts = useMemo(() => solid.flatMap((t) => t.parts), [solid]);

	useFrame(({ camera }) => {
		inTheWay.current = towersInTheWay(towers, runtime, camera);
		const isNew = [...inTheWay.current].some((key) => !ghosts.has(key));
		if (isNew)
			setGhosts((current) => new Set([...current, ...inTheWay.current]));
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
					<GhostTower
						key={towerKey(t)}
						tower={t}
						inTheWay={inTheWay}
						onSolid={solidify}
					/>
				))}
		</>
	);
}
