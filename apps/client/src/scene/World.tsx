import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { lazy, Suspense } from "react";
import { type GameRuntime, RuntimeContext } from "../game/runtime";
import { CameraRig } from "./CameraRig";
import { City } from "./City";
import { Effects } from "./Effects";
import { GameLoop } from "./GameLoop";
import { GroundMarks } from "./GroundMarks";
import { LabelProjector } from "./LabelProjector";
import { Lighting } from "./Lighting";
import { Robots } from "./Robots";

const Wreckage = lazy(() =>
	import("./Wreckage").then((m) => ({ default: m.Wreckage })),
);

export function World({ runtime }: { runtime: GameRuntime }) {
	return (
		<Canvas shadows dpr={[1, 2]} className="world">
			<RuntimeContext.Provider value={runtime}>
				<GameLoop />
				<CameraRig />
				<Lighting />
				<Suspense fallback={null}>
					<City />
				</Suspense>
				<Robots />
				<GroundMarks />
				<Effects />
				<Suspense fallback={null}>
					<Wreckage />
				</Suspense>
				<LabelProjector />
				<EffectComposer>
					<Bloom luminanceThreshold={1} mipmapBlur intensity={0.9} />
					<Vignette darkness={0.35} offset={0.3} />
				</EffectComposer>
			</RuntimeContext.Provider>
		</Canvas>
	);
}
