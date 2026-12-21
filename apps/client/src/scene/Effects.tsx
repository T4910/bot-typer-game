import { CONFIG } from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import {
	AdditiveBlending,
	Color,
	type InstancedMesh,
	Matrix4,
	Object3D,
	Quaternion,
	Vector3,
} from "three";
import { BLAST_LIFE, BURST_LIFE, LASER_LIFE } from "../game/events";
import { FRAME_ORDER, useRuntime } from "../game/runtime";
import { PALETTE } from "./palette";

const MAX_BEAMS = 48;
const MAX_BULLETS = 64;
const MAX_BURSTS = 32;
const MAX_BLASTS = 4;
const BLAST_HEIGHT = 0.3;
const AIM_HEIGHT = 0.85;
const GLOW = 4;
const LASER_WIDTH = 0.07;
const BURST_SIZE = 0.9;
const BULLET_HEIGHT = 0.6;

const dummy = new Object3D();
const hidden = new Matrix4().makeScale(0, 0, 0);
const up = new Vector3(0, 0, 1);
const direction = new Vector3();
const turn = new Quaternion();

function placeBeam(
	mesh: InstancedMesh,
	index: number,
	from: Vector3,
	to: Vector3,
	width: number,
) {
	direction.subVectors(to, from);
	const length = direction.length();
	dummy.position.copy(from).addScaledVector(direction, 0.5);
	dummy.quaternion.copy(turn.setFromUnitVectors(up, direction.normalize()));
	dummy.scale.set(width, width, length);
	dummy.updateMatrix();
	mesh.setMatrixAt(index, dummy.matrix);
}

function hideFrom(mesh: InstancedMesh, start: number, count: number) {
	for (let i = start; i < count; i++) mesh.setMatrixAt(i, hidden);
	mesh.instanceMatrix.needsUpdate = true;
}

function GlowMaterial({
	color,
	opacity = 1,
}: {
	color: string;
	opacity?: number;
}) {
	const bright = useMemo(() => new Color(color).multiplyScalar(GLOW), [color]);
	return (
		<meshBasicMaterial
			color={bright}
			toneMapped={false}
			transparent={opacity < 1}
			opacity={opacity}
		/>
	);
}

function Lasers() {
	const runtime = useRuntime();
	const mesh = useRef<InstancedMesh>(null);
	useFrame(() => {
		const beams = mesh.current;
		if (!beams) return;
		const lasers = runtime.lasers.slice(-MAX_BEAMS);
		lasers.forEach((laser, i) => {
			const fade = 1 - (runtime.clock - laser.born) / LASER_LIFE;
			const from = runtime.beamSources.get(laser.shooterId) ?? laser.from;
			placeBeam(beams, i, from, laser.to, LASER_WIDTH * fade);
		});
		hideFrom(beams, lasers.length, MAX_BEAMS);
	}, FRAME_ORDER.effects);
	return (
		<instancedMesh
			ref={mesh}
			args={[undefined, undefined, MAX_BEAMS]}
			frustumCulled={false}
		>
			<boxGeometry />
			<GlowMaterial color={PALETTE.playerGlow} />
		</instancedMesh>
	);
}

const aimFrom = new Vector3();
const aimTo = new Vector3();

/** The one-second telegraph before a gunner fires: a thin red sight line that thickens as it locks. */
function AimLines() {
	const runtime = useRuntime();
	const mesh = useRef<InstancedMesh>(null);
	useFrame(() => {
		const sights = mesh.current;
		if (!sights) return;
		let count = 0;
		for (const enemy of runtime.views.enemies.values()) {
			if (!enemy.aimAt || count >= MAX_BEAMS) continue;
			const eye = runtime.beamSources.get(enemy.id);
			const pose = runtime.poses.get(enemy.id) ?? enemy;
			if (eye) aimFrom.copy(eye);
			else aimFrom.set(pose.x, AIM_HEIGHT, pose.y);
			aimTo.set(enemy.aimAt.x, BULLET_HEIGHT, enemy.aimAt.y);
			const pulse = 0.02 + 0.015 * Math.abs(Math.sin(runtime.clock * 18));
			placeBeam(sights, count++, aimFrom, aimTo, pulse);
		}
		hideFrom(sights, count, MAX_BEAMS);
	}, FRAME_ORDER.effects);
	return (
		<instancedMesh
			ref={mesh}
			args={[undefined, undefined, MAX_BEAMS]}
			frustumCulled={false}
		>
			<boxGeometry />
			<GlowMaterial color={PALETTE.enemyGlow} opacity={0.8} />
		</instancedMesh>
	);
}

function Bullets() {
	const runtime = useRuntime();
	const mesh = useRef<InstancedMesh>(null);
	useFrame(() => {
		const shots = mesh.current;
		if (!shots) return;
		const bullets = runtime.views.snapshot.bullets.slice(0, MAX_BULLETS);
		bullets.forEach((bullet, i) => {
			const pose = runtime.poses.get(bullet.id) ?? bullet;
			dummy.position.set(pose.x, BULLET_HEIGHT, pose.y);
			dummy.quaternion.identity();
			dummy.scale.setScalar(1);
			dummy.updateMatrix();
			shots.setMatrixAt(i, dummy.matrix);
		});
		hideFrom(shots, bullets.length, MAX_BULLETS);
	}, FRAME_ORDER.effects);
	return (
		<instancedMesh
			ref={mesh}
			args={[undefined, undefined, MAX_BULLETS]}
			frustumCulled={false}
		>
			<icosahedronGeometry args={[0.12, 1]} />
			<GlowMaterial color={PALETTE.enemyGlow} />
		</instancedMesh>
	);
}

const tint = new Color();

function Bursts() {
	const runtime = useRuntime();
	const mesh = useRef<InstancedMesh>(null);
	useFrame(() => {
		const blasts = mesh.current;
		if (!blasts) return;
		const bursts = runtime.bursts.slice(-MAX_BURSTS);
		bursts.forEach((burst, i) => {
			const t = (runtime.clock - burst.born) / BURST_LIFE;
			dummy.position.copy(burst.at);
			dummy.quaternion.identity();
			dummy.scale.setScalar(Math.sin(t * Math.PI) * BURST_SIZE);
			dummy.updateMatrix();
			blasts.setMatrixAt(i, dummy.matrix);
			blasts.setColorAt(i, tint.set(burst.color).multiplyScalar(GLOW));
		});
		if (blasts.instanceColor) blasts.instanceColor.needsUpdate = true;
		hideFrom(blasts, bursts.length, MAX_BURSTS);
	}, FRAME_ORDER.effects);
	return (
		<instancedMesh
			ref={mesh}
			args={[undefined, undefined, MAX_BURSTS]}
			frustumCulled={false}
		>
			<icosahedronGeometry args={[0.5, 1]} />
			<meshBasicMaterial toneMapped={false} transparent opacity={0.85} />
		</instancedMesh>
	);
}

/** A ring that sweeps from a sticky player to as far as the move reaches. */
function Blasts() {
	const runtime = useRuntime();
	const mesh = useRef<InstancedMesh>(null);
	useFrame(() => {
		const rings = mesh.current;
		if (!rings) return;
		const blasts = runtime.blasts.slice(-MAX_BLASTS);
		blasts.forEach((blast, i) => {
			const left = 1 - (runtime.clock - blast.born) / BLAST_LIFE;
			const reach = (1 - left ** 3) * CONFIG.sticky.blastRadius;
			dummy.position.set(blast.at.x, BLAST_HEIGHT, blast.at.y);
			dummy.rotation.set(-Math.PI / 2, 0, 0);
			dummy.scale.setScalar(reach);
			dummy.updateMatrix();
			rings.setMatrixAt(i, dummy.matrix);
			rings.setColorAt(
				i,
				tint.set(PALETTE.stickyGlow).multiplyScalar(GLOW * left),
			);
		});
		if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
		hideFrom(rings, blasts.length, MAX_BLASTS);
	}, FRAME_ORDER.effects);
	return (
		<instancedMesh
			ref={mesh}
			args={[undefined, undefined, MAX_BLASTS]}
			frustumCulled={false}
		>
			<ringGeometry args={[0.86, 1, 96]} />
			<meshBasicMaterial
				toneMapped={false}
				transparent
				depthWrite={false}
				blending={AdditiveBlending}
			/>
		</instancedMesh>
	);
}

export function Effects() {
	return (
		<>
			<Lasers />
			<AimLines />
			<Bullets />
			<Bursts />
			<Blasts />
		</>
	);
}
