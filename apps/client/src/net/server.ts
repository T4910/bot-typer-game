import { DEFAULT_PORT } from "@bot-typer/protocol";

const HOSTED_URL = import.meta.env.VITE_SERVER_URL;

export const serverUrl = () =>
	HOSTED_URL || `${location.protocol}//${location.hostname}:${DEFAULT_PORT}`;

/** A hosted server sleeps when nobody is playing, and takes about a minute to wake. */
const WAKE_TIME = HOSTED_URL ? 120_000 : 0;
const TRY_TIME = 15_000;
const RETRY_DELAY = 2000;
const SLOW_AFTER = 3000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const isServerAwake = () =>
	fetch(`${serverUrl()}/__healthcheck`, {
		signal: AbortSignal.timeout(TRY_TIME),
	}).then(
		(response) => response.ok,
		() => false,
	);

/** Any request wakes a sleeping server, so there is no answer to wait for. */
export const startWakingServer = () => void isServerAwake();

/** Resolves once the server answers or there is no point in waiting longer. */
export async function wakeServer(onSlow: () => void, wakeTime = WAKE_TIME) {
	const deadline = Date.now() + wakeTime;
	const slow = setTimeout(onSlow, SLOW_AFTER);
	while (!(await isServerAwake()) && Date.now() < deadline)
		await wait(RETRY_DELAY);
	clearTimeout(slow);
}
