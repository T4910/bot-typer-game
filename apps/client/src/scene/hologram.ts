import * as THREE from "three";

/** Seconds the vanishing effect takes. Play it backwards to make a hologram appear. */
export const VANISH_TIME = 0.5;
export const HOLOGRAM_BLUE = new THREE.Color("#4aa8ff");

const BITS = 36;
const BODY_HEIGHT = 0.5;
const BODY_MIDDLE = 0.22;
const BODY_WIDTH = 0.42;
const BEAM_RADIUS = 0.005;
/** Seconds between flickers, and how long each one lasts. */
const FLICKER_EVERY = 3;
const FLICKER_TIME = 0.3;
/** How bright the beam stays between flickers, from 0 to 1. */
const BEAM_REST = 0.12;
/** Towards the sun, as in the game's lighting, so the unlit shader shades like the real robot. */
const SUN = "normalize(vec3(-14.0, 22.0, -6.0))";
const UP = new THREE.Vector3(0, 1, 0);

const HASH = /* glsl */ `
	float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

const BODY_VERTEX = /* glsl */ `
	uniform float uTime;
	uniform float uVanish;
	uniform float uFlicker;
	varying vec2 vUv;
	varying vec3 vWorld;
	varying vec3 vNormalView;
	varying vec3 vNormalWorld;
	varying vec3 vToEye;
	#include <fog_pars_vertex>
	${HASH}
	void main() {
		vUv = uv;
		vec4 world = modelMatrix * vec4(position, 1.0);
		vWorld = world.xyz;
		float slice = floor(world.y * 28.0);
		float tick = floor(uTime * 14.0);
		float glitch = step(0.9, hash(vec2(slice, tick))) * 0.04 * uFlicker;
		float tear = (hash(vec2(slice, 3.0)) - 0.5) * 0.7 * uVanish * uVanish;
		vec4 mvPosition = viewMatrix * world;
		mvPosition.x += glitch + tear;
		vNormalView = normalMatrix * normal;
		vNormalWorld = mat3(modelMatrix) * normal;
		vToEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : -mvPosition.xyz;
		gl_Position = projectionMatrix * mvPosition;
		#include <fog_vertex>
	}
`;

const BODY_FRAGMENT = /* glsl */ `
	uniform sampler2D uMap;
	uniform vec3 uColor;
	uniform float uTime;
	uniform float uVanish;
	uniform float uFloor;
	uniform float uFlicker;
	uniform bool uGlow;
	varying vec2 vUv;
	varying vec3 vWorld;
	varying vec3 vNormalView;
	varying vec3 vNormalWorld;
	varying vec3 vToEye;
	#include <common>
	#include <fog_pars_fragment>
	${HASH}
	void main() {
		float height = clamp((vWorld.y - uFloor) / ${BODY_HEIGHT.toFixed(2)}, 0.0, 1.0);
		float block = hash(floor(vWorld.xy * 45.0) + floor(vWorld.z * 45.0) * 17.0);
		float left = height * 0.55 + block * 0.45 - uVanish * 1.05;
		if (left < 0.0) discard;

		vec3 paint = texture2D(uMap, vUv).rgb;
		vec3 facing = normalize(vNormalWorld);
		float shade = 0.42 + 0.14 * facing.y + 0.75 * max(dot(facing, ${SUN}), 0.0);
		float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vToEye))), 2.0);
		float scan = 1.0 - mix(0.03, 0.35, uFlicker) * step(0.5, fract(vWorld.y * 26.0 - uTime * 1.6));
		float burning = (1.0 - smoothstep(0.0, 0.14, left)) * step(0.001, uVanish);

		vec3 color = uGlow ? paint * 2.4 : paint * shade + uColor * (rim * 0.06 + uFlicker * 0.14);
		color += uColor * burning * 3.0;
		float alpha = mix(1.0, 0.8, uFlicker) * scan;
		gl_FragColor = vec4(color, clamp(alpha + burning, 0.0, 1.0));
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		#include <fog_fragment>
	}
`;

const BEAM_VERTEX = /* glsl */ `
	varying float vAlong;
	void main() {
		vAlong = uv.y;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

/** `vAlong` is 0 at the lens and 1 at the hologram. */
const BEAM_FRAGMENT = /* glsl */ `
	uniform vec3 uColor;
	uniform float uTime;
	uniform float uVanish;
	uniform float uFlicker;
	varying float vAlong;
	void main() {
		if (vAlong > 1.0 - smoothstep(0.45, 1.0, uVanish)) discard;
		float pulse = 0.7 + 0.3 * sin(vAlong * 30.0 - uTime * 14.0);
		gl_FragColor = vec4(uColor * pulse * 0.5 * mix(${BEAM_REST}, 1.0, uFlicker), 1.0);
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
	}
`;

const smooth = THREE.MathUtils.smoothstep;
const random = (i: number, salt: number) => {
	const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
	return v - Math.floor(v);
};

/** 1 while a flicker is lit, 0 between them; each flicker stutters a few times. */
function flickerAt(seconds: number) {
	if (seconds % FLICKER_EVERY > FLICKER_TIME) return 0;
	return random(Math.floor(seconds * 22), 5) > 0.35 ? 1 : 0;
}

/**
 * Redraws `model` as a projection and adds the light beam that makes it. Put `group` in the scene
 * at the world origin, and call `update` after the model has been moved and its clips stepped.
 */
export class Hologram {
	readonly group = new THREE.Group();
	private readonly time = { value: 0 };
	private readonly vanish = { value: 0 };
	private readonly floor = { value: 0 };
	private readonly flicker = { value: 0 };
	/** Keeps several holograms from flickering together. */
	private readonly phase = Math.random() * FLICKER_EVERY;
	private readonly owned: { dispose(): void }[] = [];
	private readonly restore: (() => void)[] = [];
	private readonly beam: THREE.Mesh;
	private readonly bits: THREE.InstancedMesh;
	private readonly body = new THREE.Vector3();
	private readonly along = new THREE.Vector3();
	private readonly dummy = new THREE.Object3D();

	constructor(private readonly model: THREE.Object3D) {
		const meshes: THREE.Mesh[] = [];
		model.traverse((o) => {
			if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
		});
		const looks = new Map<
			THREE.Material,
			[depth: THREE.Material, color: THREE.Material]
		>();
		for (const mesh of meshes) {
			const source = mesh.material as THREE.MeshStandardMaterial;
			const look = looks.get(source) ?? this.look(source);
			looks.set(source, look);
			// Drawn first without colour, so the far side of the body never shows through the near side.
			const depth = new THREE.Mesh(mesh.geometry, look[0]);
			depth.renderOrder = 1;
			mesh.add(depth);
			const { castShadow, receiveShadow } = mesh;
			this.restore.push(() => {
				depth.removeFromParent();
				Object.assign(mesh, {
					material: source,
					renderOrder: 0,
					castShadow,
					receiveShadow,
				});
			});
			mesh.material = look[1];
			mesh.renderOrder = 2;
			mesh.castShadow = false;
			mesh.receiveShadow = false;
		}
		this.beam = this.makeBeam();
		this.bits = this.makeBits();
		this.group.add(this.beam, this.bits);
	}

	/** `vanish` runs from 0 (whole) to 1 (gone); `lens` is the world position the beam starts from. */
	update(seconds: number, lens: THREE.Vector3, vanish: number) {
		this.time.value = seconds;
		this.vanish.value = vanish;
		this.flicker.value = vanish > 0 ? 1 : flickerAt(seconds + this.phase);
		this.model.visible = vanish < 1;
		this.group.visible = vanish < 1;
		this.model.updateWorldMatrix(true, false);
		this.model.getWorldPosition(this.body);
		this.floor.value = this.body.y;
		this.body.y += BODY_MIDDLE;
		this.along.subVectors(this.body, lens);
		const length = this.along.length();
		this.beam.position.copy(lens);
		this.beam.quaternion.setFromUnitVectors(UP, this.along.normalize());
		this.beam.scale.set(1, length, 1);
		this.placeBits(lens, vanish);
	}

	/** Gives the model its own look back. */
	dispose() {
		for (const undo of this.restore) undo();
		this.model.visible = true;
		this.group.removeFromParent();
		this.bits.dispose();
		for (const o of this.owned) o.dispose();
	}

	private look(
		source: THREE.MeshStandardMaterial,
	): [THREE.Material, THREE.Material] {
		const color = new THREE.ShaderMaterial({
			vertexShader: BODY_VERTEX,
			fragmentShader: BODY_FRAGMENT,
			uniforms: {
				...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
				uColor: { value: HOLOGRAM_BLUE },
				uGlow: { value: source.name === "Glow" },
			},
			transparent: true,
			fog: true,
		});
		const depth = color.clone();
		depth.colorWrite = false;
		for (const m of [color, depth]) {
			m.uniforms.uMap = { value: source.map };
			m.uniforms.uTime = this.time;
			m.uniforms.uVanish = this.vanish;
			m.uniforms.uFloor = this.floor;
			m.uniforms.uFlicker = this.flicker;
		}
		this.owned.push(color, depth);
		return [depth, color];
	}

	private makeBeam() {
		const geometry = new THREE.CylinderGeometry(
			BEAM_RADIUS,
			BEAM_RADIUS,
			1,
			5,
			1,
			true,
		).translate(0, 0.5, 0);
		const material = new THREE.ShaderMaterial({
			vertexShader: BEAM_VERTEX,
			fragmentShader: BEAM_FRAGMENT,
			uniforms: { uColor: { value: HOLOGRAM_BLUE } },
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			side: THREE.DoubleSide,
		});
		material.uniforms.uTime = this.time;
		material.uniforms.uVanish = this.vanish;
		material.uniforms.uFlicker = this.flicker;
		this.owned.push(geometry, material);
		const mesh = new THREE.Mesh(geometry, material);
		mesh.renderOrder = 3;
		mesh.frustumCulled = false;
		return mesh;
	}

	private makeBits() {
		const geometry = new THREE.BoxGeometry(1, 1, 1);
		const material = new THREE.MeshBasicMaterial({
			color: HOLOGRAM_BLUE.clone().multiplyScalar(2.2),
			toneMapped: false,
		});
		this.owned.push(geometry, material);
		const bits = new THREE.InstancedMesh(geometry, material, BITS);
		bits.frustumCulled = false;
		return bits;
	}

	/** Cubes shed from the feet up, then drawn back along the beam. */
	private placeBits(lens: THREE.Vector3, vanish: number) {
		this.bits.visible = vanish > 0;
		if (vanish === 0) return;
		for (let i = 0; i < BITS; i++) {
			const height = random(i, 1);
			const age = THREE.MathUtils.clamp((vanish - height * 0.45) / 0.55, 0, 1);
			const drift = 1 + age * 0.9;
			this.dummy.position.set(
				this.body.x + (random(i, 2) - 0.5) * BODY_WIDTH * drift,
				this.body.y - BODY_MIDDLE + height * BODY_HEIGHT * 0.9 + age * 0.3,
				this.body.z + (random(i, 3) - 0.5) * BODY_WIDTH * drift,
			);
			this.dummy.position.lerp(lens, age * age * age * 0.45);
			this.dummy.scale.setScalar(
				(0.012 + random(i, 4) * 0.02) *
					smooth(age, 0, 0.15) *
					(1 - smooth(age, 0.5, 1)),
			);
			this.dummy.updateMatrix();
			this.bits.setMatrixAt(i, this.dummy.matrix);
		}
		this.bits.instanceMatrix.needsUpdate = true;
	}
}
