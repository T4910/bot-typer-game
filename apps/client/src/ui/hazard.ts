export interface Box {
	readonly width: number;
	readonly height: number;
}

export interface Tab {
	readonly left: number;
	readonly width: number;
	/** How far down the panel ends and the tab carries on alone. */
	readonly from: number;
}

const INSET = 4;
const CORNER = 18;
const TAB_CORNER = 13;
const INNER_CORNER = 8;

const turn = (radius: number, x: number, y: number, sweep: 0 | 1 = 1) =>
	`A${radius} ${radius} 0 0 ${sweep} ${x} ${y}`;

/** The outline of a rounded panel, with an optional narrower tab hanging from its bottom edge. */
export function hazardOutline(box: Box, tab: Tab | null): string {
	const right = box.width - INSET;
	const end = box.height - INSET;
	const bottom = tab ? tab.from : end;
	const bottomEdge = tab
		? tabEdge(tab.left + INSET, tab.left + tab.width - INSET, bottom, end)
		: "";
	return [
		`M${INSET + CORNER} ${INSET}H${right - CORNER}`,
		turn(CORNER, right, INSET + CORNER),
		`V${bottom - CORNER}`,
		turn(CORNER, right - CORNER, bottom),
		bottomEdge,
		`H${INSET + CORNER}`,
		turn(CORNER, INSET, bottom - CORNER),
		`V${INSET + CORNER}`,
		turn(CORNER, INSET + CORNER, INSET),
		"Z",
	].join("");
}

const tabEdge = (left: number, right: number, top: number, end: number) =>
	[
		`H${right + INNER_CORNER}`,
		turn(INNER_CORNER, right, top + INNER_CORNER, 0),
		`V${end - TAB_CORNER}`,
		turn(TAB_CORNER, right - TAB_CORNER, end),
		`H${left + TAB_CORNER}`,
		turn(TAB_CORNER, left, end - TAB_CORNER),
		`V${top + INNER_CORNER}`,
		turn(INNER_CORNER, left - INNER_CORNER, top, 0),
	].join("");
