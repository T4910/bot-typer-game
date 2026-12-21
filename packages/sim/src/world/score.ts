import { CONFIG } from "../config";
import type { Player } from "./state";

export function accuracy({
	lettersTyped,
	typos,
}: Pick<Player, "lettersTyped" | "typos">): number {
	const total = lettersTyped + typos;
	return total === 0 ? 1 : lettersTyped / total;
}

export function award(player: Player, letters: number, killedTier: number) {
	const multiplier = CONFIG.score.baseMultiplier + accuracy(player);
	player.score += Math.round(letters * CONFIG.score.perLetter * multiplier);
	if (killedTier > 0) {
		player.kills++;
		player.score += Math.round(
			killedTier * CONFIG.score.killBonusPerTier * multiplier,
		);
	}
}
