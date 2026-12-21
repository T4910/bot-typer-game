import type { EnemyKind, Tier } from "../config";
import type { Vec } from "../vec";

export type DamageSource = "claw" | "bite" | "slam" | "bullet" | "blast";

export type GameEvent =
	| {
			readonly type: "playerMoved";
			readonly playerId: string;
			readonly to: Vec;
	  }
	| {
			readonly type: "shot";
			readonly playerId: string;
			readonly enemyId: string;
			readonly wordId: string;
			readonly from: Vec;
			readonly to: Vec;
	  }
	| {
			readonly type: "enemyDied";
			readonly enemyId: string;
			readonly kind: EnemyKind;
			readonly tier: Tier;
			readonly pos: Vec;
			/** Null when the enemy died of its own attack. */
			readonly playerId: string | null;
	  }
	| {
			readonly type: "hologramVanished";
			readonly enemyId: string;
			readonly projectedBy: string;
			readonly pos: Vec;
	  }
	| {
			readonly type: "enemySpawned";
			readonly enemyId: string;
			readonly projectedBy: string | null;
			/** Where the titan lies that this enemy jumped out of. */
			readonly releasedFrom: Vec | null;
			readonly pos: Vec;
	  }
	| {
			readonly type: "exploded";
			readonly enemyId: string;
			readonly pos: Vec;
	  }
	| { readonly type: "blasted"; readonly enemyId: string }
	| { readonly type: "strikeStart"; readonly enemyId: string }
	| { readonly type: "slammed"; readonly enemyId: string }
	| { readonly type: "titanOpened"; readonly pos: Vec }
	| {
			readonly type: "aimStart";
			readonly enemyId: string;
			readonly from: Vec;
			readonly to: Vec;
	  }
	| {
			readonly type: "fired";
			readonly enemyId: string;
			readonly bulletId: string;
	  }
	| {
			readonly type: "bulletEnded";
			readonly bulletId: string;
			readonly pos: Vec;
			readonly hitPlayerId: string | null;
	  }
	| {
			readonly type: "playerHit";
			readonly playerId: string;
			readonly damage: number;
			readonly source: DamageSource;
			readonly from: Vec;
	  }
	| { readonly type: "playerDowned"; readonly playerId: string }
	| {
			readonly type: "playerRevived";
			readonly playerId: string;
			readonly by: string;
	  }
	| { readonly type: "stickyStarted"; readonly playerId: string }
	| { readonly type: "stickyFailed"; readonly playerId: string }
	| {
			readonly type: "stickyBlast";
			readonly playerId: string;
			readonly pos: Vec;
	  }
	| { readonly type: "waveStarted"; readonly wave: number }
	| { readonly type: "waveCleared"; readonly wave: number }
	| { readonly type: "gameOver" };
