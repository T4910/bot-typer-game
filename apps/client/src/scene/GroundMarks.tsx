import { MAX_PLAYERS } from "@bot-typer/protocol";
import { CONFIG, type EnemyKind } from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import type { Group, Object3D } from "three";
import { FRAME_ORDER, type GameRuntime, useRuntime } from "../game/runtime";
import { Slam } from "./slam";
import { Zone } from "./zone";

interface Mark {
	readonly mesh: Object3D;
	update(seconds: number): void;
	dispose(): void;
}

/** Draws a mark on the ground under each enemy of a kind, for as many as can be alive at once. */
function GroundMark({
	kind,
	count,
	create,
	secondsFor,
}: {
	kind: EnemyKind;
	count: number;
	create: () => Mark;
	/** What to update a mark with, or null to hide it. */
	secondsFor: (runtime: GameRuntime, enemyId: string) => number | null;
}) {
	const runtime = useRuntime();
	const places = useRef<(Group | null)[]>([]);
	const marks = useRef<Mark[]>([]);
	useLayoutEffect(() => {
		const made = Array.from({ length: count }, create);
		marks.current = made;
		for (const [i, mark] of made.entries()) places.current[i]?.add(mark.mesh);
		return () => {
			marks.current = [];
			for (const mark of made) mark.dispose();
		};
	}, [create, count]);
	useFrame(() => {
		const enemies = runtime.views.snapshot.enemies.filter(
			(e) => e.kind === kind,
		);
		marks.current.forEach((mark, i) => {
			const place = places.current[i];
			if (!place) return;
			const enemy = enemies[i];
			const seconds = enemy ? secondsFor(runtime, enemy.id) : null;
			place.visible = seconds !== null;
			if (!enemy || seconds === null) return;
			const { x, y } = runtime.poses.get(enemy.id) ?? enemy;
			place.position.set(x, 0, y);
			mark.update(seconds);
		});
	}, FRAME_ORDER.effects);
	return (
		<>
			{Array.from({ length: count }, (_, i) => (
				<group
					// biome-ignore lint/suspicious/noArrayIndexKey: a fixed pool of marks
					key={i}
					ref={(group) => {
						places.current[i] = group;
					}}
					visible={false}
				/>
			))}
		</>
	);
}

/** No more titans can be alive than the crowd allows in a full team. */
const TITANS_AT_ONCE =
	CONFIG.wave.maxAliveBase + CONFIG.wave.maxAlivePerPlayer * MAX_PLAYERS;

const newZone = () => new Zone();
const newSlam = () => new Slam();
const gameTime = ({ clock }: GameRuntime) => clock;

function sinceAttack({ clock, actions }: GameRuntime, id: string) {
	const startedAt = actions.get(id)?.attack;
	return startedAt === undefined ? null : clock - startedAt;
}

/** Each jammer's circle, in which the typed letters can't be cleared all at once, and the ring where a titan's slam will land. */
export function GroundMarks() {
	return (
		<>
			<GroundMark
				kind="jammer"
				count={CONFIG.wave.jammer.maxOut}
				create={newZone}
				secondsFor={gameTime}
			/>
			<GroundMark
				kind="titan"
				count={TITANS_AT_ONCE}
				create={newSlam}
				secondsFor={sinceAttack}
			/>
		</>
	);
}
