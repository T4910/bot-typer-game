import { useApp } from "../game/store";

function SoundToggle() {
	const muted = useApp((s) => s.muted);
	const toggleSound = useApp((s) => s.toggleSound);
	return (
		<button type="button" aria-pressed={!muted} onClick={toggleSound}>
			Sound {muted ? "off" : "on"}
		</button>
	);
}

export function Menu() {
	const startSingle = useApp((s) => s.startSingle);
	const openLobby = useApp((s) => s.openLobby);
	return (
		<div className="screen menu">
			<h1>
				Bot<span>Typer</span>
			</h1>
			<p className="tagline">Type to move. Type to shoot. Don't get clawed.</p>
			<div className="buttons">
				<button type="button" onClick={startSingle}>
					Single player
				</button>
				<button type="button" onClick={() => openLobby()}>
					Co-op
				</button>
				<SoundToggle />
			</div>
			<ul className="help">
				<li>Type a word on the floor to walk there</li>
				<li>Type an enemy's words to shoot it — three and it's scrap</li>
				<li>
					Mistyped? <kbd>Space</kbd> clears it all
				</li>
				<li>
					<kbd>Tab</kbd> camera · <kbd>Esc</kbd> pause
				</li>
			</ul>
		</div>
	);
}

export function PauseScreen() {
	const resume = useApp((s) => s.resume);
	const pauseTeam = useApp((s) => s.pauseTeam);
	const quit = useApp((s) => s.quit);
	const pausedBy = useApp((s) => s.pausedBy);
	const isTeamPlaying = useApp(
		(s) => s.game?.kind === "coop" && s.pausedBy === null,
	);
	return (
		<div className="screen overlay">
			<h2>{isTeamPlaying ? "Menu" : "Paused"}</h2>
			{isTeamPlaying && <p className="tagline">Your team is still playing.</p>}
			{pausedBy !== null && (
				<p className="tagline">{pausedBy} paused the game for everyone.</p>
			)}
			<div className="buttons">
				<button type="button" onClick={resume}>
					{pausedBy === null ? "Resume" : "Resume for everyone"}
				</button>
				{isTeamPlaying && (
					<button type="button" onClick={pauseTeam}>
						Pause for everyone
					</button>
				)}
				<SoundToggle />
				<button type="button" onClick={quit}>
					Quit to menu
				</button>
			</div>
		</div>
	);
}

export function Results() {
	const hud = useApp((s) => s.hud);
	const playAgain = useApp((s) => s.playAgain);
	const quit = useApp((s) => s.quit);
	const stats = [
		["Score", hud.score.toLocaleString()],
		["Wave", String(hud.wave)],
		["Kills", String(hud.kills)],
		["WPM", String(Math.round(hud.wpm))],
		["Accuracy", `${Math.round(hud.accuracy * 100)}%`],
	];
	return (
		<div className="screen overlay">
			<h2>Scrapped</h2>
			<dl className="results">
				{stats.map(([name, value]) => (
					<div key={name}>
						<dt>{name}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			<div className="buttons">
				<button type="button" onClick={playAgain}>
					Play again
				</button>
				<button type="button" onClick={quit}>
					Menu
				</button>
			</div>
		</div>
	);
}
