import { emptyTyping, hasErrors, type TypingState } from "@bot-typer/sim";
import {
	createContext,
	type KeyboardEvent as FieldKeyEvent,
	type MouseEvent,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { play } from "../audio/sfx";
import { menuWord, pressMenuKey } from "../game/menuInput";
import { type Typed, typedOf } from "./caps";
import { Cap, KeyCaps } from "./KeyCaps";
import type { ScreenWord } from "./words";

interface Menu {
	readonly typing: TypingState;
	/** Makes a word typable until the returned function is called. */
	register(word: ScreenWord, run: () => void): () => void;
}

const MenuContext = createContext<Menu | null>(null);

function useMenu(): Menu {
	const menu = useContext(MenuContext);
	if (!menu) throw new Error("Typed controls need a TypedScreen around them");
	return menu;
}

const isTextField = (target: EventTarget | null) =>
	target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;

/** A full-screen menu whose buttons and fields can be typed as well as clicked. */
export function TypedScreen({
	className,
	plain = false,
	children,
}: {
	className: string;
	/** Draws no keycaps. */
	plain?: boolean;
	children: ReactNode;
}) {
	const choices = useRef(new Map<string, () => void>());
	const typingRef = useRef(emptyTyping());
	const [typing, setTyping] = useState(typingRef.current);
	const [misses, setMisses] = useState(0);

	const register = useCallback((word: ScreenWord, run: () => void) => {
		choices.current.set(word, run);
		return () => {
			choices.current.delete(word);
		};
	}, []);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.defaultPrevented || isTextField(event.target)) return;
			if (event.repeat && event.key !== "Backspace") return;
			const outcome = pressMenuKey(
				typingRef.current,
				{
					key: event.key,
					ctrl: event.ctrlKey,
					alt: event.altKey,
					meta: event.metaKey,
				},
				[...choices.current.keys()],
			);
			if (!outcome.handled) return;
			event.preventDefault();
			typingRef.current = outcome.typing;
			setTyping(outcome.typing);
			if (outcome.mistyped) setMisses((n) => n + 1);
			play(outcome.mistyped ? "miss" : "key");
			if (outcome.chosen !== null) choices.current.get(outcome.chosen)?.();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	return (
		<MenuContext.Provider value={{ typing, register }}>
			<div className={`screen ${className}`}>
				{children}
				{misses > 0 && <div key={misses} className="miss-flash" />}
				{hasErrors(typing) && (
					<div className="clear-hint">
						{plain ? "Space" : <Cap letter="Space" state="resting" />} clears
					</div>
				)}
			</div>
		</MenuContext.Provider>
	);
}

/** Returns how far `word` has been typed. */
function useTypedWord(word: ScreenWord, run: () => void, disabled = false) {
	const { typing, register } = useMenu();
	const latest = useRef(run);
	useEffect(() => {
		latest.current = run;
	});
	useEffect(
		() => (disabled ? undefined : register(word, () => latest.current())),
		[word, disabled, register],
	);
	return typedOf(typing, menuWord(word));
}

interface ChoiceProps {
	readonly word: ScreenWord;
	readonly label: string;
	readonly onSelect: () => void;
	readonly disabled?: boolean;
}

function ChoiceButton({
	label,
	onSelect,
	disabled,
	className,
	children,
}: Omit<ChoiceProps, "word"> & { className: string; children: ReactNode }) {
	const onClick = (event: MouseEvent<HTMLButtonElement>) => {
		// A mouse click must not leave focus behind, or Space would press the button again.
		if (event.detail > 0) event.currentTarget.blur();
		onSelect();
	};
	return (
		<button
			type="button"
			className={className}
			aria-label={label}
			disabled={disabled}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

/** A button lettered in keycaps, with its label below when that says more than the word. */
export function TypedButton({ word, ...choice }: ChoiceProps) {
	const typed = useTypedWord(word, choice.onSelect, choice.disabled);
	return (
		<ChoiceButton {...choice} className="typed-button">
			<KeyCaps text={word} typed={typed} size="large" />
			{choice.label.toLowerCase() !== word && (
				<span className="caption">{choice.label}</span>
			)}
		</ChoiceButton>
	);
}

/** `label` in plain letters, with the word to type inside it coloured as it is typed. */
function TypedLabel({
	label,
	word,
	typed,
}: {
	label: string;
	word: ScreenWord;
	typed: Typed | null;
}) {
	const { correct, wrong } = typed ?? { correct: 0, wrong: "" };
	const start = label.toLowerCase().indexOf(word);
	const next = start + correct;
	const end = start + word.length;
	return (
		<span>
			{label.slice(0, start)}
			<span className="label-word">
				<span className="label-right">{label.slice(start, next)}</span>
				<span className="label-wrong">{wrong}</span>
				{label.slice(next, end)}
			</span>
			{label.slice(end)}
		</span>
	);
}

/** A button lettered in plain text. Its label must contain its word. */
export function TypedTextButton({ word, ...choice }: ChoiceProps) {
	const typed = useTypedWord(word, choice.onSelect, choice.disabled);
	return (
		<ChoiceButton {...choice} className="text-button">
			<TypedLabel label={choice.label} word={word} typed={typed} />
		</ChoiceButton>
	);
}

/** A button drawn as a big icon, with its word in plain letters below. */
export function TypedIconButton({
	word,
	icon,
	...choice
}: ChoiceProps & { icon: ReactNode }) {
	const typed = useTypedWord(word, choice.onSelect, choice.disabled);
	const { correct, wrong } = typed ?? { correct: 0, wrong: "" };
	return (
		<ChoiceButton {...choice} className="icon-button">
			{icon}
			<span className="icon-word">
				<span className="icon-right">{word.slice(0, correct)}</span>
				<span className="icon-wrong">{wrong}</span>
				{wrong === "" && word.slice(correct)}
			</span>
		</ChoiceButton>
	);
}

/** A text field that typing the word in its label moves into; Esc leaves it again. */
export function TypedField({
	word,
	label,
	value,
	onValue,
	leaveOnEnter = false,
	...input
}: {
	word: ScreenWord;
	label: string;
	value: string;
	onValue: (value: string) => void;
	leaveOnEnter?: boolean;
	maxLength: number;
	placeholder?: string;
	className?: string;
}) {
	const field = useRef<HTMLInputElement>(null);
	const typed = useTypedWord(word, () => field.current?.focus());
	const onKeyDown = (event: FieldKeyEvent<HTMLInputElement>) => {
		if (event.key === "Escape" || (leaveOnEnter && event.key === "Enter")) {
			event.preventDefault();
			event.currentTarget.blur();
		}
	};
	return (
		<label>
			<TypedLabel label={label} word={word} typed={typed} />
			<input
				{...input}
				ref={field}
				value={value}
				autoComplete="off"
				onChange={(e) => onValue(e.target.value)}
				onKeyDown={onKeyDown}
			/>
		</label>
	);
}
