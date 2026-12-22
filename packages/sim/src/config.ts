/** Units: tiles and seconds. */
export const CONFIG = {
	tickRate: 30,

	/** In chunks. */
	city: {
		windowReach: 2,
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
		pushShare: 0.3,
		speed: 3.2,
		regenDelay: 4,
		regenPerSecond: 5,
		faceTargetFor: 0.5,
		reviveRange: 5.5,
		reviveHp: 50,
	},

	enemy: {
		stun: 0.25,
		directChaseRange: 3,
		recallDistance: 27,
		/** With this many enemies out, those left off-screen behind running players for a while are moved to a portal ahead. */
		trail: {
			crowd: 5,
			distance: 13,
			behind: Math.PI / 2,
			after: 1.5,
			/** Players' way is judged this many waypoints along their route, so a nudge doesn't swing it. */
			headingSteps: 4,
			/** A runner is sent after the players for each enemy of a trail moved ahead, up to this many each wave. */
			runnersPerWave: 6,
		},
		/** Some of these keep coming for as long as they can find a way to the players. */
		followers: { kinds: ["jammer", "titan"], share: 0.4 },
		chaseWalk: 45,
		pincer: {
			words: 3,
			knockback: 0.4,
			pushShare: 0.7,
			radius: 0.42,
			speed: { 1: 1.4, 2: 1.6, 3: 1.85 },
			reach: 0.15,
			hitReach: 0.35,
			windup: 0.35,
			cooldown: 0.9,
			interruptedCooldown: 0,
			damage: 10,
			hitsEveryone: false,
			playerKnockback: 0.35,
		},
		gunner: {
			words: 3,
			knockback: 0.4,
			pushShare: 0.7,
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
			knockback: 0.4,
			pushShare: 0.7,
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
			knockback: 0.4,
			pushShare: 0.7,
			radius: 0.25,
			speed: { 1: 2.8, 2: 2.8, 3: 2.8 },
			reach: 0.15,
			hitReach: 0.35,
			windup: 0.133,
			cooldown: 0.4,
			interruptedCooldown: 0,
			damage: 5,
			/** The chance of wearing out after one bite, two, three or four. */
			biteOdds: [0.85, 0.1, 0.03, 0.02],
			/** A shot runner always blows up, stripping a word off the enemies beside it; a worn-out one sometimes does, and then hurts players too. */
			explosion: { radius: 1.5, damage: 10, wornOutChance: 0.3 },
			hitsEveryone: false,
			playerKnockback: 0,
		},
		titan: {
			words: 5,
			knockback: 0,
			pushShare: 0.05,
			radius: 1.45,
			speed: { 1: 0.8, 2: 0.8, 3: 0.8 },
			reach: 0.4,
			hitReach: 1.2,
			windup: 0.8,
			cooldown: 1.5,
			interruptedCooldown: 1.0,
			damage: 25,
			hitsEveryone: true,
			playerKnockback: 0.6,
			slamRecovery: 1.0,
			gun: { minRange: 3, maxRange: 14, aimTime: 1.0, cooldown: 2.5 },
			passengers: ["pincer", "pincer", "pincer", "pincer", "gunner"],
			passengerStun: 1.5,
			opensAfter: 1.55,
			landing: { distance: 2.4, reach: 4, clearance: 0.9 },
		},
	},

	sticky: {
		wavesPerCharge: 3,
		maxHp: 40,
		nearEnemies: 3,
		nearRange: 5,
		blastRadius: 12,
		coopTimeLimit: 12,
		pushShare: 0.01,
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
			/** While a jammer is about, runners come in at the edge of its zone, where there is room. */
			rim: { band: 2, playerGap: 6 },
		},
		/** Jammers and titans each wave: `first` from `fromWave`, one more every `growsEvery` waves, up to `max`. */
		titan: { fromWave: 5, first: 2, growsEvery: 2, max: 6, clearance: 2.2 },
		/** Two jammers may be out together when the first one rolls `pairChance`. */
		jammer: {
			fromWave: 3,
			first: 2,
			growsEvery: 2,
			max: 6,
			maxOut: 2,
			pairChance: 0.3,
		},
		tier2: { fromWave: 3, perWave: 0.15, max: 0.6 },
		tier3: { fromWave: 5, perWave: 0.06, max: 0.3 },
		portalClearance: 0.9,
		portalDistance: { min: 9, max: 25 },
		portalChoices: 3,
		/** A player who lingers this close to a portal during a wave draws extra enemies out of it, besides the wave's own: a titan `titanChance` of the time where one fits. */
		linger: { reach: 4, after: 3, chancePerSecond: 0.5, titanChance: 0.25 },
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
export type EnemyKind = "pincer" | "gunner" | "runner" | "jammer" | "titan";
