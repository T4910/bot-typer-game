import {
	type EnemyKind,
	isWalkable,
	tileCenter,
	tileOf,
	vec,
} from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, Physics, RigidBody } from "@react-three/rapier";
import { Fragment, useMemo, useRef, useState } from "react";
import type { Mesh, Vector3 } from "three";
import { useStore } from "zustand";
import { WRECK_LIFE } from "../game/events";
import { FRAME_ORDER, isFrozen, useRuntime, type Wreck } from "../game/runtime";
import { useApp } from "../game/store";
import { PALETTE } from "./palette";

const FADE = 1;
const PIECES = 6;
const BLOCK_HEIGHT = 1.4;
/** Tiles a piece can fly before it fades. */
const SCATTER = 4;

interface DebrisLook {
	readonly scale: number;
	readonly body: string;
	readonly dark: string;
}

const FULL_SIZE: DebrisLook = {
	scale: 1,
	body: PALETTE.enemyBody,
	dark: PALETTE.enemyDark,
};

const DEBRIS: Record<EnemyKind, DebrisLook> = {
	pincer: FULL_SIZE,
	gunner: FULL_SIZE,
	jammer: FULL_SIZE,
	titan: { ...FULL_SIZE, scale: 2.5 },
	runner: { scale: 0.5, body: PALETTE.runnerBody, dark: PALETTE.runnerDark },
};

interface Piece {
	readonly size: [number, number, number];
	readonly offset: [number, number, number];
	readonly velocity: [number, number, number];
	readonly spin: [number, number, number];
	readonly color: string;
}

function piecesFor(wreck: Wreck): Piece[] {
	const { scale, body, dark } = DEBRIS[wreck.kind];
	let seed = [...wreck.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
	const random = () => {
		seed = (seed * 1664525 + 1013904223) | 0;
		return (seed >>> 0) / 2 ** 32;
	};
	return Array.from({ length: PIECES }, (_, i) => {
		const angle = (i / PIECES) * Math.PI * 2 + random();
		const s = (0.1 + random() * 0.18) * scale;
		return {
			size: [s, s * (0.5 + random()), s],
			offset: [
				Math.cos(angle) * 0.2,
				0.5 + random() * 0.3,
				Math.sin(angle) * 0.2,
			],
			velocity: [
				Math.cos(angle) * (1.5 + random() * 2),
				2.5 + random() * 2.5,
				Math.sin(angle) * (1.5 + random() * 2),
			],
			spin: [random() * 10 - 5, random() * 10 - 5, random() * 10 - 5],
			color: i % 3 === 0 ? PALETTE.enemyGlow : i % 2 ? body : dark,
		};
	});
}

function WreckPieces({ wreck }: { wreck: Wreck }) {
	const runtime = useRuntime();
	const pieces = useMemo(() => piecesFor(wreck), [wreck]);
	const meshes = useRef<(Mesh | null)[]>([]);
	useFrame(() => {
		const left = WRECK_LIFE - (runtime.clock - wreck.born);
		const size = Math.min(1, Math.max(0.001, left / FADE));
		for (const mesh of meshes.current) mesh?.scale.setScalar(size);
	}, FRAME_ORDER.effects);
	return (
		<>
			{pieces.map((piece, i) => (
				<RigidBody
					// biome-ignore lint/suspicious/noArrayIndexKey: a wreck's pieces never reorder
					key={i}
					position={[
						wreck.at.x + piece.offset[0],
						piece.offset[1],
						wreck.at.z + piece.offset[2],
					]}
					linearVelocity={piece.velocity}
					angularVelocity={piece.spin}
					colliders="cuboid"
				>
					<mesh
						ref={(mesh) => {
							meshes.current[i] = mesh;
						}}
						castShadow
					>
						<boxGeometry args={piece.size} />
						<meshStandardMaterial
							color={piece.color}
							emissive={
								piece.color === PALETTE.enemyGlow ? piece.color : "#000000"
							}
							emissiveIntensity={2}
							flatShading
						/>
					</mesh>
				</RigidBody>
			))}
		</>
	);
}

/** The floor and blocked tiles that a wreck's pieces can bounce off. */
function Surroundings({ at }: { at: Vector3 }) {
	const { session } = useRuntime();
	const blocked = useMemo(() => {
		const here = tileOf(vec(at.x, at.z));
		const side = [...Array(SCATTER * 2 + 1).keys()].map((i) => i - SCATTER);
		return side
			.flatMap((dy) => side.map((dx) => vec(here.x + dx, here.y + dy)))
			.filter((t) => !isWalkable(session.map, t.x, t.y))
			.map(tileCenter);
	}, [at, session]);
	return (
		<RigidBody type="fixed" colliders={false}>
			<CuboidCollider
				args={[SCATTER * 2, 0.5, SCATTER * 2]}
				position={[at.x, -0.5, at.z]}
			/>
			{blocked.map(({ x, y }) => (
				<CuboidCollider
					key={`${x},${y}`}
					args={[0.5, BLOCK_HEIGHT / 2, 0.5]}
					position={[x, BLOCK_HEIGHT / 2, y]}
				/>
			))}
		</RigidBody>
	);
}

/** Cosmetic only: debris never affects the simulation. */
export function Wreckage() {
	const runtime = useRuntime();
	const frozen = useApp((s) => isFrozen(runtime.session, s));
	const inSentence = useStore(
		runtime.labels,
		(s) => s.sticky.sentence !== null,
	);
	const isStill = inSentence && runtime.session.pausable;
	const [wrecks, setWrecks] = useState<readonly Wreck[]>([]);
	const seen = useRef({ count: 0, last: "" });
	useFrame(() => {
		const { wrecks: live } = runtime;
		const last = live.at(-1)?.id ?? "";
		if (seen.current.count === live.length && seen.current.last === last)
			return;
		seen.current = { count: live.length, last };
		setWrecks(live.slice());
	}, FRAME_ORDER.effects);
	return (
		<Physics gravity={[0, -12, 0]} paused={frozen || isStill}>
			{wrecks.map((wreck) => (
				<Fragment key={wreck.id}>
					<Surroundings at={wreck.at} />
					<WreckPieces wreck={wreck} />
				</Fragment>
			))}
		</Physics>
	);
}
