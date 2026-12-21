import type { CSSProperties } from "react";
import { useStore } from "zustand";
import { PAUSE_COMMAND } from "../game/input";
import type { GameRuntime } from "../game/runtime";
import { type Teammate, useApp } from "../game/store";
import { typedOf } from "./caps";
import { KeyCaps } from "./KeyCaps";

const CAMERA_NAMES = {
	iso: "Isometric",
	top: "Top-down",
	chase: "Chase",
} as const;

function TeammateRow({ name, health, downed }: Teammate) {
	return (
		<div className={`teammate${downed ? " downed" : ""}`}>
			<div className="health" style={{ "--health": health } as CSSProperties}>
				<span>{downed ? `${name} is down` : name}</span>
			</div>
		</div>
	);
}

function PauseButton({ runtime }: { runtime: GameRuntime }) {
	const typing = useStore(runtime.labels, (s) => s.typing);
	const pause = useApp((s) => s.pause);
	const isPlaying = useApp((s) => s.screen === "playing");
	const isCoop = useApp((s) => s.game?.kind === "coop");
	if (!isPlaying) return null;
	return (
		<button type="button" className="pause" onClick={pause}>
			<span>{isCoop ? "Menu" : "Pause"}</span>
			<KeyCaps
				text={PAUSE_COMMAND.text}
				typed={typedOf(typing, PAUSE_COMMAND)}
				size="tiny"
			/>
			<kbd>Esc</kbd>
		</button>
	);
}

export function Hud({ runtime }: { runtime: GameRuntime }) {
	const hud = useApp((s) => s.hud);
	const camera = useApp((s) => s.cameraMode);
	const code = useApp((s) =>
		s.game?.kind === "coop" ? s.game.link.code : null,
	);
	const online = useApp((s) => s.online);
	const health = Math.max(0, hud.hp / hud.maxHp);
	return (
		<div className="hud">
			<div className="hud-left">
				<div className="health" style={{ "--health": health } as CSSProperties}>
					<span>{Math.ceil(hud.hp)}</span>
				</div>
				<div className="stat">
					<b>{hud.score.toLocaleString()}</b> score
				</div>
				{hud.team.map((mate) => (
					<TeammateRow key={mate.id} {...mate} />
				))}
			</div>
			<div className="hud-right">
				<PauseButton runtime={runtime} />
				<div className="stat">
					wave <b>{hud.wave}</b>
				</div>
				<div className="stat">
					<b>{Math.round(hud.wpm)}</b> wpm ·{" "}
					<b>{Math.round(hud.accuracy * 100)}%</b>
				</div>
				<div className="stat dim">
					{CAMERA_NAMES[camera]} <kbd>Tab</kbd>
				</div>
				{code && (
					<div className="stat">
						room <b>{code}</b>
					</div>
				)}
				{!online && <div className="stat offline">Reconnecting…</div>}
			</div>
		</div>
	);
}

export function Banner() {
	const banner = useApp((s) => s.banner);
	return banner ? (
		<div key={banner.id} className="banner">
			{banner.text}
		</div>
	) : null;
}
