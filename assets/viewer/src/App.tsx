import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useState } from "react";
import { City, type CityStats, GHOST_OPACITY } from "./City";
import { type CamMode, type ModelInfo, Stage } from "./Stage";

interface ModelEntry {
	name: string;
	bytes: number;
	mtime: number;
}

const CAMS: { id: CamMode; label: string; key: string }[] = [
	{ id: "iso", label: "Isometric", key: "1" },
	{ id: "top", label: "Top-down", key: "2" },
	{ id: "chase", label: "Chase", key: "3" },
	{ id: "orbit", label: "Orbit", key: "4" },
];

const KIT = "env/city_kit";
const SCENE = "scene";

const params = new URLSearchParams(location.search);

/** The kit's piece names, from the .glb's JSON chunk. */
async function readNodeNames(url: string) {
	const bytes = await (await fetch(url)).arrayBuffer();
	const length = new DataView(bytes).getUint32(12, true);
	const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length))) as { nodes: { name: string }[] };
	return gltf.nodes.map((n) => n.name);
}

export function App() {
	const [models, setModels] = useState<ModelEntry[]>([]);
	const [model, setModel] = useState<string | null>(params.get("model"));
	const [clip, setClip] = useState<string | null>(params.get("clip"));
	const [cam, setCam] = useState<CamMode>((params.get("cam") as CamMode) || "iso");
	const [playId, setPlayId] = useState(0);
	const [loop, setLoop] = useState(false);
	const [speed, setSpeed] = useState(1);
	const [yaw, setYaw] = useState(0);
	const [aimTest, setAimTest] = useState(params.get("aim") === "1");
	const [bloom, setBloom] = useState(true);
	const [markers, setMarkers] = useState(params.get("markers") === "1");
	const [info, setInfo] = useState<ModelInfo | null>(null);
	const [ended, setEnded] = useState(false);
	const [piece, setPiece] = useState(params.get("piece") ?? SCENE);
	const [pieces, setPieces] = useState<string[]>([]);
	const [seed, setSeed] = useState(Number(params.get("seed")) || 1);
	const [autoWalk, setAutoWalk] = useState(params.get("walk") !== "0");
	const [fade, setFade] = useState(Number(params.get("fade")) || GHOST_OPACITY);
	const [swarm, setSwarm] = useState(params.get("swarm") ?? "");
	const [holo, setHolo] = useState(params.get("holo") === "1");
	const [jammer, setJammer] = useState(params.get("jammer") ?? "");
	const [titan, setTitan] = useState(params.get("titan") ?? "");
	const [vanishId, setVanishId] = useState(0);
	const [city, setCity] = useState<CityStats | null>(null);
	const isKit = model === KIT;
	const isScene = isKit && piece === SCENE;

	const entry = models.find((m) => m.name === model);
	const url = entry ? `/models/${entry.name}.glb?v=${entry.mtime}` : null;

	useEffect(() => {
		fetch("/__models")
			.then((r) => r.json())
			.then((list: ModelEntry[]) => {
				setModels(list);
				setModel((m) => m ?? list[0]?.name ?? null);
			});
	}, []);

	useEffect(() => {
		const q = new URLSearchParams();
		if (model) q.set("model", model);
		if (isKit) q.set("piece", piece);
		if (isScene) {
			q.set("seed", String(seed));
			if (!autoWalk) q.set("walk", "0");
			if (fade !== GHOST_OPACITY) q.set("fade", String(fade));
			if (swarm) q.set("swarm", swarm);
			if (jammer) q.set("jammer", jammer);
			if (titan) q.set("titan", titan);
			const at = params.get("at");
			if (at) q.set("at", at);
		}
		if (clip) q.set("clip", clip);
		q.set("cam", cam);
		if (aimTest) q.set("aim", "1");
		if (markers) q.set("markers", "1");
		if (holo) q.set("holo", "1");
		history.replaceState(null, "", `?${q}`);
	}, [model, clip, cam, aimTest, markers, isKit, isScene, piece, seed, autoWalk, fade, swarm, holo, jammer, titan]);

	useEffect(() => {
		if (!isKit || !url) return;
		readNodeNames(url).then((names) => setPieces(names.filter((n) => n !== "portal_swirl")));
	}, [isKit, url]);

	const onInfo = useCallback((i: ModelInfo) => {
		setInfo(i);
		setClip((c) => (c && i.clips.some((x) => x.name === c) ? c : (i.clips.find((x) => x.name === "idle")?.name ?? i.clips[0]?.name ?? null)));
	}, []);
	const onSteer = useCallback(() => setAutoWalk(false), []);
	const onClipEnd = useCallback(() => setEnded(true), []);

	const play = useCallback((name: string) => {
		setClip(name);
		setEnded(false);
		setPlayId((n) => n + 1);
	}, []);

	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
			const c = CAMS.find((x) => x.key === e.key);
			if (c) setCam(c.id);
			if (e.key === "Tab") {
				e.preventDefault();
				setCam((cur) => CAMS[(CAMS.findIndex((x) => x.id === cur) + 1) % 3].id);
			}
			if (e.key === " " && clip) {
				e.preventDefault();
				play(clip);
			}
		};
		addEventListener("keydown", onKey);
		return () => removeEventListener("keydown", onKey);
	}, [clip, play]);

	return (
		<div className="app">
			<aside>
				<h1>Bot Typer · assets</h1>

				<section>
					<h2>Model</h2>
					{models.length === 0 && <p className="dim">No .glb files in apps/client/public/models yet.</p>}
					<div className="list">
						{models.map((m) => (
							<button key={m.name} className={m.name === model ? "on" : ""} onClick={() => setModel(m.name)} type="button">
								{m.name}
								<span className="dim">{(m.bytes / 1024).toFixed(0)} KB</span>
							</button>
						))}
					</div>
				</section>

				{isKit && (
					<section>
						<h2>City kit</h2>
						<select value={piece} onChange={(e) => setPiece(e.target.value)}>
							<option value={SCENE}>endless city</option>
							{pieces.map((n) => (
								<option key={n}>{n}</option>
							))}
						</select>
						{isScene && (
							<>
								<label className="slider">
									city seed {seed}
									<input type="range" min={1} max={50} value={seed} onChange={(e) => setSeed(+e.target.value)} />
								</label>
								<label className="slider">
									faded building opacity {Math.round(fade * 100)}%
									<input type="range" min={0.01} max={0.6} step={0.01} value={fade} onChange={(e) => setFade(+e.target.value)} />
								</label>
								<label>
									<input type="checkbox" checked={autoWalk} onChange={(e) => setAutoWalk(e.target.checked)} /> walk along the roads
								</label>
								<select value={swarm} onChange={(e) => setSwarm(e.target.value)}>
									<option value="">no swarm</option>
									{models.filter((m) => m.name.includes("enemy_runner")).map((m) => (
										<option key={m.name} value={m.name}>
											swarm: {m.name}
										</option>
									))}
								</select>
								{swarm && (
									<label>
										<input type="checkbox" checked={holo} onChange={(e) => setHolo(e.target.checked)} /> every other one is a hologram
									</label>
								)}
								<select value={jammer} onChange={(e) => setJammer(e.target.value)}>
									<option value="">no jammer</option>
									{models.filter((m) => m.name.includes("enemy_jammer")).map((m) => (
										<option key={m.name} value={m.name}>
											jammer: {m.name}
										</option>
									))}
								</select>
								<select value={titan} onChange={(e) => setTitan(e.target.value)}>
									<option value="">no titan</option>
									{models.filter((m) => m.name.includes("enemy_titan")).map((m) => (
										<option key={m.name} value={m.name}>
											titan: {m.name}
										</option>
									))}
								</select>
								<p className="dim">Or steer with the arrow keys. New blocks appear as the bot moves.</p>
							</>
						)}
					</section>
				)}

				{!isKit && (
				<section>
					<h2>Clip</h2>
					<div className="list">
						{info?.clips.map((c) => (
							<button key={c.name} className={c.name === clip ? "on" : ""} onClick={() => play(c.name)} type="button">
								{c.name}
								<span className="dim">
									{c.duration.toFixed(2)}s{c.name === clip && ended ? " · done" : ""}
								</span>
							</button>
						))}
					</div>
					<div className="row">
						<button type="button" onClick={() => clip && play(clip)}>
							Replay <kbd>Space</kbd>
						</button>
						<label>
							<input type="checkbox" checked={loop} onChange={(e) => {
								setLoop(e.target.checked);
								setEnded(false);
							}} /> loop all
						</label>
					</div>
					<label className="slider">
						speed {speed.toFixed(2)}×
						<input type="range" min={0.1} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(+e.target.value)} />
					</label>
				</section>
				)}

				<section>
					<h2>Camera</h2>
					<div className="seg">
						{CAMS.map((c) => (
							<button key={c.id} className={c.id === cam ? "on" : ""} onClick={() => setCam(c.id)} type="button">
								{c.label} <kbd>{c.key}</kbd>
							</button>
						))}
					</div>
					<p className="dim">Tab cycles the three game cameras. {isScene ? "In the city they follow the bot." : "Iso and top: drag pans, wheel zooms."}</p>
					<label className="slider">
						model facing {yaw}°
						<input type="range" min={0} max={359} step={1} value={yaw} onChange={(e) => setYaw(+e.target.value)} />
					</label>
				</section>

				<section>
					<h2>Checks</h2>
					{!isKit && (
						<div className="row">
							<label>
								<input type="checkbox" checked={holo} onChange={(e) => setHolo(e.target.checked)} /> hologram
							</label>
							{holo && (
								<button type="button" onClick={() => setVanishId((n) => n + 1)}>
									Vanish
								</button>
							)}
						</div>
					)}
					<label>
						<input type="checkbox" checked={aimTest} onChange={(e) => setAimTest(e.target.checked)} /> aim test (aim node tracks red target)
					</label>
					<label>
						<input type="checkbox" checked={markers} onChange={(e) => setMarkers(e.target.checked)} /> show aim / muzzle markers
					</label>
					<label>
						<input type="checkbox" checked={bloom} onChange={(e) => setBloom(e.target.checked)} /> bloom
					</label>
				</section>

				{isScene && city && (
					<section className="stats">
						<h2>Stats</h2>
						<div>
							triangles <b>{city.tris.toLocaleString()}</b>
						</div>
						<div>
							placed pieces <b>{city.pieces}</b> in <b>{city.calls}</b> draw calls
						</div>
						<div>
							blocks loaded <b>{city.chunks}</b>, <b>{(city.blocked * 100).toFixed(0)}%</b> of cells blocked
						</div>
					</section>
				)}

				{info && !isScene && (
					<section className="stats">
						<h2>Stats</h2>
						<div>
							triangles <b>{info.tris.toLocaleString()}</b>
						</div>
						<div>
							size <b>{info.size.map((v) => v.toFixed(2)).join(" × ")}</b> (x·y·z, 1 = grid cell)
						</div>
						<div>
							nodes <span className="dim">{info.nodes.filter((n) => !n.startsWith("P_")).join(", ")}</span>
						</div>
					</section>
				)}
			</aside>
			<main>
				{url && (
					<Canvas shadows dpr={[1, 2]}>
						<Suspense fallback={null}>
							{isScene ? (
								<City url={url} seed={seed} cam={cam} bloom={bloom} autoWalk={autoWalk} fade={fade} swarm={swarm || null} holo={holo} jammer={jammer || null} titan={titan || null} onSteer={onSteer} onStats={setCity} />
							) : (
							<Stage
								key={`${url}/${piece}/${holo}`}
								url={url}
								piece={isKit ? piece : undefined}
								clip={clip}
								playId={playId}
								loop={loop}
								speed={speed}
								cam={cam}
								yaw={yaw}
								aimTest={aimTest}
								bloom={bloom}
								markers={markers}
								holo={holo && !isKit}
								vanishId={vanishId}
								vanishAt={params.has("vanish") ? Number(params.get("vanish")) : null}
								onInfo={onInfo}
								onClipEnd={onClipEnd}
							/>
							)}
						</Suspense>
					</Canvas>
				)}
			</main>
		</div>
	);
}
