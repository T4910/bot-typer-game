import * as THREE from "three";

/** Tiles from the jammer to the edge of its no-reset circle. */
export const ZONE_RADIUS = 15;
export type ZoneLook = "sweep" | "grid";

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
	uniform float uGrid;
	varying vec2 vAt;
	varying vec2 vWorld;
	#include <fog_pars_fragment>
	float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
	float line(float d, float width) { float w = fwidth(d); return 1.0 - smoothstep(width, width + w, abs(d)); }
	void main() {
		float r = length(vAt);
		float radius = ${ZONE_RADIUS.toFixed(1)};
		if (r > radius) discard;
		float turn = atan(vAt.y, vAt.x) / 6.2831853 + 0.5;
		float rim = line(r - radius + 0.06, 0.045);

		float behind = fract(turn - uTime * 0.16);
		float sweep = pow(behind, 5.0) * 0.3;
		float dashes = line(r - radius + 0.32, 0.05) * step(0.4, fract(turn * ${(ZONE_RADIUS * 10).toFixed(1)} + uTime * 0.6));
		float ripple = line(fract(r * 0.5 - uTime * 0.25) - 0.5, 0.012) * 0.28;
		float sweepLook = 0.13 + sweep + max(dashes * 0.7, ripple);

		vec2 cell = floor(vWorld);
		vec2 inCell = abs(fract(vWorld) - 0.5);
		float border = smoothstep(0.43, 0.445, max(inCell.x, inCell.y)) * (1.0 - smoothstep(0.465, 0.48, max(inCell.x, inCell.y)));
		float beat = uTime * 0.7 + hash(cell) * 7.0;
		float lit = step(0.72, hash(cell + floor(beat))) * sin(fract(beat) * 3.14159);
		float gridLook = 0.11 + border * 0.42 + lit * 0.3;

		float alpha = max(rim * 0.95, mix(sweepLook, gridLook, uGrid));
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

	constructor(look: ZoneLook) {
		const geometry = new THREE.PlaneGeometry(ZONE_RADIUS * 2, ZONE_RADIUS * 2).rotateX(-Math.PI / 2).translate(0, LIFT, 0);
		const material = new THREE.ShaderMaterial({
			vertexShader: VERTEX,
			fragmentShader: FRAGMENT,
			uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 }, uGrid: { value: look === "grid" ? 1 : 0 } },
			transparent: true,
			depthWrite: false,
			fog: true,
		});
		this.mesh = new THREE.Mesh(geometry, material);
	}

	update(seconds: number) {
		this.mesh.material.uniforms.uTime.value = seconds;
	}

	dispose() {
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}
}
