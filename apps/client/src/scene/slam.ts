import { CONFIG } from "@bot-typer/sim";
import * as THREE from "three";

const { radius, hitReach, windup: HIT_AT } = CONFIG.enemy.titan;
/** Tiles from the titan's middle to the middle of the furthest player its slam hits. */
const SLAM_RADIUS = radius + hitReach + CONFIG.player.radius;
/** Seconds the shockwave takes to fade after the slam. */
const SHOCK_TIME = 0.5;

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

	private readonly windup = { value: 0 };
	private readonly shock = { value: -1 };

	constructor() {
		this.mesh = new THREE.Mesh(
			new THREE.PlaneGeometry(SLAM_RADIUS * 2, SLAM_RADIUS * 2)
				.rotateX(-Math.PI / 2)
				.translate(0, LIFT, 0),
			new THREE.ShaderMaterial({
				vertexShader: VERTEX,
				fragmentShader: FRAGMENT,
				uniforms: { uWindup: this.windup, uShock: this.shock },
				transparent: true,
				depthWrite: false,
			}),
		);
		this.mesh.visible = false;
	}

	/** `age` is seconds since `attack` started. */
	update(age: number) {
		this.mesh.visible = age >= 0 && age < HIT_AT + SHOCK_TIME;
		this.windup.value = Math.min(1, age / HIT_AT);
		this.shock.value = age < HIT_AT ? -1 : (age - HIT_AT) / SHOCK_TIME;
	}

	dispose() {
		this.mesh.removeFromParent();
		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
	}
}
