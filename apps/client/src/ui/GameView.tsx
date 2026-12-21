import { useEffect, useState } from "react";
import { prepareSound } from "../audio/sfx";
import { createRuntime, type GameRuntime, isFrozen } from "../game/runtime";
import { createLocalSession } from "../game/session";
import { type Game, useApp } from "../game/store";
import { useKeyboard } from "../game/useKeyboard";
import { createCoopSession } from "../net/coopSession";
import { preloadCityKit } from "../scene/kit";
import { preloadModels } from "../scene/models";
import { MODEL_FILES, type RobotKind } from "../scene/robot";
import { World } from "../scene/World";
import { Banner, Hud } from "./Hud";
import { LabelLayer } from "./LabelLayer";
import { PauseScreen, Results } from "./Screens";
import { StickyPopup } from "./Sticky";

const openSession = (game: Game) =>
	game.kind === "coop"
		? createCoopSession(game.link)
		: createLocalSession(game.seed);

const showsStickyPreview =
	import.meta.env.DEV &&
	new URLSearchParams(window.location.search).has("sticky");

/** Owns one run's session: created on mount, disposed for good on unmount. */
export function GameView({ game }: { game: Game }) {
	const [runtime, setRuntime] = useState<GameRuntime | null>(null);

	useEffect(() => {
		const created = createRuntime(openSession(game));
		setRuntime(created);
		return () => created.session.dispose();
	}, [game]);

	return runtime ? <Run key={runtime.id} runtime={runtime} /> : null;
}

function Run({ runtime }: { runtime: GameRuntime }) {
	const screen = useApp((s) => s.screen);
	const frozen = useApp((s) => isFrozen(runtime.session, s));
	const approved = useApp((s) => s.approvedModels);

	useEffect(() => {
		preloadCityKit();
		prepareSound();
	}, []);

	useEffect(() => {
		const kinds = Object.keys(MODEL_FILES) as RobotKind[];
		preloadModels(kinds.filter((k) => approved.includes(MODEL_FILES[k])));
	}, [approved]);

	useEffect(() => runtime.session.setPaused(frozen), [runtime, frozen]);

	useKeyboard(runtime);

	return (
		<div className="game">
			<World runtime={runtime} />
			<LabelLayer runtime={runtime}>
				{showsStickyPreview && (
					<StickyPopup
						shown={screen === "playing"}
						typed={{ correct: 0, wrong: "" }}
						chargesLeft={1}
					/>
				)}
			</LabelLayer>
			<Hud />
			<Banner />
			{screen === "paused" && <PauseScreen />}
			{screen === "over" && <Results />}
		</div>
	);
}
