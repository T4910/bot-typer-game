import { type Vec, vec } from "./vec";

export const pointAlong = (from: Vec, to: Vec, t: number): Vec =>
	vec(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);

/** Fraction along `from → to` where it first touches the circle, or null if it misses. */
export function firstCircleHit(
	from: Vec,
	to: Vec,
	center: Vec,
	radius: number,
): number | null {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const fx = from.x - center.x;
	const fy = from.y - center.y;
	const startInside = fx * fx + fy * fy - radius * radius;
	if (startInside <= 0) return 0;
	const a = dx * dx + dy * dy;
	if (a === 0) return null;
	const b = 2 * (fx * dx + fy * dy);
	const discriminant = b * b - 4 * a * startInside;
	if (discriminant < 0) return null;
	const t = (-b - Math.sqrt(discriminant)) / (2 * a);
	return t >= 0 && t <= 1 ? t : null;
}
