import { useApp } from "../game/store";
import { QuitIcon, SoundIcon } from "./icons";
import { TypedButton, TypedIconButton, TypedScreen } from "./TypedScreen";

function SoundToggle() {
	const muted = useApp((s) => s.muted);
	const toggleSound = useApp((s) => s.toggleSound);
	return (
		<TypedIconButton
			word={muted ? "unmute" : "mute"}
			label={muted ? "Unmute sound" : "Mute sound"}
			icon={<SoundIcon muted={muted} />}
			onSelect={toggleSound}
		/>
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
				<TypedButton
					word="single"
					onSelect={startSingle}
					label="Single player"
				/>
				<TypedButton word="coop" onSelect={() => openLobby()} label="Co-op" />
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
			<div className="pause-choices">
				<SoundToggle />
				<div className="main-choices">
					<TypedButton
						word="resume"
						label={pausedBy === null ? "Resume" : "Resume for everyone"}
						onSelect={resume}
					/>
					{isTeamPlaying && (
						<TypedButton
							word="pause"
							label="Pause for everyone"
							onSelect={pauseTeam}
						/>
					)}
				</div>
				<TypedIconButton
					word="quit"
					label="Quit to menu"
					icon={<QuitIcon />}
					onSelect={quit}
				/>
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
				<TypedButton word="again" onSelect={playAgain} label="Play again" />
				<TypedButton word="menu" onSelect={quit} label="Main menu" />
			</div>
		</TypedScreen>
	);
}
