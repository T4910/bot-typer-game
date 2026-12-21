interface Point {
	readonly x: number;
	readonly y: number;
}

interface Size {
	readonly width: number;
	readonly height: number;
}

export interface EdgePin extends Point {
	/** Screen angle from the centre towards the point, in radians. */
	readonly angle: number;
}

/** Keeps the largest label that `.label.pinned` allows, and its arrow, on screen. */
export const ENEMY_INSET: Point = { x: 84, y: 64 };
/** Keeps a teammate's tag and arrow clear of that label. */
export const MATE_INSET: Point = { x: 240, y: 166 };

/**
 * Where the line from the screen's centre to an off-screen point meets a border
 * `inset` pixels in, or two thirds of the way to the centre if the screen is too small for that.
 */
export function pinToEdge(point: Point, size: Size, inset: Point): EdgePin {
	const cx = size.width / 2;
	const cy = size.height / 2;
	const angle = Math.atan2(point.y - cy, point.x - cx);
	const reach = Math.min(
		Math.max(cx - inset.x, cx / 3) / Math.abs(Math.cos(angle)),
		Math.max(cy - inset.y, cy / 3) / Math.abs(Math.sin(angle)),
	);
	return {
		x: cx + Math.cos(angle) * reach,
		y: cy + Math.sin(angle) * reach,
		angle,
	};
}
