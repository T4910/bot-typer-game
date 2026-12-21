import {
	type ActiveWord,
	hasErrors,
	labelView,
	type TypingState,
} from "@bot-typer/sim";
import { useCallback } from "react";
import { useStore } from "zustand";
import type { LabelGroup } from "../game/labels";
import type { GameRuntime } from "../game/runtime";
import { Cap } from "./KeyCaps";

function WordLabel({
	word,
	typing,
}: {
	word: ActiveWord;
	typing: TypingState | null;
}) {
	const view = typing ? labelView(typing, word) : null;
	if (!view?.highlighted) return <span className="word">{word.text}</span>;
	const locked = typing?.lockedId === word.id ? " locked" : "";
	const mistyped = view.wrong ? " mistyped" : "";
	return (
		<span className={`word active${locked}${mistyped}`}>
			<span className="typed">{view.correct}</span>
			<span className="wrong">{view.wrong}</span>
			<span className="rest">{view.rest}</span>
		</span>
	);
}

function Group({
	group,
	runtime,
	typing,
}: {
	group: LabelGroup;
	runtime: GameRuntime;
	typing: TypingState | null;
}) {
	const register = useCallback(
		(element: HTMLDivElement | null) => {
			if (element) runtime.labelElements.set(group.key, element);
			else runtime.labelElements.delete(group.key);
		},
		[runtime, group.key],
	);
	const tier = group.tier ? ` tier-${group.tier}` : "";
	return (
		<div
			ref={register}
			className={`label ${group.kind}${tier}`}
			style={{ visibility: "hidden" }}
		>
			<div className="stack">
				{group.title && <span className="name">{group.title}</span>}
				{group.hint && <span className="hint">{group.hint}</span>}
				{group.words.map((word) => (
					<WordLabel key={word.id} word={word} typing={typing} />
				))}
			</div>
		</div>
	);
}

export function LabelLayer({ runtime }: { runtime: GameRuntime }) {
	const groups = useStore(runtime.labels, (s) => s.groups);
	const typing = useStore(runtime.labels, (s) => s.typing);
	const misses = useStore(runtime.labels, (s) => s.misses);
	return (
		<div className="labels" aria-hidden>
			{misses > 0 && <div key={misses} className="miss-flash" />}
			{typing && hasErrors(typing) && (
				<div className="clear-hint">
					<Cap letter="Space" state="resting" /> clears
				</div>
			)}
			{groups.map((group) => (
				<Group
					key={group.key}
					group={group}
					runtime={runtime}
					typing={typing}
				/>
			))}
		</div>
	);
}
