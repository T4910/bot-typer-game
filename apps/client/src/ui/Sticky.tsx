import { STICKY_WORD } from "@bot-typer/sim";
import { type CapView, capViews, type Typed } from "./caps";
import { HazardPanel } from "./HazardPanel";
import { Cap, KeyCaps } from "./KeyCaps";

function EnterIcon() {
	return (
		<svg viewBox="0 0 16 16" aria-hidden="true">
			<path d="M13 3v5.5H3.5M6.5 5.2 3.2 8.5l3.3 3.3" />
		</svg>
	);
}

/** Slides in at the side of the game while the sticky move can be used. */
export function StickyPopup({
	shown,
	typed,
	chargesLeft,
}: {
	shown: boolean;
	typed: Typed;
	chargesLeft: number;
}) {
	return (
		<div
			className={`sticky-popup${shown ? " shown" : ""}`}
			aria-hidden={!shown}
		>
			<HazardPanel
				tab={
					<>
						<div className="sticky-type">
							{chargesLeft > 1 && (
								<span className="charges">{chargesLeft} left</span>
							)}
							type <EnterIcon />
						</div>
						<KeyCaps text={STICKY_WORD} typed={typed} />
					</>
				}
			>
				<div className="sticky-question">In a sticky situation?</div>
			</HazardPanel>
		</div>
	);
}

interface SentenceWord {
	readonly start: number;
	readonly caps: readonly CapView[];
}

/** Splits after each space, so lines only break between words. */
function sentenceWords(sentence: string, typed: Typed): SentenceWord[] {
	const caps = capViews(sentence, typed);
	const starts = [...sentence].flatMap((_, i) =>
		i === 0 || sentence[i - 1] === " " ? [i] : [],
	);
	return starts.map((start, n) => ({
		start,
		caps: caps.slice(start, starts[n + 1]),
	}));
}

/** The sentence that sets the sticky move off. `timeLeft` is in seconds, or null when there is no limit. */
export function StickySentence({
	shown,
	sentence,
	typed,
	timeLeft,
	timeLimit,
}: {
	shown: boolean;
	sentence: string;
	typed: Typed;
	timeLeft: number | null;
	timeLimit: number;
}) {
	return (
		<div
			className={`sticky-sentence${shown ? " shown" : ""}`}
			aria-hidden={!shown}
		>
			<HazardPanel>
				<div className="sentence-head">
					<span>Type your way out</span>
					{timeLeft !== null && <b>{Math.ceil(timeLeft)}s</b>}
				</div>
				<p className="sr-only">{sentence}</p>
				<div className="sentence" aria-hidden>
					{sentenceWords(sentence, typed).map(({ start, caps }) => (
						<span key={start} className="keycaps small">
							{caps.map(({ letter, state }, i) => {
								const isSpace = sentence[start + i] === " ";
								const shownLetter =
									letter !== " " ? letter : state === "wrong" ? "␣" : "";
								return (
									<span
										// biome-ignore lint/suspicious/noArrayIndexKey: a cap is its place in the sentence
										key={i}
										className={isSpace ? "gap" : undefined}
									>
										<Cap letter={shownLetter} state={state} />
									</span>
								);
							})}
						</span>
					))}
				</div>
				{timeLeft !== null && (
					<div className="time-left">
						<div style={{ scale: `${Math.max(0, timeLeft / timeLimit)} 1` }} />
					</div>
				)}
			</HazardPanel>
		</div>
	);
}
