import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
	return (
		<svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
			{children}
		</svg>
	);
}

export function SoundIcon({ muted }: { muted: boolean }) {
	return (
		<Icon>
			<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" />
			{muted ? (
				<path d="m16 9.5 5 5m0-5-5 5" />
			) : (
				<path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />
			)}
		</Icon>
	);
}

export function QuitIcon() {
	return (
		<Icon>
			<path d="M13.5 4H6v16h7.5M10.5 12H21m-4-4 4 4-4 4" />
		</Icon>
	);
}
