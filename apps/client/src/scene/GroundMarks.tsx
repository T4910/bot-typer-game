import type { EnemyKind } from "@bot-typer/sim";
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

/** Draws a mark on the ground under the enemy of a kind that never has more than one alive. */
function GroundMark({
	kind,
	create,
	secondsFor,
}: {
	kind: EnemyKind;
	create: () => Mark;
	/** What to update the mark with, or null to hide it. */
	secondsFor: (runtime: GameRuntime, enemyId: string) => number | null;
}) {
	const runtime = useRuntime();
	const place = useRef<Group>(null);
	const mark = useRef<Mark | null>(null);
	useLayoutEffect(() => {
		const made = create();
		mark.current = made;
		place.current?.add(made.mesh);
		return () => {
			mark.current = null;
			made.dispose();
		};
	}, [create]);
	useFrame(() => {
		if (!place.current) return;
		const enemy = runtime.views.snapshot.enemies.find((e) => e.kind === kind);
		const seconds = enemy ? secondsFor(runtime, enemy.id) : null;
		place.current.visible = seconds !== null;
		if (!enemy || seconds === null) return;
		const { x, y } = runtime.poses.get(enemy.id) ?? enemy;
		place.current.position.set(x, 0, y);
		mark.current?.update(seconds);
	}, FRAME_ORDER.effects);
	return <group ref={place} visible={false} />;
}

const newZone = () => new Zone();
const newSlam = () => new Slam();
const gameTime = ({ clock }: GameRuntime) => clock;

function sinceAttack({ clock, actions }: GameRuntime, id: string) {
	const startedAt = actions.get(id)?.attack;
	return startedAt === undefined ? null : clock - startedAt;
}

/** The jammer's circle, in which the typed letters can't be cleared all at once, and the ring where a titan's slam will land. */
export function GroundMarks() {
	return (
		<>
			<GroundMark kind="jammer" create={newZone} secondsFor={gameTime} />
			<GroundMark kind="titan" create={newSlam} secondsFor={sinceAttack} />
		</>
	);
}
