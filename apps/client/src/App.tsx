import { lazy, Suspense, useEffect } from "react";
import { useApp } from "./game/store";
import { assetUrl } from "./scene/robot";
import { Lobby } from "./ui/Lobby";
import { Menu } from "./ui/Screens";

const GameView = lazy(() =>
	import("./ui/GameView").then((m) => ({ default: m.GameView })),
);

async function loadApprovedModels(): Promise<string[]> {
	try {
		const response = await fetch(assetUrl("models/approved.json"), {
			cache: "no-cache",
		});
		if (!response.ok) return [];
		const body: unknown = await response.json();
		const approved = (body as { approved?: unknown }).approved;
		return Array.isArray(approved)
			? approved.filter((m): m is string => typeof m === "string")
			: [];
	} catch {
		return [];
	}
}

export function App() {
	const screen = useApp((s) => s.screen);
	const run = useApp((s) => s.run);
	const game = useApp((s) => s.game);

	useEffect(() => {
		void loadApprovedModels().then(useApp.getState().setApprovedModels);
	}, []);

	if (screen === "lobby") return <Lobby />;
	if (screen === "menu" || !game) return <Menu />;
	return (
		<Suspense fallback={<div className="screen menu">Loading…</div>}>
			<GameView key={run} game={game} />
		</Suspense>
	);
}
