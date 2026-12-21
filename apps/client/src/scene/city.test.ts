import {
	boundedCity,
	type EnemyView,
	endlessCity,
	type PlayerView,
	type Tower,
	tileOf,
	vec,
} from "@bot-typer/sim";
import { OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { testRuntime } from "../game/test-runtime";
import { chunkKey, chunksAround, edgeBarriers } from "./chunks";
import {
	botsInView,
	hidesBot,
	isOnScreen,
	type Viewpoint,
	viewpointOf,
} from "./seeThrough";

describe("chunksAround", () => {
	it("surrounds the player, keeping the chunks already drawn", () => {
		const map = endlessCity(3, vec(0, 0));
		const before = chunksAround(map, vec(5, 5));
		const after = chunksAround(map, vec(37, 5), before);
		expect(after).toHaveLength(25);
		expect(new Set(after.map(chunkKey)).size).toBe(25);
		expect(after.filter((c) => before.includes(c))).toHaveLength(20);
	});

	it("draws only scenery past the edge of a bounded map", () => {
		const map = boundedCity(3);
		const chunks = chunksAround(map, vec(0, 0));
		const inPlay = chunks.filter((c) =>
			c.scenery.some((p) => p.piece === "portal" || p.piece === "slot_marker"),
		);
		expect(chunks).toHaveLength(25);
		expect(inPlay.map(chunkKey).sort()).toEqual(
			["-32,-32", "-32,0", "0,-32", "0,0"].sort(),
		);
	});
});

describe("edgeBarriers", () => {
	it("rings a bounded map from just outside it, corners included", () => {
		const map = boundedCity(3);
		const { x, y } = map.origin;
		const closed = new Set(
			edgeBarriers(map).flatMap(({ pos, turns }) =>
				[-0.5, 0.5].map((d) => {
					const tile = tileOf(
						turns === 0 ? vec(pos.x + d, pos.y) : vec(pos.x, pos.y + d),
					);
					return `${tile.x},${tile.y}`;
				}),
			),
		);
		expect(closed.size).toBe(2 * (map.width + map.height) + 4);
		for (let i = -1; i <= map.width; i++) {
			expect(closed).toContain(`${x + i},${y - 1}`);
			expect(closed).toContain(`${x + i},${y + map.height}`);
			expect(closed).toContain(`${x - 1},${y + i}`);
			expect(closed).toContain(`${x + map.width},${y + i}`);
		}
	});

	it("leaves the endless city open", () => {
		expect(edgeBarriers(endlessCity(3, vec(0, 0)))).toEqual([]);
	});
});

describe("hidesBot", () => {
	const towerAt = (x: number, y: number): Tower => ({
		center: vec(x, y),
		w: 6,
		h: 6,
		top: 12,
		parts: [],
	});
	const bot = vec(0, 0);
	const isoCamera = new OrthographicCamera(-10, 10, 10, -10);
	isoCamera.position.set(35, 35, 35);
	isoCamera.lookAt(0, 0, 0);
	const iso = viewpointOf(isoCamera);
	const chase: Viewpoint = {
		position: new Vector3(0, 3.6, 5.5),
		towardsCamera: null,
	};

	it("is true for a tower between the bot and the camera", () => {
		expect(hidesBot(towerAt(6, 6), bot, iso)).toBe(true);
	});

	it("is false for a tower that only hides ground near the bot", () => {
		expect(hidesBot(towerAt(12, 2), bot, iso)).toBe(false);
		expect(hidesBot(towerAt(-6, -6), bot, iso)).toBe(false);
	});

	it("is false once the view passes over the roof", () => {
		expect(hidesBot(towerAt(20, 20), bot, iso)).toBe(false);
	});

	it("follows the view, not the middle of the screen, for bots off to the side", () => {
		const aside = vec(-9, 9);
		expect(hidesBot(towerAt(-3, 15), aside, iso)).toBe(true);
		expect(hidesBot(towerAt(5, 14), aside, iso)).toBe(false);
	});

	it("is true as soon as the bot's legs would be covered", () => {
		expect(hidesBot(towerAt(3.5, 5), bot, chase)).toBe(true);
		expect(hidesBot(towerAt(4, 5), bot, chase)).toBe(false);
	});
});

describe("bots on screen", () => {
	const camera = new PerspectiveCamera(60, 1, 0.1, 400);
	camera.position.set(0, 3.6, 5.5);
	camera.lookAt(0, 0, -3);
	camera.updateMatrixWorld();

	it("tells bots in view from those beside and behind the camera", () => {
		expect(isOnScreen(vec(0, 0), camera)).toBe(true);
		expect(isOnScreen(vec(20, 0), camera)).toBe(false);
		expect(isOnScreen(vec(0, 20), camera)).toBe(false);
	});

	it("picks out you, your teammates and enemies, but only those in view", () => {
		const { views } = testRuntime();
		const you = views.players.get("you") as PlayerView;
		const pose = (x: number) => ({ x, y: 0, facing: 0 });
		const bots = botsInView(
			{
				views: {
					...views,
					players: new Map([
						["you", you],
						["mate", you],
						["far", you],
					]),
					enemies: new Map([["e1", {} as EnemyView]]),
				},
				poses: new Map([
					["you", pose(0)],
					["mate", pose(1)],
					["far", pose(20)],
					["e1", pose(2)],
				]),
			},
			camera,
		);
		expect(bots.map((bot) => bot.x)).toEqual([0, 1, 2]);
	});
});
