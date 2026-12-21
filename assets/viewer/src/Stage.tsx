import { OrbitControls, OrthographicCamera, PerspectiveCamera, useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Hologram, VANISH_TIME } from "./hologram";

export type CamMode = "orbit" | "iso" | "top" | "chase";

export interface ModelInfo {
	tris: number;
	clips: { name: string; duration: number }[];
	nodes: string[];
	size: [number, number, number];
}

export interface StageProps {
	url: string;
	/** Show only this named node of the file (kits hold many pieces). */
	piece?: string;
	clip: string | null;
	playId: number;
	loop: boolean;
	speed: number;
	cam: CamMode;
	yaw: number;
	aimTest: boolean;
	bloom: boolean;
	markers: boolean;
	/** Draw the model as a jammer's projection. */
	holo: boolean;
	/** Raised each time the vanishing effect should play. */
	vanishId: number;
	/** Holds the vanishing effect at this point, 0 to 1, for stills. */
	vanishAt: number | null;
	onInfo: (info: ModelInfo) => void;
	onClipEnd: () => void;
}

const SKY = "#f3cfa6";
const FOG = "#efc79c";
const SUN = "#ffd29c";
const SAND = "#e8c99a";
const SAND_DARK = "#d9b483";
const ISO_PITCH = THREE.MathUtils.degToRad(35);
const ISO_YAW = THREE.MathUtils.degToRad(45);
const TOP_PITCH = THREE.MathUtils.degToRad(55);

/** Pieces shown together because the game always places them together. */
const PIECE_PARTS: Record<string, string[]> = { portal: ["portal", "portal_swirl"] };

/** Stands in for the jammer's projector lens. */
const BEAM_SOURCE = new THREE.Vector3(-1, 0.75, -1);
export function BeamSource({ at }: { at: THREE.Vector3 }) {
	return (
		<mesh position={at}>
			<octahedronGeometry args={[0.05]} />
			<meshBasicMaterial color={[0.8, 1.8, 3]} toneMapped={false} />
		</mesh>
	);
}

/** Turns `model` into a hologram while `on`; update it each frame through the returned ref. */
export function useHologram(model: THREE.Object3D, on: boolean) {
	const scene = useThree((s) => s.scene);
	const ref = useRef<Hologram | null>(null);
	useLayoutEffect(() => {
		if (!on) return;
		const made = new Hologram(model);
		ref.current = made;
		scene.add(made.group);
		return () => {
			ref.current = null;
			made.dispose();
		};
	}, [model, on, scene]);
	return ref;
}

const LOOPING = new Set(["idle", "walk"]);

export function Stage(p: StageProps) {
	const { scene: src, animations } = useGLTF(p.url);
	const model = useMemo(() => {
		if (!p.piece) return src.clone(true);
		const group = new THREE.Group();
		for (const name of PIECE_PARTS[p.piece] ?? [p.piece]) {
			const node = src.getObjectByName(name);
			if (node) group.add(node.clone(true));
		}
		return group;
	}, [src, p.piece]);
	const extent = useMemo(() => {
		if (!p.piece) return { radius: 1.2, middle: 0.45 };
		const box = new THREE.Box3().setFromObject(model);
		return { radius: Math.max(1.2, box.getSize(new THREE.Vector3()).length() * 0.6), middle: (box.min.y + box.max.y) / 2 };
	}, [model, p.piece]);
	const pivot = useRef<THREE.Group>(null);
	const mixer = useMemo(() => new THREE.AnimationMixer(model), [model]);
	const aim = useMemo(() => model.getObjectByName("aim") ?? null, [model]);
	const muzzle = useMemo(() => model.getObjectByName("muzzle") ?? null, [model]);
	const target = useRef<THREE.Mesh>(null);
	const vanishing = useRef({ id: p.vanishId, since: Number.NEGATIVE_INFINITY });

	useLayoutEffect(() => {
		let tris = 0;
		const nodes: string[] = [];
		model.traverse((o) => {
			if ((o as THREE.Mesh).isMesh) {
				const m = o as THREE.Mesh;
				m.castShadow = true;
				m.receiveShadow = true;
				const g = m.geometry;
				tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
			} else if (o !== model) nodes.push(o.name);
		});
		const box = new THREE.Box3().setFromObject(model);
		const s = box.getSize(new THREE.Vector3());
		p.onInfo({
			tris,
			nodes,
			clips: animations.map((a) => ({ name: a.name, duration: a.duration })),
			size: [s.x, s.y, s.z],
		});
	}, [model, animations, p.onInfo]);
	const hologram = useHologram(model, p.holo);

	useEffect(() => {
		mixer.stopAllAction();
		const c = animations.find((a) => a.name === p.clip);
		if (!c) return;
		const a = mixer.clipAction(c);
		const loop = p.loop || LOOPING.has(c.name);
		a.reset();
		a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
		a.clampWhenFinished = true;
		a.play();
		const done = () => p.onClipEnd();
		mixer.addEventListener("finished", done);
		return () => mixer.removeEventListener("finished", done);
	}, [mixer, animations, p.clip, p.playId, p.loop, p.onClipEnd]);

	const tmp = useMemo(() => new THREE.Vector3(), []);
	useFrame((state, dt) => {
		mixer.timeScale = p.speed;
		mixer.update(dt);
		if (pivot.current) pivot.current.rotation.y = THREE.MathUtils.degToRad(p.yaw);
		const t = state.clock.elapsedTime;
		if (hologram.current) {
			const v = vanishing.current;
			if (v.id !== p.vanishId) {
				v.id = p.vanishId;
				v.since = t;
			}
			const age = t - v.since;
			const coming = 1 - (age - VANISH_TIME - 0.6) / VANISH_TIME;
			const played = age < VANISH_TIME + 0.6 ? Math.min(1, age / VANISH_TIME) : Math.max(0, coming);
			hologram.current.update(t, BEAM_SOURCE, p.vanishAt ?? played);
		}
		if (target.current) {
			target.current.position.set(Math.sin(t * 0.8) * 2.2, 0.3 + Math.sin(t * 1.3) * 0.25, 2.5 + Math.cos(t * 0.8) * 0.8);
			target.current.visible = p.aimTest;
		}
		if (aim && target.current) {
			if (p.aimTest) {
				const parent = aim.parent as THREE.Object3D;
				parent.updateWorldMatrix(true, false);
				const d = parent.worldToLocal(target.current.getWorldPosition(tmp)).sub(aim.position);
				// three: +rotation.y turns +Z toward +X; +rotation.x tips +Z downward.
				aim.rotation.set(-Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(d.x, d.z), 0, "YXZ");
			} else aim.rotation.set(0, 0, 0);
		}
	});

	const scale = extent.radius / 1.2;
	const reach = 4 * scale;
	return (
		<>
			<Cameras key={`${p.cam}/${p.piece}`} mode={p.cam} radius={extent.radius} middle={extent.middle} />
			<color attach="background" args={[SKY]} />
			{/* the iso camera sits 20 units out, so its fog band starts further away */}
			<fog key={p.cam} attach="fog" args={p.cam === "iso" ? [FOG, 24 * scale, 40 * scale] : [FOG, 8 * scale, 30 * scale]} />
			<hemisphereLight args={["#ffe3c4", "#a8744a", 1.1]} />
			<directionalLight
				color={SUN}
				intensity={2.6}
				position={[-4 * scale, 5 * scale, 3 * scale]}
				castShadow
				shadow-mapSize={[2048, 2048]}
				shadow-camera-left={-reach}
				shadow-camera-right={reach}
				shadow-camera-top={reach}
				shadow-camera-bottom={-reach}
				shadow-camera-far={20 * scale}
				shadow-bias={-0.0005}
			/>
			<Ground />
			<group ref={pivot}>
				<primitive object={model} />
			</group>
			{p.holo && <BeamSource at={BEAM_SOURCE} />}
			{p.markers && <Markers aim={aim} muzzle={muzzle} />}
			<mesh ref={target}>
				<octahedronGeometry args={[0.08]} />
				<meshBasicMaterial color="#ff3b2e" />
			</mesh>
			{p.bloom && (
				<EffectComposer>
					<Bloom mipmapBlur luminanceThreshold={1} intensity={0.9} />
				</EffectComposer>
			)}
		</>
	);
}

function Markers({ aim, muzzle }: { aim: THREE.Object3D | null; muzzle: THREE.Object3D | null }) {
	const a = useRef<THREE.Group>(null);
	const m = useRef<THREE.Group>(null);
	useFrame(() => {
		for (const [ref, node] of [
			[a, aim],
			[m, muzzle],
		] as const) {
			if (ref.current && node) {
				node.getWorldPosition(ref.current.position);
				node.getWorldQuaternion(ref.current.quaternion);
			}
		}
	});
	return (
		<>
			{aim && (
				<group ref={a}>
					<axesHelper args={[0.25]} />
				</group>
			)}
			{muzzle && (
				<group ref={m}>
					<mesh>
						<sphereGeometry args={[0.025]} />
						<meshBasicMaterial color="#ff00ff" depthTest={false} />
					</mesh>
					<mesh position={[0, 0, 0.5]} rotation={[Math.PI / 2, 0, 0]}>
						<cylinderGeometry args={[0.004, 0.004, 1]} />
						<meshBasicMaterial color="#ff00ff" />
					</mesh>
				</group>
			)}
		</>
	);
}

function Ground() {
	const tiles = useMemo(() => {
		const out: { x: number; z: number; dark: boolean }[] = [];
		for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) out.push({ x, z, dark: (x + z) % 2 !== 0 });
		return out;
	}, []);
	return (
		<group>
			{tiles.map((t) => (
				<mesh key={`${t.x},${t.z}`} position={[t.x, -0.01, t.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
					<planeGeometry args={[1, 1]} />
					<meshStandardMaterial color={t.dark ? SAND_DARK : SAND} roughness={0.95} />
				</mesh>
			))}
			<lineSegments position={[0, 0.001, 0]}>
				<edgesGeometry args={[new THREE.BoxGeometry(1, 0, 1)]} />
				<lineBasicMaterial color="#7a4a26" />
			</lineSegments>
		</group>
	);
}

function Cameras({ mode, radius, middle }: { mode: CamMode; radius: number; middle: number }) {
	const size = useThree((s) => s.size);
	const look = new THREE.Vector3(0, middle, 0);
	const k = radius / 1.2;
	const dir = (pitch: number, yaw: number) =>
		new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
	if (mode === "iso") {
		const pos = dir(ISO_PITCH, ISO_YAW).multiplyScalar(20 * k).add(look);
		return (
			<>
				<OrthographicCamera makeDefault position={pos.toArray()} zoom={Math.max(Math.min(size.width, size.height), 300) / (2 * radius)} near={0.1} far={100 * k} />
				<OrbitControls target={look} enableRotate={false} enablePan makeDefault />
			</>
		);
	}
	if (mode === "top") {
		const pos = dir(TOP_PITCH, ISO_YAW).multiplyScalar(5 * k).add(look);
		return (
			<>
				<PerspectiveCamera makeDefault position={pos.toArray()} fov={35} far={1000} />
				<OrbitControls target={look} enableRotate={false} makeDefault />
			</>
		);
	}
	if (mode === "chase") {
		return (
			<>
				<PerspectiveCamera makeDefault position={[0, 1.5 * k, -2.4 * k]} fov={50} far={1000} />
				<OrbitControls target={[0, middle + 0.15, 0.6]} enableRotate={false} makeDefault />
			</>
		);
	}
	return (
		<>
			<PerspectiveCamera makeDefault position={[1.6 * k, middle + 0.85 * k, 2.2 * k]} fov={40} far={1000} />
			<OrbitControls target={look} makeDefault />
		</>
	);
}
