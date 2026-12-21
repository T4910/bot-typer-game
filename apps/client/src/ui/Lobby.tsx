import { parseRoomCode } from "@bot-typer/protocol";
import { type FormEvent, useEffect, useState } from "react";
import { loadSetting, saveSetting } from "../game/settings";
import { useApp } from "../game/store";
import type { RoomRequest } from "../net/connect";
import { joinCoop } from "../net/joinCoop";
import { startWakingServer } from "../net/server";
import { TypedButton, TypedField, TypedScreen } from "./TypedScreen";

export function Lobby() {
	const connecting = useApp((s) => s.connecting);
	const notice = useApp((s) => s.notice);
	const quit = useApp((s) => s.quit);
	const [name, setName] = useState(() => loadSetting("name") ?? "");
	const [codeText, setCodeText] = useState("");
	const code = parseRoomCode(codeText);

	useEffect(startWakingServer, []);

	const join = (request: RoomRequest) => {
		saveSetting("name", name);
		void joinCoop(request, name);
	};
	const joinByCode = () => {
		if (code && !connecting) join({ kind: "code", code });
	};
	const submitCode = (event: FormEvent) => {
		event.preventDefault();
		joinByCode();
	};

	return (
		<TypedScreen className="menu">
			<h2>Co-op</h2>
			<div className="lobby">
				<TypedField
					word="name"
					label="Your name"
					value={name}
					maxLength={16}
					placeholder="Bot"
					leaveOnEnter
					onValue={setName}
				/>
				<div className="buttons">
					<TypedButton
						word="quick"
						disabled={connecting}
						onSelect={() => join({ kind: "quick" })}
					>
						Quick play
					</TypedButton>
					<TypedButton
						word="private"
						disabled={connecting}
						onSelect={() => join({ kind: "create" })}
					>
						Create a private room
					</TypedButton>
				</div>
				<form onSubmit={submitCode}>
					<TypedField
						word="code"
						label="Room code"
						className="code"
						value={codeText}
						maxLength={8}
						onValue={setCodeText}
					/>
					<TypedButton
						word="join"
						disabled={connecting || !code}
						onSelect={joinByCode}
					>
						Join
					</TypedButton>
				</form>
				<p className="notice" role="status">
					{notice ?? (connecting ? "Connecting…" : null)}
				</p>
				<div className="buttons">
					<TypedButton word="back" onSelect={quit}>
						Back
					</TypedButton>
				</div>
			</div>
		</TypedScreen>
	);
}
