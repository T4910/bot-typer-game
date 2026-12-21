const CODE_LENGTH = 6;
/** No I or O, which are easily misread. */
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

/** `randomInt(n)` returns an integer in [0, n). */
export const roomCode = (randomInt: (n: number) => number) =>
	Array.from(
		{ length: CODE_LENGTH },
		() => LETTERS[randomInt(LETTERS.length)],
	).join("");

/** Tidies a typed or pasted code; null if it can't be one. */
export function parseRoomCode(text: string): string | null {
	const code = text.replace(/[\s-]/g, "").toUpperCase();
	const isCode =
		code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c));
	return isCode ? code : null;
}
