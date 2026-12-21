import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Serve the game's public dir so the viewer loads exactly the exported files the client will load.
const publicDir = resolve(__dirname, "../../apps/client/public");
const modelsDir = join(publicDir, "models");

/** GET /__models lists exported .glb files, subfolders included; rebuilding a model reloads the page. */
function models(): Plugin {
	return {
		name: "models-index",
		configureServer(server) {
			server.watcher.add(modelsDir);
			server.watcher.on("change", (f) => {
				if (f.endsWith(".glb")) server.ws.send({ type: "full-reload" });
			});
			server.middlewares.use("/__models", (_req, res) => {
				let list: { name: string; bytes: number; mtime: number }[] = [];
				try {
					list = readdirSync(modelsDir, { recursive: true, encoding: "utf8" })
						.filter((f) => f.endsWith(".glb"))
						.map((f) => {
							const s = statSync(join(modelsDir, f));
							return { name: f.replace(/\.glb$/, ""), bytes: s.size, mtime: s.mtimeMs };
						});
				} catch {}
				res.setHeader("content-type", "application/json");
				res.end(JSON.stringify(list));
			});
		},
	};
}

export default defineConfig({
	plugins: [react(), models()],
	publicDir,
	server: { port: 5199 },
});
