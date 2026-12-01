import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeFlight, fakeNow, parseFake } from "@/app/dev/map/fakeFlight";
import { readRepoFile } from "@/test/cssModules";
import { find, renderWithEffects, resetFakes } from "@/test/fakeMapLibre";
import { MapView } from "./MapView";
import { Tracker } from "./Tracker";
import { CARD_OVERLAP_PX, PIN_ROOM_PX, insetsOf } from "./useMapInsets";

vi.mock("react", async (importOriginal) =>
  (await import("@/test/fakeMapLibre")).fakeReact(
    await importOriginal<typeof import("react")>(),
  ),
);

type Box = { offsetTop: number; offsetHeight: number };
let observed: Box[] = [];
let onResize: () => void = () => {};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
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

describe("the tracker keeps its map clear of the card and header", () => {
  const params = parseFake({});
  const props = {
    flight: fakeFlight(params),
    offsetMs: 0,
    timeZone: "America/New_York",
    units: "mi" as const,
  };

  it("passes the measured header and the card's overlap as camera padding and credit lift", () => {
    vi.setSystemTime(fakeNow(params));
    let tree = renderWithEffects(Tracker, props);
    expect(find(tree, MapView)?.props, "before measuring").toMatchObject({
      topPadding: 80,
      bottomPadding: CARD_OVERLAP_PX,
      controlsBottom: CARD_OVERLAP_PX,
      findBelowHeader: true,
    });
    const [header] = observed;
    expect(observed, "only the header is observed").toHaveLength(1);
    Object.assign(header, { offsetTop: 16, offsetHeight: 44 });
    onResize();
    tree = renderWithEffects(Tracker, props);
    expect(find(tree, MapView)?.props).toMatchObject({
      topPadding: 16 + 44 + PIN_ROOM_PX,
      bottomPadding: CARD_OVERLAP_PX,
      controlsBottom: CARD_OVERLAP_PX,
    });
  });

  it("falls back until a measurement arrives", () => {
    const fallback = { top: 80, bottom: CARD_OVERLAP_PX };
    expect(insetsOf(null, fallback)).toEqual(fallback);
    expect(insetsOf({ offsetTop: 0, offsetHeight: 0 }, fallback)).toEqual(
      fallback,
    );
    expect(insetsOf({ offsetTop: 12, offsetHeight: 40.4 }, fallback)).toEqual({
      top: 12 + 40 + PIN_ROOM_PX,
      bottom: CARD_OVERLAP_PX,
    });
  });

  it.each([
    "src/components/Tracker.module.css",
    "src/app/(app)/jobs/[id]/JobTracker.module.css",
  ])("overlaps the map by the card's inset in %s", (sheet) => {
    const css = readRepoFile(sheet);
    const map = css.match(/\n\.map \{([^}]*)\}/)?.[1] ?? "";
    expect(map).toContain(`margin-bottom: -${CARD_OVERLAP_PX}px;`);
    const lifts = [
      ...css.matchAll(/maplibregl-ctrl-bottom[^{]*\{([^}]*)\}/g),
    ].map(([, body]) => body.trim());
    expect(lifts, "the same lift MapView's controlsBottom gives").toEqual([
      `bottom: ${CARD_OVERLAP_PX}px;`,
    ]);
  });
});
