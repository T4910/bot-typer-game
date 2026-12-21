/** Seeded PRNG (mulberry32). Never use Math.random in the sim. */
export interface Rng {
	/** Float in [0, 1). */
	next(): number;
	/** Integer in [0, n). */
	int(n: number): number;
	pick<T>(items: readonly T[]): T;
	shuffle<T>(items: T[]): T[];
}

export function createRng(seed: number): Rng {
	let a = seed >>> 0;
	const next = () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	const int = (n: number) => Math.floor(next() * n);
	return {
		next,
		int,
		pick(items) {
			if (items.length === 0) throw new Error("pick from empty list");
			return items[int(items.length)] as (typeof items)[number];
		},
		shuffle(items) {
			for (let i = items.length - 1; i > 0; i--) {
				const j = int(i + 1);
				const tmp = items[i] as (typeof items)[number];
				items[i] = items[j] as (typeof items)[number];
				items[j] = tmp;
			}
			return items;
		},
	};
}

/** Turn any string (e.g. a room seed) into a 32-bit seed. */
export function hashSeed(input: string): number {
	let h = 2166136261;
	for (let i = 0; i < input.length; i++) {
		h ^= input.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}
