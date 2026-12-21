import type { CSSProperties } from "react";
import { type Teammate, useApp } from "../game/store";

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

export function Hud() {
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
				<div className="stat">
					wave <b>{hud.wave}</b>
				</div>
				<div className="stat">
					<b>{Math.round(hud.wpm)}</b> wpm ·{" "}
					<b>{Math.round(hud.accuracy * 100)}%</b>
				</div>
				<div className="stat dim">
					{CAMERA_NAMES[camera]} <kbd>Tab</kbd> · <kbd>Esc</kbd> menu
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
