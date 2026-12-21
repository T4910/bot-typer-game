import { describe, expect, it } from "vitest";
import { hazardOutline } from "./hazard";

const pointsOf = (path: string) =>
	[...path.matchAll(/[HV](-?[\d.]+)/g)].map((m) => Number(m[1]));

describe("hazardOutline", () => {
	it("stays inside its box", () => {
		const path = hazardOutline(
			{ width: 300, height: 120 },
			{ left: 50, width: 200, from: 70 },
		);
		expect(Math.min(...pointsOf(path))).toBeGreaterThanOrEqual(0);
		expect(Math.max(...pointsOf(path))).toBeLessThanOrEqual(300);
	});

	it("only goes round a tab that exists", () => {
		const box = { width: 300, height: 120 };
		const tab = { left: 50, width: 200, from: 70 };
		expect(hazardOutline(box, null).length).toBeLessThan(
			hazardOutline(box, tab).length,
		);
	});
});
