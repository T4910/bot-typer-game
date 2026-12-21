import { useApp } from "../game/store";

export type Sound =
	| "key"
	| "miss"
	| "shot"
	| "kill"
	| "hurt"
	| "aim"
	| "slam"
	| "open"
	| "fire"
	| "stuck"
	| "blast"
	| "pop"
	| "wave"
	| "cleared"
	| "down"
	| "revive";

interface Tone {
	readonly type: OscillatorType | "noise";
	/** Pitch in Hz; for noise, the highest frequency let through. */
	readonly from: number;
	readonly to: number;
	readonly duration: number;
	readonly volume: number;
}

const TONES: Record<Sound, readonly Tone[]> = {
	key: [
		{ type: "square", from: 1800, to: 1400, duration: 0.025, volume: 0.04 },
	],
	miss: [
		{ type: "sawtooth", from: 180, to: 120, duration: 0.09, volume: 0.08 },
	],
	shot: [
		{ type: "square", from: 1400, to: 300, duration: 0.12, volume: 0.07 },
		{ type: "noise", from: 5000, to: 800, duration: 0.06, volume: 0.05 },
	],
	kill: [
		{ type: "noise", from: 2500, to: 120, duration: 0.45, volume: 0.2 },
		{ type: "sawtooth", from: 300, to: 40, duration: 0.35, volume: 0.1 },
	],
	hurt: [
		{ type: "triangle", from: 220, to: 70, duration: 0.25, volume: 0.15 },
		{ type: "noise", from: 900, to: 200, duration: 0.12, volume: 0.1 },
	],
	slam: [
		{ type: "noise", from: 1200, to: 60, duration: 0.5, volume: 0.25 },
		{ type: "sine", from: 120, to: 35, duration: 0.5, volume: 0.25 },
	],
	open: [
		{ type: "noise", from: 3500, to: 300, duration: 0.35, volume: 0.15 },
		{ type: "sawtooth", from: 120, to: 480, duration: 0.3, volume: 0.08 },
	],
	aim: [{ type: "sine", from: 600, to: 1200, duration: 0.9, volume: 0.05 }],
	fire: [
		{ type: "sawtooth", from: 500, to: 150, duration: 0.18, volume: 0.06 },
	],
	stuck: [
		{ type: "square", from: 220, to: 160, duration: 0.25, volume: 0.05 },
		{ type: "sine", from: 500, to: 90, duration: 0.6, volume: 0.12 },
	],
	blast: [
		{ type: "noise", from: 6000, to: 50, duration: 0.9, volume: 0.3 },
		{ type: "sine", from: 160, to: 30, duration: 0.9, volume: 0.3 },
	],
	pop: [
		{ type: "noise", from: 4000, to: 200, duration: 0.3, volume: 0.18 },
		{ type: "square", from: 300, to: 60, duration: 0.2, volume: 0.06 },
	],
	wave: [
		{ type: "triangle", from: 440, to: 440, duration: 0.15, volume: 0.08 },
		{ type: "triangle", from: 660, to: 660, duration: 0.3, volume: 0.08 },
	],
	cleared: [
		{ type: "triangle", from: 523, to: 523, duration: 0.12, volume: 0.08 },
		{ type: "triangle", from: 659, to: 659, duration: 0.12, volume: 0.08 },
		{ type: "triangle", from: 784, to: 784, duration: 0.35, volume: 0.08 },
	],
	down: [{ type: "sine", from: 400, to: 60, duration: 0.8, volume: 0.12 }],
	revive: [
		{ type: "sine", from: 300, to: 600, duration: 0.2, volume: 0.1 },
		{ type: "sine", from: 600, to: 900, duration: 0.3, volume: 0.1 },
	],
};

const STAGGER = 0.08;
const SILENCE = 0.0001;
/** Random share of pitch added or taken away, so repeated sounds don't drone. */
const PITCH_SPREAD = 0.06;

interface Mixer {
	readonly context: AudioContext;
	/** Evens out many sounds at once, so a crowded wave never clips. */
	readonly output: AudioNode;
	readonly noise: AudioBuffer;
}

let mixer: Mixer | null = null;

function createMixer(): Mixer {
	const context = new AudioContext();
	const output = context.createDynamicsCompressor();
	const master = context.createGain();
	output.connect(master).connect(context.destination);
	useApp.subscribe(({ muted }) => {
		master.gain.value = muted ? 0 : 1;
	});
	const { sampleRate } = context;
	const noise = context.createBuffer(1, sampleRate, sampleRate);
	const samples = noise.getChannelData(0);
	for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
	return { context, output, noise };
}

function noiseSource({ context, noise }: Mixer) {
	const source = context.createBufferSource();
	const filter = context.createBiquadFilter();
	source.buffer = noise;
	source.connect(filter);
	return { source, end: filter, pitch: filter.frequency };
}

function oscillatorSource({ context }: Mixer, type: OscillatorType) {
	const source = context.createOscillator();
	source.type = type;
	return { source, end: source, pitch: source.frequency };
}

function playTone(mixer: Mixer, tone: Tone, start: number, shift: number) {
	const { source, end, pitch } =
		tone.type === "noise"
			? noiseSource(mixer)
			: oscillatorSource(mixer, tone.type);
	const stop = start + tone.duration;
	pitch.setValueAtTime(tone.from * shift, start);
	pitch.exponentialRampToValueAtTime(tone.to * shift, stop);
	const gain = mixer.context.createGain();
	gain.gain.setValueAtTime(tone.volume, start);
	gain.gain.exponentialRampToValueAtTime(SILENCE, stop);
	end.connect(gain).connect(mixer.output);
	source.start(start);
	source.stop(stop);
}

/** Opening an audio device can take long enough to drop frames, so do it before play starts. */
export function prepareSound() {
	if (typeof AudioContext === "undefined" || useApp.getState().muted) return;
	mixer ??= createMixer();
}

export function play(sound: Sound) {
	prepareSound();
	if (!mixer || useApp.getState().muted) return;
	const { context } = mixer;
	if (context.state === "suspended") void context.resume();
	const shift = 1 + (Math.random() * 2 - 1) * PITCH_SPREAD;
	for (const [i, tone] of TONES[sound].entries())
		playTone(mixer, tone, context.currentTime + i * STAGGER, shift);
}
