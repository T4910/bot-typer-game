import { useEffect } from "react";
import { play } from "../audio/sfx";
import { signalJam, signalMiss } from "./events";
import { handleKey, type SpaceKey } from "./input";
import type { GameRuntime } from "./runtime";
import { useApp } from "./store";

function spaceKey({ labels }: GameRuntime): SpaceKey {
	const { sticky, jammed } = labels.getState();
	if (sticky.sentence !== null) return "types";
	return jammed ? "jammed" : "clears";
}

/** Routes keystrokes into the typing state while a run is on screen. */
export function useKeyboard(runtime: GameRuntime) {
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.defaultPrevented) return;
			const app = useApp.getState();
			if (app.screen === "paused" && event.key === "Escape") {
				event.preventDefault();
				app.resume();
				return;
			}
			if (app.screen !== "playing") return;
			const press = {
				key: event.key,
				ctrl: event.ctrlKey,
				alt: event.altKey,
				meta: event.metaKey,
			};
			const outcome = handleKey(
				runtime.input,
				press,
				runtime.words,
				spaceKey(runtime),
			);
			if (!outcome.handled) return;
			event.preventDefault();
			if (outcome.jammed) {
				// A held key would restart the shake on every repeat and never move it.
				if (event.repeat) return;
				signalJam(runtime);
				signalMiss(runtime);
				return;
			}
			runtime.input = outcome.input;
			runtime.labels.setState({ typing: outcome.input.typing });

			if (
				outcome.typingEvents.some(
					(e) => e.type === "miss" || e.type === "error",
				)
			)
				signalMiss(runtime);
			else if (press.key.length === 1) play("key");

			if (outcome.completed) {
				const { word, typos } = outcome.completed;
				runtime.session.submit({
					wordId: word.id,
					text: word.text,
					typos,
				});
			}
			if (outcome.action === "pause") app.pause();
			if (outcome.action === "cycleCamera") app.cycleCamera();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [runtime]);
}
