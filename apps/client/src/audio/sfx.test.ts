import { afterEach, describe, expect, it, vi } from "vitest";
import { useApp } from "../game/store";
import { play } from "./sfx";

const param = () => ({
	value: 1,
	setValueAtTime: () => {},
	exponentialRampToValueAtTime: () => {},
});

const node = () => ({
	gain: param(),
	frequency: param(),
	connect: <T>(next: T) => next,
	start: () => {},
	stop: () => {},
});

function fakeAudio() {
	const destination = {};
	const masters: ReturnType<typeof node>[] = [];
	const createOscillator = vi.fn(node);
	class FakeAudioContext {
		readonly destination = destination;
		readonly sampleRate = 10;
		readonly currentTime = 0;
		readonly state = "running";
		readonly createOscillator = createOscillator;
		readonly createBufferSource = node;
		readonly createBiquadFilter = node;
		readonly createDynamicsCompressor = node;
		createGain() {
			const gain = node();
			return Object.assign(gain, {
				connect: <T>(next: T) => {
					if (next === destination) masters.push(gain);
					return next;
				},
			});
		}
		createBuffer() {
			return { getChannelData: () => new Float32Array(10) };
		}
	}
	vi.stubGlobal("AudioContext", FakeAudioContext);
	return { masters, createOscillator };
}

afterEach(() => vi.unstubAllGlobals());

describe("muting", () => {
	it("cuts off sounds already playing and starts no more", () => {
		const { masters, createOscillator } = fakeAudio();
		play("aim");
		expect(createOscillator).toHaveBeenCalledTimes(1);
		useApp.setState({ muted: true });
		expect(masters.map((m) => m.gain.value)).toEqual([0]);
		play("aim");
		expect(createOscillator).toHaveBeenCalledTimes(1);
		useApp.setState({ muted: false });
		expect(masters.map((m) => m.gain.value)).toEqual([1]);
	});
});
