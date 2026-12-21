import { type ActiveWord, labelView, type TypingState } from "@bot-typer/sim";

export type CapState = "resting" | "next" | "correct" | "wrong" | "jammed";

export interface Typed {
	/** How many letters from the start are right. */
	readonly correct: number;
	/** Wrong letters after those. */
	readonly wrong: string;
}

export interface CapView {
	readonly letter: string;
	readonly state: CapState;
}

export function typedOf(
	typing: TypingState | null,
	word: ActiveWord,
): Typed | null {
	const view = typing && labelView(typing, word);
	return view?.highlighted
		? { correct: view.correct.length, wrong: view.wrong }
		: null;
}

/** One cap per letter of `text`, so a word keeps its width; wrong letters past the end are counted on the last cap. */
export function capViews(text: string, typed: Typed | null): CapView[] {
	const { correct, wrong } = typed ?? { correct: 0, wrong: "" };
	const end = correct + wrong.length;
	const last = text.length - 1;
	return [...text].map((letter, i) => {
		if (i < correct) return { letter, state: "correct" };
		if (i === last && end > text.length)
			return { letter: `+${end - last}`, state: "wrong" };
		if (i < end) return { letter: wrong[i - correct] ?? "", state: "wrong" };
		const isNext = typed !== null && wrong === "" && i === end;
		return { letter, state: isNext ? "next" : "resting" };
	});
}
