import { create } from "zustand";
import type { CoopLink } from "../net/coopLink";
import { loadSetting, saveSetting } from "./settings";

export type Screen = "menu" | "lobby" | "playing" | "paused" | "over";
export type CameraMode = "iso" | "top" | "chase";
export const CAMERA_MODES: readonly CameraMode[] = ["iso", "top", "chase"];

export interface Banner {
	readonly text: string;
	/** Distinguishes repeats of the same text so each one animates in. */
	readonly id: number;
}

export interface Teammate {
	readonly id: string;
	readonly name: string;
	readonly health: number;
	readonly downed: boolean;
}

export interface Hud {
	readonly hp: number;
	readonly maxHp: number;
	readonly score: number;
	readonly kills: number;
	readonly wave: number;
	readonly wpm: number;
	readonly accuracy: number;
	readonly team: readonly Teammate[];
}

/** What the current run is played on. */
export type Game =
	| { readonly kind: "single"; readonly seed: number }
	| { readonly kind: "coop"; readonly link: CoopLink };

const EMPTY_HUD: Hud = {
	hp: 0,
	maxHp: 1,
	score: 0,
	kills: 0,
	wave: 0,
	wpm: 0,
	accuracy: 1,
	team: [],
};

export interface AppState {
	readonly screen: Screen;
	readonly cameraMode: CameraMode;
	readonly run: number;
	readonly game: Game | null;
	/** Who paused a co-op game for the whole team. */
	readonly pausedBy: string | null;
	/** Counts visits to a room, so a reply to an abandoned one can be told apart. */
	readonly attempt: number;
	readonly connecting: boolean;
	readonly online: boolean;
	readonly leaveRoom: (() => void) | null;
	readonly notice: string | null;
	readonly hud: Hud;
	readonly banner: Banner | null;
	readonly approvedModels: readonly string[];
	readonly muted: boolean;
	startSingle(): void;
	openLobby(notice?: string): void;
	startConnecting(): number;
	showWaking(): void;
	enterRoom(leave: () => void): void;
	startCoop(link: CoopLink): void;
	setOnline(online: boolean): void;
	playAgain(): void;
	/** Opens the pause screen; a co-op game goes on behind it. */
	pause(): void;
	pauseTeam(): void;
	setTeamPause(pausedBy: string | null): void;
	/** Asks the room to go on if the team is paused; otherwise only closes the pause screen. */
	resume(): void;
	quit(): void;
	finish(): void;
	cycleCamera(): void;
	setHud(hud: Hud): void;
	showBanner(text: string | null): void;
	setApprovedModels(models: readonly string[]): void;
	toggleSound(): void;
}

const newRun = (state: AppState, game: Game) => ({
	screen: "playing" as const,
	run: state.run + 1,
	game,
	pausedBy: null,
	hud: EMPTY_HUD,
	banner: null,
});

const randomSeed = () => Math.floor(Math.random() * 2 ** 31);

/** Ends any visit to a room; whatever it still sends is ignored. */
const leftRoom = (state: AppState) => ({
	attempt: state.attempt + 1,
	connecting: false,
	online: true,
	leaveRoom: null,
	game: null,
	pausedBy: null,
	banner: null,
});

export const useApp = create<AppState>()((set, get) => ({
	screen: "menu",
	cameraMode: "iso",
	run: 0,
	game: null,
	pausedBy: null,
	attempt: 0,
	connecting: false,
	online: true,
	leaveRoom: null,
	notice: null,
	hud: EMPTY_HUD,
	banner: null,
	approvedModels: [],
	muted: loadSetting("muted") === "yes",
	startSingle: () =>
		set((s) => newRun(s, { kind: "single", seed: randomSeed() })),
	openLobby: (notice) =>
		set((s) => ({ ...leftRoom(s), screen: "lobby", notice: notice ?? null })),
	startConnecting: () => {
		set((s) => ({ ...leftRoom(s), connecting: true, notice: null }));
		return get().attempt;
	},
	showWaking: () =>
		set({
			notice: "Waking the game server. This can take about a minute.",
		}),
	enterRoom: (leaveRoom) => set({ leaveRoom }),
	startCoop: (link) =>
		set((s) => ({ ...newRun(s, { kind: "coop", link }), connecting: false })),
	setOnline: (online) => set({ online }),
	playAgain: () => {
		const { game, startSingle } = get();
		if (game?.kind === "coop") game.link.restart();
		else startSingle();
	},
	pause: () => set((s) => (s.screen === "playing" ? { screen: "paused" } : s)),
	pauseTeam: () => {
		const { game } = get();
		if (game?.kind === "coop") game.link.pause();
	},
	setTeamPause: (pausedBy) =>
		set((s) => {
			if (pausedBy === s.pausedBy) return s;
			const isInGame = s.screen === "playing" || s.screen === "paused";
			const screen = pausedBy === null ? "playing" : "paused";
			return isInGame ? { pausedBy, screen } : { pausedBy };
		}),
	resume: () => {
		const { game, pausedBy } = get();
		if (game?.kind === "coop" && pausedBy !== null) game.link.resume();
		else set((s) => (s.screen === "paused" ? { screen: "playing" } : s));
	},
	quit: () => {
		const { leaveRoom } = get();
		set((s) => ({ ...leftRoom(s), screen: "menu", notice: null }));
		leaveRoom?.();
	},
	finish: () => set({ screen: "over", banner: null }),
	cycleCamera: () =>
		set((s) => ({
			cameraMode:
				CAMERA_MODES[
					(CAMERA_MODES.indexOf(s.cameraMode) + 1) % CAMERA_MODES.length
				] ?? "iso",
		})),
	setHud: (hud) => set({ hud }),
	showBanner: (text) =>
		set((s) => ({
			banner: text === null ? null : { text, id: (s.banner?.id ?? 0) + 1 },
		})),
	setApprovedModels: (approvedModels) => set({ approvedModels }),
	toggleSound: () => {
		const muted = !get().muted;
		saveSetting("muted", muted ? "yes" : "no");
		set({ muted });
	},
}));
