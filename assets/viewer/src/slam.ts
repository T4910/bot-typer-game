import * as THREE from "three";

/** Tiles from the titan's middle that its slam reaches. */
export const SLAM_RADIUS = 3;
/** Seconds the shockwave takes to fade after the slam. */
export const SHOCK_TIME = 0.5;

const LIFT = 0.035;

const VERTEX = /* glsl */ `
	varying vec2 vAt;
	void main() {
		vAt = position.xz;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

const FRAGMENT = /* glsl */ `
	uniform float uWindup;
	uniform float uShock;
	varying vec2 vAt;
	void main() {
		float r = length(vAt) / ${SLAM_RADIUS.toFixed(1)};
		float soft = fwidth(r);
		if (r > 1.0) discard;
		float rim = smoothstep(0.965 - soft, 0.965, r);
		float filled = 1.0 - smoothstep(uWindup - soft, uWindup, r);
		float warning = uShock < 0.0 ? max(rim * 0.8, filled * 0.26) * smoothstep(0.0, 0.15, uWindup) : 0.0;
		float front = 1.0 - pow(1.0 - max(uShock, 0.0), 3.0);
		float wave = uShock < 0.0 ? 0.0 : smoothstep(front - 0.35, front, r) * step(r, front) * (1.0 - uShock);
		vec3 color = uShock < 0.0 ? vec3(1.0, 0.06, 0.03) : vec3(1.0, 0.85, 0.65);
		gl_FragColor = vec4(color, max(warning, wave * 0.9));
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
	}
`;

/** Warns where the titan's slam will land, then plays its shockwave. Put `mesh` at the titan's feet. */
export class Slam {
	readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

	constructor() {
		this.mesh = new THREE.Mesh(
			new THREE.PlaneGeometry(SLAM_RADIUS * 2, SLAM_RADIUS * 2).rotateX(-Math.PI / 2).translate(0, LIFT, 0),
			new THREE.ShaderMaterial({
				vertexShader: VERTEX,
				fragmentShader: FRAGMENT,
				uniforms: { uWindup: { value: 0 }, uShock: { value: -1 } },
				transparent: true,
				depthWrite: false,
			}),
		);
		this.mesh.visible = false;
	}

	/** `age` is seconds since `attack` started and `hitAt` is when it lands. */
	update(age: number, hitAt: number) {
		const { uWindup, uShock } = this.mesh.material.uniforms;
		this.mesh.visible = age >= 0 && age < hitAt + SHOCK_TIME;
		uWindup.value = Math.min(1, age / hitAt);
		uShock.value = age < hitAt ? -1 : (age - hitAt) / SHOCK_TIME;
	}

	dispose() {
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}
}
