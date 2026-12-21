export interface Vec {
	x: number;
	y: number;
}

export const vec = (x: number, y: number): Vec => ({ x, y });
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export const angleTo = (from: Vec, to: Vec) =>
	Math.atan2(to.y - from.y, to.x - from.x);

/** How far apart two headings are, from 0 to π. */
export const angleBetween = (a: number, b: number) =>
	Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Distance from point p to segment ab. */
export function distToSegment(p: Vec, a: Vec, b: Vec): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const len2 = dx * dx + dy * dy;
	const t =
		len2 === 0
			? 0
			: Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
	return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
