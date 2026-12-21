import { OrthographicCamera, PerspectiveCamera, useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Tile } from "../../../packages/sim/src";
import { CHUNK, type Chunk, cityChunk, hidesBot, type Placement, type Tower } from "./cityLayout";
import { VANISH_TIME } from "./hologram";
import { BeamSource, type CamMode, useHologram } from "./Stage";
import { Slam } from "./slam";
import { Zone } from "./zone";

const SKY = "#cfd8d9";
const FOG = "#d3d8d5";
const SUN_OFFSET = new THREE.Vector3(-14, 22, -6);
const SWIRL_SPEED = 1.6;
const WALK_SPEED = 3.2;
const BOT_RADIUS = 0.35;
export const GHOST_OPACITY = 0.08;
const FOG_RANGE: Record<CamMode, [number, number]> = { iso: [77, 123], orbit: [46, 92], top: [26, 64], chase: [26, 64] };
/** Opacity change per second. */
const FADE_RATE = 4;
const VIEW_CHUNKS = 2;
const SHADOW_REACH = 26;
const ENEMIES: [string, number, number, number][] = [
	["enemy_pincer", 3.5, -4.5, -0.6],
	["enemy_gun", -4.5, -5.5, 0.6],
];
/** `?at=x,z` starts the bot somewhere else. */
const [START_X = 0.5, START_Z = 0.5] = (new URLSearchParams(location.search).get("at") ?? "").split(",").filter(Boolean).map(Number);
const JAMMER_AT = new THREE.Vector3(START_X - 3.8, 0, START_Z + 1);
/** The jammer's lens; without a jammer, a small light stands in for it. */
const BEAM_SOURCE = new THREE.Vector3(START_X - 3.5, 0.9, START_Z + 1);
/** Where the demo titan starts its walk, and where it stops to slam. */
const TITAN_FROM = new THREE.Vector3(START_X + 6.8, 0, START_Z - 1.7);
const TITAN_AT = new THREE.Vector3(START_X + 2.8, 0, START_Z - 0.7);
const TITAN_TURN = Math.atan2(START_X - TITAN_AT.x, START_Z - TITAN_AT.z);
const TITAN_BAYS = ["enemy_pincer", "enemy_pincer", "enemy_pincer", "enemy_pincer", "enemy_gun"];
/** The demo titan's clips and the second each one starts; it begins again at `TITAN_LOOP`. */
const TITAN_WALK = 5.15;
const TITAN_SCRIPT: [string, number][] = [["walk", 0], ["attack", 5.4], ["idle", 7.2], ["death", 7.8], ["open", 8.3]];
const TITAN_LOOP = 13;
const SLAM_AT = 5.4;
const SLAM_HIT = 0.8;
/** It shoots while it walks, each time `FIRE_LEAD` seconds after `fire` starts. */
const FIRES = [0.5, 3];
const FIRE_LEAD = 1;
const BOLT_SPEED = 6;
const RELEASE_AT = 9.35;
const LEAP_TIME = 0.45;
/** Turns the landing spots so that none is on top of the bot. */
const LEAP_TURN = 0.6;
const LEAP_RING = 2.4;
const SWARM_SIZE = 4;
const RUNNER_SPEED = 2.8;
const RUNNER_START = 8;
const RUNNER_GAP = 2;
const BITE_RANGE = 0.8;
/** Seconds from the start of a bite until the runner dies, then until it comes back. */
const BITE_TIME = 0.2;
const RETURN_TIME = 1.4;
const KEYS: Record<string, [number, number]> = {
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
};

export interface CityStats {
	tris: number;
	calls: number;
	pieces: number;
	chunks: number;
	blocked: number;
}

interface CityProps {
	url: string;
	seed: number;
	cam: CamMode;
	bloom: boolean;
	autoWalk: boolean;
	/** Opacity of a tower while the bot is behind it. */
	fade: number;
	/** A runner model to send at the bot from every side. */
	swarm: string | null;
	/** Every other runner is a hologram. */
	holo: boolean;
	/** A jammer model to stand near the bot, inside its circle. */
	jammer: string | null;
	/** A titan model that breaks open again and again beside the bot. */
	titan: string | null;
	/** The arrow keys were used, so auto-walk should stop. */
	onSteer: () => void;
	onStats: (s: CityStats) => void;
}

function meshesOf(node: THREE.Object3D) {
	const out: THREE.Mesh[] = [];
	node.traverse((o) => {
		if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
	});
	return out;
}

function trisOf(mesh: THREE.Mesh) {
	const g = mesh.geometry;
	return (g.index ? g.index.count : g.attributes.position.count) / 3;
}

/** Draws any list of kit pieces with one instanced mesh per piece and material. */
class PieceBatches {
	readonly group = new THREE.Group();
	private readonly batches = new Map<string, THREE.InstancedMesh[]>();
	private readonly dummy = new THREE.Object3D();

	constructor(
		private readonly kit: THREE.Object3D,
		private readonly shadows: boolean,
	) {}

	set(places: Placement[]) {
		const byPiece = Map.groupBy(places, (p) => p.piece);
		for (const [piece, meshes] of this.batches) {
			if (!byPiece.has(piece)) for (const m of meshes) m.count = 0;
		}
		for (const [piece, list] of byPiece) {
			for (const mesh of this.meshesFor(piece, list.length)) {
				mesh.count = list.length;
				list.forEach((p, i) => {
					this.dummy.position.set(p.x, p.y, p.z);
					this.dummy.rotation.y = p.rot;
					this.dummy.updateMatrix();
					mesh.setMatrixAt(i, this.dummy.matrix);
				});
				mesh.instanceMatrix.needsUpdate = true;
			}
		}
	}

	private meshesFor(piece: string, count: number) {
		const old = this.batches.get(piece);
		if (old && (old[0]?.instanceMatrix.count ?? 0) >= count) return old;
		for (const m of old ?? []) m.removeFromParent().dispose();
		const node = this.kit.getObjectByName(piece);
		if (!node) throw new Error(`city_kit.glb has no piece named ${piece}`);
		const flat = piece.startsWith("ground_") || piece.startsWith("slot_");
		const made = meshesOf(node).map((src) => {
			const mesh = new THREE.InstancedMesh(src.geometry, src.material, Math.ceil(count * 1.5));
			mesh.frustumCulled = false;
			mesh.castShadow = this.shadows && !flat;
			mesh.receiveShadow = true;
			return mesh;
		});
		if (made.length > 0) this.group.add(...made);
		this.batches.set(piece, made);
		return made;
	}

	stats() {
		const live = [...this.batches.values()].flat().filter((m) => m.count > 0);
		return { calls: live.length, tris: live.reduce((n, m) => n + trisOf(m) * m.count, 0) };
	}

	dispose() {
		for (const m of [...this.batches.values()].flat()) m.removeFromParent().dispose();
		this.batches.clear();
	}
}

/** One see-through tower. It has its own materials so that it can fade by itself. */
class Ghost {
	readonly group = new THREE.Group();
	private readonly materials = new Map<THREE.Material, THREE.Material>();

	constructor(kit: THREE.Object3D, parts: Placement[]) {
		for (const p of parts) {
			const part = (kit.getObjectByName(p.piece) as THREE.Object3D).clone(true);
			part.position.set(p.x, p.y, p.z);
			part.rotation.y = p.rot;
			for (const mesh of meshesOf(part)) mesh.material = this.seeThrough(mesh.material as THREE.Material);
			this.group.add(part);
		}
	}

	set opacity(value: number) {
		for (const m of this.materials.values()) m.opacity = value;
	}

	private seeThrough(material: THREE.Material) {
		let m = this.materials.get(material);
		if (!m) {
			m = material.clone();
			m.transparent = true;
			m.depthWrite = false;
			this.materials.set(material, m);
		}
		return m;
	}

	dispose() {
		this.group.removeFromParent();
		for (const m of this.materials.values()) m.dispose();
	}
}

/** Keeps the chunks around the bot and drops the rest; a dropped chunk comes back identical. */
class World {
	private chunks = new Map<string, Chunk>();
	constructor(private readonly seed: number) {}

	at(cx: number, cy: number): Chunk {
		const key = `${cx},${cy}`;
		let c = this.chunks.get(key);
		if (!c) {
			c = cityChunk(this.seed, cx, cy);
			this.chunks.set(key, c);
		}
		return c;
	}

	around(cx: number, cy: number): Chunk[] {
		const near: Chunk[] = [];
		for (let y = cy - VIEW_CHUNKS; y <= cy + VIEW_CHUNKS; y++) for (let x = cx - VIEW_CHUNKS; x <= cx + VIEW_CHUNKS; x++) near.push(this.at(x, y));
		this.chunks = new Map(near.map((c) => [`${c.cx},${c.cy}`, c]));
		return near;
	}

	/** Whether the bot's whole body fits at this spot. */
	fits(x: number, z: number) {
		for (let cz = Math.floor(z - BOT_RADIUS); cz <= Math.floor(z + BOT_RADIUS); cz++) {
			for (let cx = Math.floor(x - BOT_RADIUS); cx <= Math.floor(x + BOT_RADIUS); cx++) {
				const gap = Math.hypot(x - THREE.MathUtils.clamp(x, cx, cx + 1), z - THREE.MathUtils.clamp(z, cz, cz + 1));
				if (gap < BOT_RADIUS && !this.isOpen(cx, cz)) return false;
			}
		}
		return true;
	}

	private isOpen(x: number, z: number) {
		const cx = Math.floor(x / CHUNK);
		const cy = Math.floor(z / CHUNK);
		return this.at(cx, cy).tiles[(Math.floor(z) - cy * CHUNK) * CHUNK + Math.floor(x) - cx * CHUNK] === Tile.Floor;
	}
}

/** Endless city on the real tile rules: walk with the arrow keys, or let the bot walk itself. */
export function City({ url, seed, cam, bloom, autoWalk, fade, swarm, holo, jammer, titan, onSteer, onStats }: CityProps) {
	const { scene } = useGLTF(url);
	const bot = useRobot("player");
	const world = useMemo(() => new World(seed), [seed]);
	const fixed = useMemo(() => new PieceBatches(scene, true), [scene]);
	const towers = useMemo(() => new PieceBatches(scene, false), [scene]);
	const ghostGroup = useMemo(() => new THREE.Group(), []);
	const ghosts = useRef(new Map<string, Ghost>());
	const swirl = useMemo(() => scene.getObjectByName("portal_swirl") as THREE.Object3D, [scene]);
	const swirls = useMemo(() => Array.from({ length: (VIEW_CHUNKS * 2 + 1) ** 2 }, () => swirl.clone(true)), [swirl]);
	const swirlGroups = useRef<(THREE.Group | null)[]>([]);
	const sun = useRef<THREE.DirectionalLight>(null);
	const sunTarget = useMemo(() => new THREE.Object3D(), []);
	const shadowBlocks = useRef<THREE.InstancedMesh>(null);
	const held = useRef(new Set<string>());
	const walker = useRef({ x: START_X, z: START_Z, heading: Math.PI, dir: [0, -1] as [number, number], toTurn: CHUNK, loaded: "", near: [] as Chunk[], solid: "", fades: new Map<string, number>() });

	useEffect(
		() => () => {
			fixed.dispose();
			towers.dispose();
		},
		[fixed, towers],
	);
	useEffect(() => {
		walker.current = { ...walker.current, x: START_X, z: START_Z, toTurn: CHUNK, dir: [0, -1], loaded: "", fades: new Map() };
		const old = ghosts.current;
		return () => {
			for (const g of old.values()) g.dispose();
			old.clear();
		};
	}, [world, fixed, towers]);
	useEffect(() => {
		const down = (e: KeyboardEvent) => {
			if (!KEYS[e.key] || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
			e.preventDefault();
			held.current.add(e.key);
			onSteer();
		};
		const up = (e: KeyboardEvent) => held.current.delete(e.key);
		const blur = () => held.current.clear();
		addEventListener("keydown", down);
		addEventListener("keyup", up);
		addEventListener("blur", blur);
		return () => {
			removeEventListener("keydown", down);
			removeEventListener("keyup", up);
			removeEventListener("blur", blur);
		};
	}, [onSteer]);

	useFrame(({ camera }, frameTime) => {
		const dt = Math.min(frameTime, 0.1);
		const w = walker.current;
		const [dx, dz] = steer(w, held.current, autoWalk, cam, dt);
		const moving = dx !== 0 || dz !== 0;
		if (world.fits(w.x + dx, w.z)) w.x += dx;
		if (world.fits(w.x, w.z + dz)) w.z += dz;
		if (moving) {
			const turn = Math.atan2(dx, dz) - w.heading;
			w.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * (cam === "chase" ? 2.5 : 10));
		}
		bot.model.position.set(w.x, 0, w.z);
		bot.model.rotation.y = w.heading;
		bot.play(moving ? "walk" : "idle");
		bot.mixer.update(dt);

		const cx = Math.floor(w.x / CHUNK);
		const cy = Math.floor(w.z / CHUNK);
		const key = `${seed}/${cx},${cy}`;
		const isNew = w.loaded !== key;
		if (isNew) {
			w.loaded = key;
			w.near = world.around(cx, cy);
			fixed.set(w.near.flatMap((c) => c.fixed));
			w.near.forEach((c, i) => {
				const p = c.fixed.find((f) => f.piece === "portal") as Placement;
				swirlGroups.current[i]?.position.set(p.x, 0, p.z);
				swirlGroups.current[i]?.rotation.set(0, p.rot, 0);
			});
		}
		for (const s of swirls) s.rotation.z += dt * SWIRL_SPEED;

		const standing = w.near.flatMap((c) => c.towers);
		const fades = new Map<string, number>();
		for (const t of standing) {
			const id = towerId(t);
			const goal = hidesBot(t, bot.model.position, camera.position, cam === "iso") ? fade : 1;
			const was = w.fades.get(id) ?? goal;
			fades.set(id, was + THREE.MathUtils.clamp(goal - was, -dt * FADE_RATE, dt * FADE_RATE));
		}
		const solid = standing.filter((t) => fades.get(towerId(t)) === 1);
		const solidKey = solid.map(towerId).join();
		if (isNew || solidKey !== w.solid) {
			towers.set(solid.flatMap((t) => t.parts));
			setShadowBlocks(shadowBlocks.current, solid);
		}
		w.solid = solidKey;
		w.fades = fades;
		for (const [id, g] of ghosts.current) {
			if ((fades.get(id) ?? 1) < 1) continue;
			g.dispose();
			ghosts.current.delete(id);
		}
		for (const t of standing) {
			const id = towerId(t);
			const opacity = fades.get(id) ?? 1;
			if (opacity === 1) continue;
			let g = ghosts.current.get(id);
			if (!g) {
				g = new Ghost(scene, t.parts);
				ghosts.current.set(id, g);
				ghostGroup.add(g.group);
			}
			g.opacity = opacity;
		}

		// Moving in whole steps keeps the shadow edges from crawling.
		sunTarget.position.set(Math.round(w.x), 0, Math.round(w.z));
		sunTarget.updateMatrixWorld();
		sun.current?.position.copy(sunTarget.position).add(SUN_OFFSET);

		if (isNew) {
			const a = fixed.stats();
			const b = towers.stats();
			const swirlMeshes = meshesOf(swirl);
			const ghostMeshes = meshesOf(ghostGroup);
			const blocked = w.near.reduce((n, c) => n + c.tiles.reduce((m, t) => m + (t === Tile.Floor ? 0 : 1), 0), 0);
			onStats({
				tris: a.tris + b.tris + ghostMeshes.reduce((n, m) => n + trisOf(m), 0) + swirlMeshes.reduce((n, m) => n + trisOf(m), 0) * w.near.length,
				calls: a.calls + b.calls + ghostMeshes.length + swirlMeshes.length * w.near.length,
				pieces: w.near.reduce((n, c) => n + c.fixed.length + c.towers.reduce((m, t) => m + t.parts.length, 0), 0),
				chunks: w.near.length,
				blocked: blocked / (w.near.length * CHUNK * CHUNK),
			});
		}
	});

	return (
		<>
			<FollowCamera key={cam} mode={cam} walker={walker} />
			<color attach="background" args={[SKY]} />
			<fog key={`fog-${cam}`} attach="fog" args={[FOG, ...FOG_RANGE[cam]]} />
			<hemisphereLight args={["#e8eaea", "#93908a", 1.8]} />
			<primitive object={sunTarget} />
			<directionalLight
				ref={sun}
				color="#ffeacd"
				intensity={2.9}
				target={sunTarget}
				castShadow
				shadow-mapSize={[4096, 4096]}
				shadow-bias={-0.0004}
				shadow-normalBias={0.04}
				shadow-camera-left={-SHADOW_REACH}
				shadow-camera-right={SHADOW_REACH}
				shadow-camera-top={SHADOW_REACH}
				shadow-camera-bottom={-SHADOW_REACH}
				shadow-camera-far={80}
			/>
			<primitive object={fixed.group} />
			<primitive object={towers.group} />
			<primitive object={ghostGroup} />
			{/* Towers would shade the whole street, so a low invisible block casts for each one. */}
			<instancedMesh ref={shadowBlocks} args={[undefined, undefined, 64]} castShadow frustumCulled={false}>
				<boxGeometry />
				<meshBasicMaterial colorWrite={false} depthWrite={false} />
			</instancedMesh>
			{swirls.map((s, i) => (
				<group
					key={s.uuid}
					ref={(g) => {
						swirlGroups.current[i] = g;
					}}
				>
					<primitive object={s} />
				</group>
			))}
			<primitive object={bot.model} />
			{ENEMIES.map(([name, x, z, rot]) => (
				<Enemy key={name} name={name} x={x} z={z} rot={rot} />
			))}
			{titan && <Titan key={titan} name={titan} walker={walker} />}
			{swarm && Array.from({ length: SWARM_SIZE }, (_, i) => <Runner key={`${swarm}/${i}/${holo}`} name={swarm} index={i} walker={walker} holo={holo && i % 2 === 1} />)}
			{jammer && <Jammer key={jammer} name={jammer} walker={walker} />}
			{swarm && holo && !jammer && <BeamSource at={BEAM_SOURCE} />}
			{bloom && (
				<EffectComposer>
					<Bloom mipmapBlur luminanceThreshold={1} intensity={0.9} />
				</EffectComposer>
			)}
		</>
	);
}

const towerId = (t: Tower) => `${t.x},${t.z}`;
const SHADOW_HEIGHT = 2.4;
function setShadowBlocks(mesh: THREE.InstancedMesh | null, towers: Tower[]) {
	if (!mesh) return;
	const at = new THREE.Matrix4();
	towers.forEach((t, i) => {
		mesh.setMatrixAt(i, at.makeScale(t.w - 1, SHADOW_HEIGHT, t.h - 1).setPosition(t.x, SHADOW_HEIGHT / 2, t.z));
	});
	mesh.count = towers.length;
	mesh.instanceMatrix.needsUpdate = true;
}

interface Walker {
	heading: number;
	dir: [number, number];
	toTurn: number;
}

/** This frame's step. Auto-walk follows the middle of the roads and turns at crossroads. */
function steer(w: Walker, held: Set<string>, autoWalk: boolean, cam: CamMode, dt: number): [number, number] {
	let kx = 0;
	let kz = 0;
	for (const k of held) {
		kx += KEYS[k]?.[0] ?? 0;
		kz += KEYS[k]?.[1] ?? 0;
	}
	const step = WALK_SPEED * dt;
	if (kx === 0 && kz === 0) {
		if (!autoWalk || held.size > 0) return [0, 0];
		const d = Math.min(step, w.toTurn);
		const move: [number, number] = [w.dir[0] * d, w.dir[1] * d];
		w.toTurn -= d;
		if (w.toTurn <= 1e-6) {
			w.toTurn = CHUNK;
			w.dir = w.dir[0] === 0 ? [1, 0] : [0, -1];
		}
		return move;
	}
	// "Up" is away from the camera.
	const turn = cam === "iso" || cam === "orbit" ? Math.PI / 4 : cam === "chase" ? w.heading - Math.PI : 0;
	const len = Math.hypot(kx, kz) / step;
	return [(kx * Math.cos(turn) + kz * Math.sin(turn)) / len, (kz * Math.cos(turn) - kx * Math.sin(turn)) / len];
}

function useRobot(name: string) {
	const { scene, animations } = useGLTF(`/models/${name}.glb`);
	return useMemo(() => {
		const model = scene.clone(true);
		model.traverse((o) => {
			o.castShadow = true;
			o.receiveShadow = true;
		});
		const mixer = new THREE.AnimationMixer(model);
		let current: THREE.AnimationAction | null = null;
		const play = (clip: string, once = false) => {
			const next = mixer.clipAction(animations.find((a) => a.name === clip) as THREE.AnimationClip);
			if (next === current) return;
			const fade = once ? 0.03 : 0.15;
			next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Number.POSITIVE_INFINITY);
			next.clampWhenFinished = once;
			next.reset().fadeIn(fade).play();
			current?.fadeOut(fade);
			current = next;
		};
		/** Plays a clip that only moves its own nodes on top of the current one. */
		const layer = (clip: string) => {
			const action = mixer.clipAction(animations.find((a) => a.name === clip) as THREE.AnimationClip);
			action.setLoop(THREE.LoopOnce, 1).reset().play();
		};
		return { model, mixer, play, layer };
	}, [scene, animations]);
}

function Enemy({ name, x, z, rot }: { name: string; x: number; z: number; rot: number }) {
	const { model, mixer, play } = useRobot(name);
	useFrame((_, dt) => {
		play("idle");
		mixer.update(dt);
	});
	return <primitive object={model} position={[x, 0, z]} rotation-y={rot} />;
}

/** Faces the bot in the middle of its circle, and moves the beam source to its lens. */
function Jammer({ name, walker }: { name: string; walker: React.RefObject<{ x: number; z: number }> }) {
	const { model, mixer, play } = useRobot(name);
	const lens = useMemo(() => model.getObjectByName("lens"), [model]);
	const group = useRef<THREE.Group>(null);
	const circle = useRef<Zone | null>(null);
	useLayoutEffect(() => {
		const made = new Zone();
		circle.current = made;
		group.current?.add(made.mesh);
		return () => {
			circle.current = null;
			made.dispose();
		};
	}, []);
	useFrame(({ clock }, dt) => {
		play("idle");
		mixer.update(dt);
		model.rotation.y = Math.atan2(walker.current.x - JAMMER_AT.x, walker.current.z - JAMMER_AT.z);
		lens?.getWorldPosition(BEAM_SOURCE);
		circle.current?.update(clock.elapsedTime);
	});
	return (
		<group ref={group} position={JAMMER_AT}>
			<primitive object={model} />
		</group>
	);
}

/** Slams, shoots, dies, breaks open, and its passengers become the real enemies and leap out around it. */
function Titan({ name, walker }: { name: string; walker: React.RefObject<{ x: number; z: number }> }) {
	const titan = useRobot(name);
	const pincers = [useRobot("enemy_pincer"), useRobot("enemy_pincer"), useRobot("enemy_pincer"), useRobot("enemy_pincer")];
	const released = [...pincers, useRobot("enemy_gun")];
	const bays = useMemo(() => TITAN_BAYS.map((_, i) => titan.model.getObjectByName(`bay${i + 1}`) as THREE.Object3D), [titan]);
	const [aim, eye, muzzle] = useMemo(() => ["aim", "eye", "muzzle"].map((n) => titan.model.getObjectByName(n) as THREE.Object3D), [titan]);
	const from = useMemo(() => TITAN_BAYS.map(() => new THREE.Vector3()), []);
	const shot = useMemo(() => ({ from: new THREE.Vector3(), way: new THREE.Vector3(), at: new THREE.Vector3() }), []);
	const beam = useMemo(() => new THREE.BoxGeometry(0.02, 0.02, 1).translate(0, 0, 0.5), []);
	const start = useRef<number | null>(null);
	const group = useRef<THREE.Group>(null);
	const fired = useRef(Number.POSITIVE_INFINITY);
	const slam = useRef<Slam | null>(null);
	const laser = useRef<THREE.Mesh>(null);
	const bolt = useRef<THREE.Mesh>(null);
	useLayoutEffect(() => {
		const made = new Slam();
		slam.current = made;
		group.current?.add(made.mesh);
		return () => {
			slam.current = null;
			made.dispose();
		};
	}, []);
	useFrame(({ clock }, dt) => {
		start.current ??= clock.elapsedTime;
		const t = (clock.elapsedTime - start.current) % TITAN_LOOP;
		const out = t - RELEASE_AT;
		const clip = TITAN_SCRIPT.findLast(([, at]) => at <= t)?.[0] ?? "idle";
		titan.play(clip, clip !== "idle" && clip !== "walk");
		group.current?.position.lerpVectors(TITAN_FROM, TITAN_AT, Math.min(1, t / TITAN_WALK));
		const firing = FIRES.findLast((at) => at <= t) ?? Number.POSITIVE_INFINITY;
		const shotAge = t - firing - FIRE_LEAD;
		if (fired.current !== firing) {
			fired.current = firing;
			if (Number.isFinite(firing)) titan.layer("fire");
		}
		titan.mixer.update(dt);
		slam.current?.update(t - SLAM_AT, SLAM_HIT);

		const target = shot.at.set(walker.current.x, 0.35, walker.current.z);
		if (t < SLAM_AT) {
			aim.parent?.updateWorldMatrix(true, false);
			const d = (aim.parent as THREE.Object3D).worldToLocal(target.clone()).sub(aim.position);
			aim.rotation.set(-Math.atan2(d.y, Math.hypot(d.x, d.z)), Math.atan2(d.x, d.z), 0, "YXZ");
		}
		if (!(shotAge >= 0)) {
			muzzle.getWorldPosition(shot.from);
			shot.way.subVectors(target, shot.from);
		}
		if (laser.current) {
			const at = eye.getWorldPosition(laser.current.position);
			laser.current.visible = shotAge > -0.8 && shotAge < 0;
			laser.current.scale.z = at.distanceTo(target);
			laser.current.lookAt(target);
		}
		if (bolt.current) {
			const flown = (shotAge * BOLT_SPEED) / shot.way.length();
			bolt.current.visible = flown >= 0 && flown < 1;
			bolt.current.position.copy(shot.from).addScaledVector(shot.way, flown);
		}
		released.forEach((r, i) => {
			const bay = bays[i];
			const at = from[i];
			bay.visible = out < 0;
			r.model.visible = out >= 0;
			if (out < 0) {
				bay.getWorldPosition(at);
				return;
			}
			const leap = Math.min(1, out / LEAP_TIME);
			const angle = LEAP_TURN + (i === 4 ? TITAN_TURN + Math.PI * 0.75 : Math.atan2(at.x - TITAN_AT.x, at.z - TITAN_AT.z));
			const x = TITAN_AT.x + Math.sin(angle) * LEAP_RING;
			const z = TITAN_AT.z + Math.cos(angle) * LEAP_RING;
			r.model.position.set(THREE.MathUtils.lerp(at.x, x, leap), at.y * (1 - leap) + Math.sin(leap * Math.PI) * 0.7, THREE.MathUtils.lerp(at.z, z, leap));
			r.model.rotation.y = angle;
			r.play("idle");
			r.mixer.update(dt);
		});
	});
	return (
		<>
			<group ref={group} rotation-y={TITAN_TURN}>
				<primitive object={titan.model} />
			</group>
			<mesh ref={laser} geometry={beam}>
				<meshBasicMaterial color={[3, 0.3, 0.2]} toneMapped={false} />
			</mesh>
			<mesh ref={bolt}>
				<sphereGeometry args={[0.1, 10, 8]} />
				<meshBasicMaterial color={[3, 0.5, 0.3]} toneMapped={false} />
			</mesh>
			{released.map((r) => (
				<primitive key={r.model.uuid} object={r.model} />
			))}
		</>
	);
}

/** Runs at the bot, bites, dies and comes back from another side. It ignores walls. */
function Runner({ name, index, walker, holo }: { name: string; index: number; holo: boolean; walker: React.RefObject<{ x: number; z: number }> }) {
	const { model, mixer, play } = useRobot(name);
	const state = useRef({ angle: (index / SWARM_SIZE) * Math.PI * 2 + 0.4, bitAt: 0, placed: false, bornAt: 0 });
	const hologram = useHologram(model, holo);
	useFrame(({ clock }, frameTime) => {
		const dt = Math.min(frameTime, 0.1);
		const s = state.current;
		const bot = walker.current;
		const start = (distance: number) => {
			model.position.set(bot.x + Math.sin(s.angle) * distance, 0, bot.z + Math.cos(s.angle) * distance);
			s.bitAt = 0;
			s.bornAt = clock.elapsedTime;
			s.placed = true;
		};
		if (!s.placed) start(RUNNER_START + index * RUNNER_GAP);
		const dx = bot.x - model.position.x;
		const dz = bot.z - model.position.z;
		const gap = Math.hypot(dx, dz);
		if (s.bitAt > 0) {
			const age = clock.elapsedTime - s.bitAt;
			if (!holo) play(age < BITE_TIME ? "attack" : "death", true);
			if (age > RETURN_TIME) {
				s.angle += 2.1;
				start(RUNNER_START);
			}
		} else if (gap < BITE_RANGE) s.bitAt = clock.elapsedTime;
		else {
			play("walk");
			model.rotation.y = Math.atan2(dx, dz);
			model.position.x += (dx / gap) * RUNNER_SPEED * dt;
			model.position.z += (dz / gap) * RUNNER_SPEED * dt;
		}
		mixer.update(dt);
		const now = clock.elapsedTime;
		const gone = s.bitAt > 0 ? (now - s.bitAt) / VANISH_TIME : 1 - (now - s.bornAt) / VANISH_TIME;
		hologram.current?.update(now, BEAM_SOURCE, THREE.MathUtils.clamp(gone, 0, 1));
	});
	return <primitive object={model} />;
}

/** The client's camera angles, following the bot. Orbit is a wide overview. */
function FollowCamera({ mode, walker }: { mode: CamMode; walker: React.RefObject<{ x: number; z: number; heading: number }> }) {
	const height = useThree((s) => s.size.height);
	const camera = useRef<THREE.OrthographicCamera & THREE.PerspectiveCamera>(null);
	const follow = () => {
		const { x, z, heading } = walker.current;
		const c = camera.current;
		if (!c) return;
		const fx = Math.sin(heading);
		const fz = Math.cos(heading);
		// Far enough back that the near plane never cuts a tower.
		if (mode === "iso") c.position.set(x + 35, 35, z + 35);
		else if (mode === "top") c.position.set(x, 13.9, z + 9.75);
		else if (mode === "chase") c.position.set(x - fx * 5.5, 3.6, z - fz * 5.5);
		else c.position.set(x + 24, 26, z + 24);
		c.lookAt(mode === "chase" ? x + fx * 3 : x, 0, mode === "chase" ? z + fz * 3 : z);
	};
	// Placed before the first frame, because City tests sightlines from it.
	useLayoutEffect(follow, []);
	useFrame(follow);
	if (mode === "iso") return <OrthographicCamera ref={camera} makeDefault zoom={Math.max(height, 300) / 15} near={0.1} far={400} />;
	return <PerspectiveCamera ref={camera} makeDefault fov={mode === "chase" ? 60 : 45} near={0.1} far={400} />;
}
