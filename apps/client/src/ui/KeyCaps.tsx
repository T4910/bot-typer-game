import { type CapState, capViews, type Typed } from "./caps";

export function Cap({ letter, state }: { letter: string; state: CapState }) {
	const wide = letter.length > 2 ? " wide" : "";
	return (
		<span className={`cap ${state}${wide}`}>
			<span className="cap-face">{letter}</span>
		</span>
	);
}

/** A word as keycaps on a dark plate. Decorative: whatever it belongs to must also say the word in text. */
export function KeyCaps({
	text,
	typed,
	size = "small",
}: {
	text: string;
	typed: Typed | null;
	size?: "tiny" | "small" | "large";
}) {
	return (
		<span className={`keycaps ${size}`} aria-hidden>
			{capViews(text, typed).map(({ letter, state }, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a cap is its place in the word
				<Cap key={i} letter={letter} state={state} />
			))}
		</span>
	);
}
