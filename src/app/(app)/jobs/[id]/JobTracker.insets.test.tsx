import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapView } from "@/components/MapView";
import { CARD_OVERLAP_PX, PIN_ROOM_PX } from "@/components/useMapInsets";
import type { JobView } from "@/server/services/jobs/get";
import { find, renderWithEffects, resetFakes } from "@/test/fakeMapLibre";
import { JobTracker } from "./JobTracker";

vi.mock("react", async (importOriginal) => ({
  ...(await import("@/test/fakeMapLibre")).fakeReact(
    await importOriginal<typeof import("react")>(),
  ),
  useMemo: <T,>(fn: () => T) => fn(),
}));

type Box = { offsetTop: number; offsetHeight: number };
let observed: Box[] = [];
let onResize: () => void = () => {};

const job: JobView = {
  id: "j1",
  jobId: "deli-slip",
  text: "Rush an order slip to the deli on 4th",
  short: "odd job for the deli",
  startedAt: "2026-11-22T15:00:00.000Z",
  endsAt: "2026-11-22T15:12:00.000Z",
  status: "running",
  bird: { id: "b1", name: "Gerald", look: "gerald", gear: [] },
  map: {
    loft: { lat: 40.68, lon: -73.97, label: "Prospect Heights" },
    dest: { lat: 40.72, lon: -73.99, label: "the deli on 4th" },
  },
};
const props = { job, offsetMs: 0, timeZone: "America/New_York" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(Date.parse("2026-11-22T15:02:00.000Z"));
  observed = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: () => void) {
        onResize = cb;
      }
      observe(el: Box) {
        observed.push(el);
      }
      disconnect() {}
    },
  );
});

afterEach(() => {
  resetFakes();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the job tracker keeps its map clear of the card and header", () => {
  const mapProps = () => {
    const map = find(renderWithEffects(JobTracker, props), MapView);
    if (!map) throw new Error("JobTracker rendered no MapView");
    return map.props as Record<string, unknown>;
  };

  it("passes the header's room, the card's 28 px overlap and Find below the header", () => {
    expect(mapProps(), "before measuring").toMatchObject({
      topPadding: 80,
      bottomPadding: CARD_OVERLAP_PX,
      controlsBottom: CARD_OVERLAP_PX,
      findBelowHeader: true,
    });
    expect(CARD_OVERLAP_PX).toBe(28);
  });

  it("measures only the header, and never the card, as it resizes", () => {
    mapProps();
    expect(observed, "only the header is observed").toHaveLength(1);
    const [header] = observed;
    Object.assign(header, { offsetTop: 16, offsetHeight: 44 });
    onResize();
    expect(mapProps()).toMatchObject({
      topPadding: 16 + 44 + PIN_ROOM_PX,
      bottomPadding: CARD_OVERLAP_PX,
      controlsBottom: CARD_OVERLAP_PX,
      findBelowHeader: true,
    });
    // A header that measures nothing falls back to the initial room, never
    // to a top inset of just the pin's room.
    Object.assign(header, { offsetTop: 16, offsetHeight: 0 });
    onResize();
    expect(mapProps()).toMatchObject({
      topPadding: 80,
      bottomPadding: CARD_OVERLAP_PX,
    });
  });
});
