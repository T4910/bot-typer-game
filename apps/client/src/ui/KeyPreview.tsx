import { STICKY_WORD } from "@bot-typer/sim";
import { useEffect, useState } from "react";
import type { CapState, Typed } from "./caps";
import { Cap } from "./KeyCaps";
import { StickyPopup, StickySentence } from "./Sticky";

const STATES: readonly CapState[] = [
	"resting",
	"next",
	"correct",
	"wrong",
	"jammed",
];
const SENTENCE = "glue the gears and run for it";
const TIME_LIMIT = 12;

function progress(target: string, buffer: string): Typed {
	let correct = 0;
	while (correct < buffer.length && buffer[correct] === target[correct])
		correct++;
	return { correct, wrong: buffer.slice(correct) };
}

/** Development page at `/?keys` for looking at the keys and the sticky move without playing. */
export function KeyPreview() {
	const [buffer, setBuffer] = useState("");
	const [inSentence, setInSentence] = useState(false);
	const [timed, setTimed] = useState(true);
	const [timeLeft, setTimeLeft] = useState(TIME_LIMIT);
	const target = inSentence ? SENTENCE : STICKY_WORD;

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.ctrlKey || event.metaKey || event.altKey) return;
			const isLetter = /^[a-z ]$/i.test(event.key);
			if (!isLetter && event.key !== "Backspace") return;
			event.preventDefault();
			const next = isLetter
				? buffer + event.key.toLowerCase()
				: buffer.slice(0, -1);
			const clears = event.key === " " && !inSentence;
			if (next === target) {
				setInSentence(!inSentence);
				setTimeLeft(TIME_LIMIT);
			}
			setBuffer(clears || next === target ? "" : next);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [buffer, inSentence, target]);

	useEffect(() => {
		if (!inSentence || !timed) return;
		const timer = setInterval(
			() => setTimeLeft((t) => (t <= 0.1 ? TIME_LIMIT : t - 0.1)),
			100,
		);
		return () => clearInterval(timer);
	}, [inSentence, timed]);

	return (
		<div className="key-preview">
			<div className="key-states">
				{STATES.map((state) => (
					<div key={state}>
						<span className="keycaps large">
							<Cap letter={state === "jammed" ? "Space" : "r"} state={state} />
						</span>
						{state}
					</div>
				))}
			</div>
			<p>Type sticky, then the sentence. Finishing it starts again.</p>
			<label>
				<input
					type="checkbox"
					checked={timed}
					onChange={(e) => {
						setTimed(e.target.checked);
						e.target.blur();
					}}
				/>
				Co-op time limit
			</label>
			<StickyPopup
				shown={!inSentence}
				typed={progress(STICKY_WORD, inSentence ? "" : buffer)}
				chargesLeft={2}
			/>
			<StickySentence
				shown={inSentence}
				sentence={SENTENCE}
				typed={progress(SENTENCE, inSentence ? buffer : "")}
				timeLeft={timed ? timeLeft : null}
				timeLimit={TIME_LIMIT}
			/>
		</div>
	);
}
