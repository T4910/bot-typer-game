import { CONFIG } from "@bot-typer/sim";
import { useState } from "react";
import { useStore } from "zustand";
import type { GameRuntime } from "../game/runtime";
import { useApp } from "../game/store";
import { typedOf } from "./caps";
import { StickyPopup, StickySentence } from "./Sticky";

const NOTHING_TYPED = { correct: 0, wrong: "" };

export function StickyOffer({ runtime }: { runtime: GameRuntime }) {
	const { charges, offer } = useStore(runtime.labels, (s) => s.sticky);
	const typing = useStore(runtime.labels, (s) => s.typing);
	const isPlaying = useApp((s) => s.screen === "playing");
	return (
		<StickyPopup
			shown={isPlaying && offer !== null}
			typed={(offer && typedOf(typing, offer)) ?? NOTHING_TYPED}
			chargesLeft={charges}
		/>
	);
}

/** Keeps showing the last sentence while its panel slides away. */
export function StickyEscape({ runtime }: { runtime: GameRuntime }) {
	const sentence = useStore(runtime.labels, (s) => s.sticky.sentence);
	const typing = useStore(runtime.labels, (s) => s.typing);
	const isPlaying = useApp((s) => s.screen === "playing");
	const [last, setLast] = useState(sentence);
	if (sentence !== null && sentence !== last) setLast(sentence);
	if (last === null) return null;
	const { text, timeLeft } = last;
	const done = { correct: text.length, wrong: "" };
	return (
		<StickySentence
			shown={isPlaying && sentence !== null}
			sentence={text}
			typed={
				sentence === null ? done : (typedOf(typing, sentence) ?? NOTHING_TYPED)
			}
			timeLeft={timeLeft}
			timeLimit={CONFIG.sticky.coopTimeLimit}
		/>
	);
}
