import { parseRoomCode } from "@bot-typer/protocol";
import { type FormEvent, useEffect, useState } from "react";
import { loadSetting, saveSetting } from "../game/settings";
import { useApp } from "../game/store";
import type { RoomRequest } from "../net/connect";
import { joinCoop } from "../net/joinCoop";
import { isServerAwake } from "../net/server";

export function Lobby() {
	const connecting = useApp((s) => s.connecting);
	const notice = useApp((s) => s.notice);
	const quit = useApp((s) => s.quit);
	const [name, setName] = useState(() => loadSetting("name") ?? "");
	const [codeText, setCodeText] = useState("");
	const code = parseRoomCode(codeText);

	// Asking wakes a sleeping server while the player is still typing their name.
	useEffect(() => void isServerAwake(), []);

	const join = (request: RoomRequest) => {
		saveSetting("name", name);
		void joinCoop(request, name);
	};
	const joinByCode = (event: FormEvent) => {
		event.preventDefault();
		if (code) join({ kind: "code", code });
	};

	return (
		<div className="screen menu">
			<h2>Co-op</h2>
			<div className="lobby">
				<label>
					Your name
					<input
						value={name}
						maxLength={16}
						placeholder="Bot"
						autoComplete="off"
						onChange={(e) => setName(e.target.value)}
					/>
				</label>
				<button
					type="button"
					disabled={connecting}
					onClick={() => join({ kind: "quick" })}
				>
					Quick play
				</button>
				<button
					type="button"
					disabled={connecting}
					onClick={() => join({ kind: "create" })}
				>
					Create a private room
				</button>
				<form onSubmit={joinByCode}>
					<label>
						Room code
						<input
							className="code"
							value={codeText}
							maxLength={8}
							autoComplete="off"
							onChange={(e) => setCodeText(e.target.value)}
						/>
					</label>
					<button type="submit" disabled={connecting || !code}>
						Join
					</button>
				</form>
				<p className="notice" role="status">
					{notice ?? (connecting ? "Connecting…" : null)}
				</p>
				<button type="button" onClick={quit}>
					Back
				</button>
			</div>
		</div>
	);
}
