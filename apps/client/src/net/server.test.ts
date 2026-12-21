import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wakeServer } from "./server";

const awake = () => Promise.resolve(new Response("OK"));
const asleep = () => Promise.reject(new TypeError("Failed to fetch"));
const MINUTE = 60_000;

const request = vi.fn(awake);
const onSlow = vi.fn();

beforeEach(() => {
	vi.useFakeTimers();
	vi.clearAllMocks();
	request.mockImplementation(awake);
	vi.stubGlobal("fetch", request);
	vi.stubGlobal("location", { protocol: "http:", hostname: "localhost" });
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("wakeServer", () => {
	it("goes straight on when the server is awake", async () => {
		await wakeServer(onSlow, MINUTE);
		await vi.advanceTimersByTimeAsync(MINUTE);
		expect(request).toHaveBeenCalledOnce();
		expect(onSlow).not.toHaveBeenCalled();
	});

	it("keeps trying while the server wakes, and says it is slow", async () => {
		request.mockImplementation(asleep);
		const waking = wakeServer(onSlow, MINUTE);
		await vi.advanceTimersByTimeAsync(MINUTE / 2);
		expect(onSlow).toHaveBeenCalledOnce();
		request.mockImplementation(awake);
		await vi.advanceTimersByTimeAsync(5000);
		await waking;
	});

	it("gives up in the end", async () => {
		request.mockImplementation(asleep);
		const waking = wakeServer(onSlow, MINUTE);
		await vi.advanceTimersByTimeAsync(MINUTE + 5000);
		await waking;
		const tries = request.mock.calls.length;
		await vi.advanceTimersByTimeAsync(MINUTE);
		expect(request).toHaveBeenCalledTimes(tries);
	});
});
