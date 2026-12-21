import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root");

const showsKeyPreview =
	import.meta.env.DEV &&
	new URLSearchParams(window.location.search).has("keys");
const Page = showsKeyPreview
	? lazy(() =>
			import("./ui/KeyPreview").then((m) => ({ default: m.KeyPreview })),
		)
	: App;

createRoot(root).render(
	<StrictMode>
		<Suspense>
			<Page />
		</Suspense>
	</StrictMode>,
);
