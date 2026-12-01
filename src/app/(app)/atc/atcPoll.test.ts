import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";
import { config } from "@/lib/config";
import { startAtcPoll } from "./atcPoll";
import { VIEW } from "./fixtures.testkit";

const EVERY_MS = config.game.atc.pollSeconds * 1000;

function target() {
  const t = new EventTarget() as EventTarget & {
    visibilityState: DocumentVisibilityState;
  };
  t.visibilityState = "visible";
  return t;
}

let win: ReturnType<typeof target>;
let doc: ReturnType<typeof target>;
let fetchFn: Mock<(url: string) => Promise<Response>>;
let onResult: Mock<(r: unknown) => void>;
let stop: () => void;

const ok = () => new Response(JSON.stringify(VIEW), { status: 200 });

beforeEach(() => {
  vi.useFakeTimers();
  win = target();
  doc = target();
  fetchFn = vi.fn(async () => ok());
  onResult = vi.fn();
});

afterEach(() => {
  stop?.();
  vi.useRealTimers();
});

const start = () => {
  stop = startAtcPoll({
    fetch: fetchFn as unknown as typeof fetch,
    win,
    doc,
    everyMs: EVERY_MS,
    onResult,
  });
};

describe("startAtcPoll (ac-5)", () => {
  it("polls every 15 seconds from config", async () => {
    expect(config.game.atc.pollSeconds).toBe(15);
    start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe("/api/atc");
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(onResult).toHaveBeenLastCalledWith({ ok: true, view: VIEW });
  });

  it("polls on focus and when the page becomes visible", async () => {
    start();
    await vi.advanceTimersByTimeAsync(0);
    win.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    doc.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("does not poll while hidden", async () => {
    doc.visibilityState = "hidden";
    start();
    await vi.advanceTimersByTimeAsync(EVERY_MS * 2);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("does not start a second request while one is in flight", async () => {
    let release = () => {};
    fetchFn.mockImplementationOnce(
      () => new Promise<Response>((r) => (release = () => r(ok()))),
    );
    start();
    win.dispatchEvent(new Event("focus"));
    expect(fetchFn).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it("reports a failed poll", async () => {
    fetchFn.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    start();
    await vi.advanceTimersByTimeAsync(0);
    expect(onResult).toHaveBeenCalledWith({ ok: false });
  });

  it("stops polling once stopped", async () => {
    start();
    await vi.advanceTimersByTimeAsync(0);
    stop();
    await vi.advanceTimersByTimeAsync(EVERY_MS * 2);
    win.dispatchEvent(new Event("focus"));
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
