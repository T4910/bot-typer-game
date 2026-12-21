import { CONFIG } from "@bot-typer/sim";
import * as THREE from "three";

const { zone: ZONE_RADIUS } = CONFIG.enemy.jammer;

/** Above the city's road paint. */
const LIFT = 0.03;

const VERTEX = /* glsl */ `
	varying vec2 vAt;
	varying vec2 vWorld;
	#include <fog_pars_vertex>
	void main() {
		vAt = position.xz;
		vec4 world = modelMatrix * vec4(position, 1.0);
		vWorld = world.xz;
		vec4 mvPosition = viewMatrix * world;
		gl_Position = projectionMatrix * mvPosition;
		#include <fog_vertex>
	}
`;

const FRAGMENT = /* glsl */ `
	uniform float uTime;
	varying vec2 vAt;
	varying vec2 vWorld;
	#include <fog_pars_fragment>
	float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
	float line(float d, float width) { float w = fwidth(d); return 1.0 - smoothstep(width, width + w, abs(d)); }
	void main() {
		float r = length(vAt);
		float radius = ${ZONE_RADIUS.toFixed(1)};
		if (r > radius) discard;
		float rim = line(r - radius + 0.06, 0.045);

		vec2 cell = floor(vWorld);
		vec2 inCell = abs(fract(vWorld) - 0.5);
		float border = smoothstep(0.43, 0.445, max(inCell.x, inCell.y)) * (1.0 - smoothstep(0.465, 0.48, max(inCell.x, inCell.y)));
		float beat = uTime * 0.7 + hash(cell) * 7.0;
		float lit = step(0.72, hash(cell + floor(beat))) * sin(fract(beat) * 3.14159);
		float tiles = 0.07 + border * 0.2 + lit * 0.17;

		float alpha = max(rim * 0.95, tiles);
		vec3 color = mix(vec3(0.03, 0.22, 0.95), vec3(0.35, 0.75, 1.5), rim);
		gl_FragColor = vec4(color, alpha);
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		#include <fog_fragment>
	}
`;

/** The jammer's circle on the ground. Put `mesh` at its feet and call `update` each frame. */
export class Zone {
	readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
	private readonly time = { value: 0 };

	constructor() {
		const geometry = new THREE.PlaneGeometry(ZONE_RADIUS * 2, ZONE_RADIUS * 2)
			.rotateX(-Math.PI / 2)
			.translate(0, LIFT, 0);
		const material = new THREE.ShaderMaterial({
			vertexShader: VERTEX,
			fragmentShader: FRAGMENT,
			uniforms: {
				...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
				uTime: this.time,
			},
			transparent: true,
			depthWrite: false,
			fog: true,
		});
		this.mesh = new THREE.Mesh(geometry, material);
	}

	update(seconds: number) {
		this.time.value = seconds;
	}

	dispose() {
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}
}
