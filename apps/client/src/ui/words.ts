/** Every word that can be typed on a screen. `mute` and `unmute` never show together. */
export const SCREEN_WORDS = {
	menu: ["single", "coop", "mute", "unmute"],
	lobby: ["name", "quick", "private", "code", "join", "back"],
	pause: ["resume", "pause", "mute", "unmute", "quit"],
	results: ["again", "menu"],
} as const;

export type ScreenName = keyof typeof SCREEN_WORDS;
export type ScreenWord = (typeof SCREEN_WORDS)[ScreenName][number];
