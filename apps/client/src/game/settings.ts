type Setting = "name" | "muted";

const keyOf = (setting: Setting) => `bot-typer-${setting}`;

/** Null if it was never saved or the browser blocks storage. */
export function loadSetting(setting: Setting): string | null {
	try {
		return localStorage.getItem(keyOf(setting));
	} catch {
		return null;
	}
}

export function saveSetting(setting: Setting, value: string) {
	try {
		localStorage.setItem(keyOf(setting), value);
	} catch {
		// Blocked storage only means the choice isn't remembered.
	}
}
