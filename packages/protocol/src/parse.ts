import type { WordSubmission } from "@bot-typer/sim";

const MAX_NAME_LENGTH = 16;
const MAX_TEXT_LENGTH = 64;
const DEFAULT_NAME = "Bot";

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const isShortText = (value: unknown): value is string =>
	typeof value === "string" && value.length <= MAX_TEXT_LENGTH;

export function parseName(value: unknown): string {
	if (typeof value !== "string") return DEFAULT_NAME;
	const printable = value.replace(/\p{C}/gu, "").trim();
	return [...printable].slice(0, MAX_NAME_LENGTH).join("") || DEFAULT_NAME;
}

/** Checks a word sent by a client; null if it is malformed. */
export function parseSubmission(value: unknown): WordSubmission | null {
	if (!isRecord(value)) return null;
	const { seq, wordId, text, keystrokes } = value;
	if (typeof seq !== "number" || !isShortText(wordId) || !isShortText(text))
		return null;
	if (keystrokes === undefined) return { seq, wordId, text };
	if (!isRecord(keystrokes)) return null;
	const { correct, wrong } = keystrokes;
	if (typeof correct !== "number" || typeof wrong !== "number") return null;
	return { seq, wordId, text, keystrokes: { correct, wrong } };
}
