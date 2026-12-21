import { CONFIG } from "@bot-typer/sim";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import {
	AnimationMixer,
	type Group,
	type Mesh,
	type Object3D,
	Vector3,
} from "three";
import { FRAME_ORDER } from "../game/runtime";
import {
	chooseClip,
	DEFAULT_ONE_SHOT,
	firesInStride,
	type LayeredShot,
	layerShot,
	type PlayingClip,
	stepClips,
} from "./clips";
import { PALETTE } from "./palette";
import { ease, modelUrl, type RobotKind, type RobotPose, since } from "./robot";
import { useHologram } from "./useHologram";

export interface RobotModelProps {
	readonly kind: RobotKind;
	readonly pose: () => RobotPose;
	/** Receives the world position the floating label should sit on. */
	readonly onAnchor: (position: Vector3) => void;
	/** Receives the world position of the kind's `BEAM_NODES`. */
	readonly onBeamSource: (position: Vector3) => void;
	/** Where a hologram's beam comes from; null for a real robot. */
	readonly beamFrom: (() => Vector3 | null) | null;
}

const HIT_FLASH = 0.15;
const RECOIL_TIME = DEFAULT_ONE_SHOT / 2;
const RECOIL = -0.08;
const TOPPLE = 0.9;
const RECOIL_RATE = 25;
const TOPPLE_RATE = 12;
const DAMAGE_SLUMP = 0.25;
const LEGS_LOST_AT_FULL_DAMAGE = 2;
const LABEL_ABOVE_BODY = 0.8;
const WALK = { stride: 10, swing: 0.45, bob: 0.05 };
const IDLE = { stride: 2, swing: 0.05, bob: 0.015 };
const AIM_RELAX_RATE = 10;
const LABEL_ABOVE_HEAD = 0.35;
const PLACEHOLDER_SCALE: Record<RobotKind, number> = {
	player: 1,
	pincer: 1,
	gunner: 1,
	runner: 0.6,
	jammer: 1.2,
	titan: 2.6,
};

/** The part of a model that light comes out of. */
const BEAM_NODES: Partial<Record<RobotKind, string>> = {
	player: "muzzle",
	gunner: "eye",
	jammer: "lens",
	titan: "eye",
};

/** The passengers that show inside a titan until the real ones jump out. */
const TITAN_BAYS = CONFIG.enemy.titan.passengers.map((_, i) => `bay${i + 1}`);

export function GlbRobot({
	kind,
	pose,
	onAnchor,
	onBeamSource,
	beamFrom,
}: RobotModelProps) {
	const { scene, animations } = useGLTF(modelUrl(kind));
	const model = useMemo(() => scene.clone(true), [scene]);
	const mixer = useMemo(() => new AnimationMixer(model), [model]);
	const lengths = useMemo(
		() => new Map(animations.map((c) => [c.name, c.duration])),
		[animations],
	);
	const head = useMemo(() => model.getObjectByName("head") ?? null, [model]);
	const aim = useMemo(() => {
		const node = model.getObjectByName("aim") ?? null;
		if (node) node.rotation.order = "YXZ";
		return node;
	}, [model]);
	const beamSource = useMemo(() => {
		const name = BEAM_NODES[kind];
		return name ? model.getObjectByName(name) : null;
	}, [kind, model]);
	const hologram = useHologram(model, beamFrom !== null);
	const lens = useRef<Vector3 | null>(null);
	const playing = useRef<PlayingClip | null>(null);
	const shot = useRef<LayeredShot | null>(null);
	const bays = useMemo(
		() => TITAN_BAYS.flatMap((name) => model.getObjectByName(name) ?? []),
		[model],
	);
	const lastClock = useRef<number | null>(null);
	const anchor = useMemo(() => new Vector3(), []);
	const sight = useMemo(() => new Vector3(), []);

	useEffect(
		() => () => {
			mixer.stopAllAction();
			mixer.uncacheRoot(model);
			playing.current = null;
			shot.current = null;
			lastClock.current = null;
		},
		[mixer, model],
	);

	useFrame(() => {
		const current = pose();
		const dt = current.clock - (lastClock.current ?? current.clock);
		lastClock.current = current.clock;
		playing.current = stepClips(
			mixer,
			animations,
			playing.current,
			chooseClip(kind, current, lengths),
			current.clock,
			dt,
		);
		if (firesInStride(kind))
			shot.current = layerShot(mixer, animations, shot.current, current);
		for (const bay of bays) bay.visible = !current.emptied;

		if (aim?.parent) {
			if (current.aimAt) {
				aim.getWorldPosition(sight);
				aim.parent.worldToLocal(
					sight.set(current.aimAt.x, sight.y, current.aimAt.y),
				);
				aim.rotation.y = Math.atan2(
					sight.x - aim.position.x,
					sight.z - aim.position.z,
				);
			} else {
				aim.rotation.y = ease(aim.rotation.y, 0, AIM_RELAX_RATE, dt);
			}
		}
		if (head)
			onAnchor(head.getWorldPosition(anchor).setY(anchor.y + LABEL_ABOVE_HEAD));
		if (beamSource) onBeamSource(beamSource.getWorldPosition(anchor));
		if (hologram.current) {
			lens.current = beamFrom?.() ?? lens.current;
			hologram.current.update(
				current.clock,
				lens.current ?? anchor,
				current.vanish,
			);
		}
	}, FRAME_ORDER.animate);

	return <primitive object={model} />;
}

function Glow({ color, intensity = 3 }: { color: string; intensity?: number }) {
	return (
		<meshStandardMaterial
			color={color}
			emissive={color}
			emissiveIntensity={intensity}
			toneMapped={false}
		/>
	);
}

function Flat({ color }: { color: string }) {
	return <meshStandardMaterial color={color} flatShading roughness={0.8} />;
}

const LEG_ANGLES = [
	Math.PI / 4,
	(3 * Math.PI) / 4,
	(5 * Math.PI) / 4,
	(7 * Math.PI) / 4,
];

/** Procedural stand-in, used until a model's .glb has been approved. */
export function PlaceholderRobot({ kind, pose, onAnchor }: RobotModelProps) {
	const root = useRef<Group>(null);
	const body = useRef<Group>(null);
	const legs = useRef<(Object3D | null)[]>([]);
	const flash = useRef<Mesh>(null);
	const anchor = useMemo(() => new Vector3(), []);
	const lastClock = useRef<number | null>(null);
	const tall = kind === "gunner";
	const scale = PLACEHOLDER_SCALE[kind];
	const height = kind === "player" ? 0.75 : tall ? 1.05 : 0.6;
	const shell = kind === "player" ? PALETTE.playerBody : PALETTE.enemyBody;
	const trim = kind === "player" ? PALETTE.playerTrim : PALETTE.enemyDark;
	const glow = kind === "player" ? PALETTE.playerGlow : PALETTE.enemyGlow;

	useFrame(() => {
		const p = pose();
		const t = p.clock;
		const dt = t - (lastClock.current ?? t);
		lastClock.current = t;
		const gait = p.moving ? WALK : IDLE;
		const legsLost = Math.round(p.damage * LEGS_LOST_AT_FULL_DAMAGE);
		legs.current.forEach((leg, i) => {
			if (!leg) return;
			leg.rotation.x =
				Math.sin(t * gait.stride + (i % 2) * Math.PI) * gait.swing;
			leg.visible = i >= legsLost;
		});
		if (body.current) {
			const struck =
				Math.min(since(p, p.fireAt), since(p, p.attackAt)) < RECOIL_TIME;
			body.current.position.y =
				height + Math.abs(Math.sin(t * gait.stride)) * gait.bob;
			body.current.position.z = ease(
				body.current.position.z,
				struck ? RECOIL : 0,
				RECOIL_RATE,
				dt,
			);
			body.current.rotation.z = ease(
				body.current.rotation.z,
				p.downed ? TOPPLE : 0,
				TOPPLE_RATE,
				dt,
			);
			if (!p.downed) body.current.rotation.x = p.damage * DAMAGE_SLUMP;
		}
		if (flash.current) flash.current.visible = since(p, p.hitAt) < HIT_FLASH;
		if (root.current)
			onAnchor(
				root.current
					.getWorldPosition(anchor)
					.setY(height * scale + LABEL_ABOVE_BODY),
			);
	}, FRAME_ORDER.animate);

	return (
		<group ref={root} scale={scale}>
			<group ref={body} position-y={height}>
				{kind === "player" ? (
					<>
						<mesh castShadow position-y={0.12}>
							<boxGeometry args={[0.5, 0.36, 0.42]} />
							<Flat color={shell} />
						</mesh>
						<mesh position={[0, 0.13, 0.215]}>
							<boxGeometry args={[0.38, 0.24, 0.02]} />
							<Glow color={glow} />
						</mesh>
						<mesh position={[0.15, 0.4, -0.08]}>
							<cylinderGeometry args={[0.015, 0.015, 0.25]} />
							<Flat color={trim} />
						</mesh>
						<mesh position={[-0.15, 0.4, -0.08]}>
							<cylinderGeometry args={[0.015, 0.015, 0.25]} />
							<Flat color={trim} />
						</mesh>
						<mesh castShadow position-y={-0.15}>
							<cylinderGeometry args={[0.28, 0.3, 0.16, 8]} />
							<Flat color={trim} />
						</mesh>
					</>
				) : (
					<>
						<mesh castShadow>
							<sphereGeometry
								args={[tall ? 0.3 : 0.36, 7, 5, 0, Math.PI * 2, 0, Math.PI / 2]}
							/>
							<Flat color={shell} />
						</mesh>
						<mesh castShadow position-y={-0.06}>
							<cylinderGeometry args={[0.36, 0.3, 0.12, 8]} />
							<Flat color={trim} />
						</mesh>
						<mesh position={[0, 0.12, tall ? 0.27 : 0.3]}>
							<boxGeometry args={[tall ? 0.2 : 0.16, 0.08, 0.04]} />
							<Glow color={glow} intensity={4} />
						</mesh>
						{tall && (
							<mesh position={[0, 0.32, -0.05]} rotation-x={Math.PI / 2}>
								<cylinderGeometry args={[0.05, 0.06, 0.6, 6]} />
								<Flat color={trim} />
							</mesh>
						)}
					</>
				)}
				<mesh ref={flash} visible={false} scale={1.15}>
					<sphereGeometry args={[0.4, 8, 6]} />
					<meshBasicMaterial color="#ffffff" transparent opacity={0.6} />
				</mesh>
			</group>
			{LEG_ANGLES.map((angle, i) => (
				<group
					key={angle}
					position={[
						Math.cos(angle) * 0.22,
						height - 0.1,
						Math.sin(angle) * 0.22,
					]}
					rotation-y={-angle + Math.PI / 2}
				>
					<group
						ref={(el) => {
							legs.current[i] = el;
						}}
					>
						<mesh
							castShadow
							position={[0, -height / 2 + 0.05, 0.16]}
							rotation-x={0.45}
						>
							<boxGeometry args={[0.08, height + 0.05, 0.08]} />
							<Flat
								color={kind === "pincer" && i < 2 ? PALETTE.enemyDark : trim}
							/>
						</mesh>
					</group>
				</group>
			))}
		</group>
	);
}

/** An approved model, with the stand-in shown until its file has loaded. */
export function RobotModel(
	props: RobotModelProps & { readonly approved: boolean },
) {
	if (!props.approved) return <PlaceholderRobot {...props} />;
	return (
		<Suspense fallback={<PlaceholderRobot {...props} />}>
			<GlbRobot {...props} />
		</Suspense>
	);
}

export function preloadModels(kinds: readonly RobotKind[]) {
	for (const kind of kinds) useGLTF.preload(modelUrl(kind));
}
