/** Units: tiles and seconds. */
export const CONFIG = {
	tickRate: 30,

	/** In chunks. */
	city: {
		windowReach: 1,
		boundedReach: 1,
	},

	floorWords: {
		reach: 14,
		keepReach: 17,
		nearby: 6.75,
	},

	player: {
		maxHp: 100,
		radius: 0.35,
		speed: 3.2,
		regenDelay: 4,
		regenPerSecond: 5,
		faceTargetFor: 0.5,
		reviveRange: 5.5,
		reviveHp: 50,
	},

	enemy: {
		knockback: 0.4,
		stun: 0.25,
		directChaseRange: 3,
		recallDistance: 31,
		chaseWalk: 45,
		pincer: {
			words: 3,
			radius: 0.42,
			speed: { 1: 1.4, 2: 1.6, 3: 1.85 },
			reach: 0.15,
			hitReach: 0.35,
			windup: 0.35,
			cooldown: 0.9,
			interruptedCooldown: 0,
			damage: 10,
			playerKnockback: 0.35,
		},
		gunner: {
			words: 3,
			radius: 0.4,
			speed: { 1: 1.2, 2: 1.3, 3: 1.4 },
			minRange: 3.5,
			maxRange: 6.5,
			aimTime: 1.0,
			cooldown: 3.0,
			interruptedCooldown: 1.0,
		},
		jammer: {
			words: 3,
			radius: 0.42,
			speed: { 1: 1.0, 2: 1.0, 3: 1.0 },
			standOff: 4,
			zone: 15,
			projectRange: 12,
			projectEvery: 4,
			maxHolograms: 3,
			interruptedCooldown: 0,
		},
		runner: {
			words: 1,
			radius: 0.25,
			speed: { 1: 2.8, 2: 2.8, 3: 2.8 },
			reach: 0.15,
			hitReach: 0.35,
			windup: 0.133,
			cooldown: 0.4,
			interruptedCooldown: 0,
			damage: 5,
			playerKnockback: 0,
		},
	},

	bullet: {
		speed: 6,
		radius: 0.1,
		ttl: 4,
		damage: 15,
	},

	wave: {
		breakTime: 4,
		firstWaveDelay: 2,
		baseCount: 1,
		countPerWave: 2,
		extraPerTeammate: 0.5,
		maxAliveBase: 10,
		maxAlivePerPlayer: 2,
		spawnInterval: { start: 4.5, perWave: 0.4, min: 0.5 },
		gunnerShare: { fromWave: 2, perWave: 0.08, max: 0.4 },
		swarmShare: { fromWave: 3, perWave: 0.15, max: 0.25 },
		swarm: {
			size: 3,
			growsEvery: 3,
			maxSize: 5,
			spawnInterval: 0.6,
			sides: 3,
			minAngle: Math.PI / 3,
		},
		jammerShare: { fromWave: 5, perWave: 0.05, max: 0.1 },
		tier2: { fromWave: 3, perWave: 0.15, max: 0.6 },
		tier3: { fromWave: 5, perWave: 0.06, max: 0.3 },
		portalClearance: 0.9,
		portalDistance: { min: 9, max: 30 },
		portalChoices: 3,
	},

	score: {
		perLetter: 10,
		killBonusPerTier: 50,
		baseMultiplier: 0.5,
	},

	input: {
		maxTyposPerWord: 200,
		lettersPerSecond: 20,
		burstLetters: 40,
	},
} as const;

export type Tier = 1 | 2 | 3;
export type EnemyKind = "pincer" | "gunner" | "runner" | "jammer";
