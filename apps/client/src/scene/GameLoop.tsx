import { CONFIG, isStandingStill, typableWords } from "@bot-typer/sim";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { applyEvent, expireEffects, settleDying } from "../game/events";
import { syncInput } from "../game/input";
import { poses } from "../game/interpolate";
import {
	FRAME_ORDER,
	type GameRuntime,
	indexViews,
	isFrozen,
	pruneActions,
	refreshLabels,
	useRuntime,
} from "../game/runtime";
import { useApp } from "../game/store";

const HUD_INTERVAL = 0.2;
const BANNER_TIME = 2;
const GAME_OVER_DELAY = 1.5;
const MAX_FRAME = 0.1;

const teammates = ({ views, session }: GameRuntime) =>
	views.snapshot.players
		.filter((p) => p.id !== session.playerId)
		.map(({ id, name, hp, state }) => ({
			id,
			name,
			health: hp / CONFIG.player.maxHp,
			downed: state === "downed",
		}));

/** Drives the session each frame and fans its events out to effects, sounds, labels and the HUD. */
export function GameLoop() {
	const runtime = useRuntime();
	const hudAt = useRef(Number.NEGATIVE_INFINITY);
	const bannerUntil = useRef(0);
	const overAt = useRef<number | null>(null);

	useFrame((_, delta) => {
		const app = useApp.getState();
		if (isFrozen(runtime.session, app)) return;
		const seconds = Math.min(delta, MAX_FRAME);
		if (!isStandingStill(runtime.views.snapshot)) runtime.clock += seconds;

		for (const event of runtime.session.advance(seconds)) {
			const outcome = applyEvent(runtime, event);
			if (outcome.banner) {
				app.showBanner(outcome.banner);
				bannerUntil.current = runtime.clock + BANNER_TIME;
			}
		}

		runtime.frame = runtime.session.frame();
		runtime.poses = poses(runtime.frame);
		if (runtime.views.snapshot !== runtime.frame.curr) {
			runtime.views = indexViews(runtime.frame);
			runtime.words = typableWords(
				runtime.frame.curr,
				runtime.session.playerId,
			);
			const input = syncInput(runtime.input, runtime.words);
			if (input !== runtime.input) {
				runtime.input = input;
				runtime.labels.setState({ typing: input.typing });
			}
			refreshLabels(runtime);
		}
		if (runtime.views.snapshot.phase === "over")
			overAt.current ??= runtime.clock + GAME_OVER_DELAY;
		settleDying(runtime);
		pruneActions(runtime);
		expireEffects(runtime);

		if (app.banner && runtime.clock > bannerUntil.current) app.showBanner(null);
		if (runtime.clock - hudAt.current >= HUD_INTERVAL) {
			hudAt.current = runtime.clock;
			const me = runtime.views.players.get(runtime.session.playerId);
			if (me) {
				app.setHud({
					hp: me.hp,
					maxHp: CONFIG.player.maxHp,
					score: me.score,
					kills: me.kills,
					wave: runtime.views.snapshot.wave,
					wpm: me.wpm,
					accuracy: me.accuracy,
					team: teammates(runtime),
				});
			}
		}
		if (overAt.current !== null && runtime.clock >= overAt.current)
			app.finish();
	}, FRAME_ORDER.simulate);

	return null;
}
