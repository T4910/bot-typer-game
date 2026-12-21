import { useApp } from "../game/store";
import { TypedButton, TypedScreen } from "./TypedScreen";

function SoundToggle() {
	const muted = useApp((s) => s.muted);
	const toggleSound = useApp((s) => s.toggleSound);
	return (
		<TypedButton word={muted ? "unmute" : "mute"} onSelect={toggleSound}>
			Sound is {muted ? "off" : "on"}
		</TypedButton>
	);
}

export function Menu() {
	const startSingle = useApp((s) => s.startSingle);
	const openLobby = useApp((s) => s.openLobby);
	return (
		<TypedScreen className="menu">
			<h1>
				Bot<span>Typer</span>
			</h1>
			<p className="tagline">Type to move. Type to shoot. Don't get clawed.</p>
			<div className="buttons">
				<TypedButton word="single" onSelect={startSingle}>
					Single player
				</TypedButton>
				<TypedButton word="coop" onSelect={() => openLobby()}>
					Co-op
				</TypedButton>
				<SoundToggle />
			</div>
			<ul className="help">
				<li>Type a button's word to press it, or click it</li>
				<li>Type a word on the floor to walk there</li>
				<li>Type an enemy's words to shoot it — three and it's scrap</li>
				<li>
					Mistyped? <kbd>Space</kbd> clears it all
				</li>
				<li>
					<kbd>Tab</kbd> camera · <kbd>Esc</kbd> pause
				</li>
			</ul>
		</TypedScreen>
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
		<TypedScreen className="overlay">
			<h2>{isTeamPlaying ? "Menu" : "Paused"}</h2>
			{isTeamPlaying && <p className="tagline">Your team is still playing.</p>}
			{pausedBy !== null && (
				<p className="tagline">{pausedBy} paused the game for everyone.</p>
			)}
			<div className="buttons">
				<TypedButton word="resume" onSelect={resume}>
					{pausedBy === null ? "Resume" : "Resume for everyone"}
				</TypedButton>
				{isTeamPlaying && (
					<TypedButton word="pause" onSelect={pauseTeam}>
						Pause for everyone
					</TypedButton>
				)}
				<SoundToggle />
				<TypedButton word="quit" onSelect={quit}>
					Quit to menu
				</TypedButton>
			</div>
		</TypedScreen>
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
		<TypedScreen className="overlay">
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
				<TypedButton word="again" onSelect={playAgain}>
					Play again
				</TypedButton>
				<TypedButton word="menu" onSelect={quit}>
					Menu
				</TypedButton>
			</div>
		</TypedScreen>
	);
}
