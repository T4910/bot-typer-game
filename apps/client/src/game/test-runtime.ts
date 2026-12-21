import { createRuntime, type GameRuntime } from "./runtime";
import { createLocalSession } from "./session";

export const testRuntime = (seed = 1): GameRuntime =>
	createRuntime(createLocalSession(seed));
