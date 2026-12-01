import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FlightPlan, LatLon } from "@/lib/flight/engine";
import {
  FakeMap,
  maps,
  markers,
  nextFrame,
  nextMap,
  renderWithEffects,
  resetFakes,
  stubBrowser,
} from "@/test/fakeMapLibre";
import {
  MapView,
  cameraInsets,
  cloudScale,
  followOffset,
  nearEdge,
  type MapViewProps,
} from "./MapView";
import { CARD_OVERLAP_PX, PIN_ROOM_PX, insetsOf } from "./useMapInsets";

vi.mock(
  "maplibre-gl",
  async () => (await import("@/test/fakeMapLibre")).fakeMaplibre,
);
vi.mock("@/components/mapStyle", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/mapStyle")>()),
  ...(await import("@/test/fakeMapLibre")).fakeMapStyle,
}));
vi.mock("react", async (importOriginal) =>
  (await import("@/test/fakeMapLibre")).fakeReact(
    await importOriginal<typeof import("react")>(),
  ),
);

const calm: { input: { from: LatLon; to: LatLon }; plan: FlightPlan } =
  JSON.parse(
    readFileSync(
      join(process.cwd(), "reference/flight-engine/vectors.json"),
      "utf8",
    ),
  ).vectors[0];

// The credit's row the camera keeps above the card (CREDIT_ROW_PX).
const CREDIT_ROW = 40;
// A header measured at 16 + 44 px, plus a pin's room under it.
const HEADER_TOP = 112;

function props(over: Partial<MapViewProps> = {}): MapViewProps {
  return {
    flightId: "f1",
    from: { ...calm.input.from, label: "Brooklyn" },
    to: { ...calm.input.to, label: "Philly" },
    plan: calm.plan,
    distanceMi: calm.plan.distanceMi,
    bird: { id: "b1", name: "Gerald", look: "gerald", gear: [] },
    offsetMs: 0,
    topPadding: HEADER_TOP,
    bottomPadding: CARD_OVERLAP_PX,
    controlsBottom: CARD_OVERLAP_PX,
    night: false,
    loftLabel: "Your loft",
    sillLabel: "Philly",
    ...over,
  };
}

async function mounted(p: MapViewProps) {
  const tree = renderWithEffects(MapView, p);
  await vi.waitFor(() => expect(maps).toHaveLength(1));
  nextFrame();
  return { tree, map: maps[0] };
}

const midFlight = () =>
  calm.plan.segments[0].startMs +
  (calm.plan.arriveAtMs - calm.plan.segments[0].startMs) / 2;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(midFlight());
  stubBrowser(vi);
});

afterEach(() => {
  resetFakes();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("cameraInsets at its edges", () => {
  const clear = { top: HEADER_TOP, bottom: CARD_OVERLAP_PX + CREDIT_ROW };

  it("leaves padding that is exactly two thirds of the map alone, at every height", () => {
    for (let h = 3; h <= 3000; h += 3) {
      const most = (2 * h) / 3;
      for (const top of [0, 1, Math.floor(most / 2), most - 1, most]) {
        const at = { top, bottom: most - top };
        expect(cameraInsets(at, h), `${h} px, top ${top}`).toBe(at);
      }
    }
  });

  it("gives way just past two thirds, and never leaves the route less than a third", () => {
    // 180 px of padding is two thirds of 270: one px less and it gives way.
    expect(cameraInsets(clear, 270)).toBe(clear);
    const under = cameraInsets(clear, 269);
    expect(under.top + under.bottom).toBeLessThan(180);
    for (let h = 1; h <= 270; h += 0.5) {
      const { top, bottom } = cameraInsets(clear, h);
      expect(top, `${h} px`).toBeGreaterThanOrEqual(0);
      expect(bottom, `${h} px`).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(top) && Number.isInteger(bottom)).toBe(true);
      expect(h - top - bottom, `room at ${h} px`).toBeGreaterThanOrEqual(
        h / 3 - 1e-9,
      );
      expect(
        top,
        `${h} px: the header keeps the larger share`,
      ).toBeGreaterThanOrEqual(bottom);
    }
  });

  it("keeps the clear area with no height to go on: zero, negative or not a number", () => {
    for (const h of [0, -0, -1, -120, Number.NaN, Number.NEGATIVE_INFINITY]) {
      expect(cameraInsets(clear, h), String(h)).toBe(clear);
    }
  });

  it("keeps the clear area on very tall maps", () => {
    for (const h of [271, 800, 2160, 1e6, Number.POSITIVE_INFINITY]) {
      expect(cameraInsets(clear, h), String(h)).toBe(clear);
    }
  });

  it("gives the 120 px floor a third for the route, the header still above the card", () => {
    expect(cameraInsets(clear, 120)).toEqual({ top: 49, bottom: 30 });
    // An unmeasured or empty header leaves only the card's row to give way.
    expect(cameraInsets({ top: 0, bottom: 68 }, 120)).toEqual({
      top: 0,
      bottom: 68,
    });
    expect(cameraInsets({ top: 0, bottom: 68 }, 90)).toEqual({
      top: 0,
      bottom: 60,
    });
  });
});

describe("insetsOf with a header that measures nothing or less", () => {
  const fallback = { top: 80, bottom: CARD_OVERLAP_PX };

  it("falls back on a zero, negative or unreadable header height", () => {
    for (const offsetHeight of [0, -0, -1, -44, Number.NaN]) {
      expect(
        insetsOf({ offsetTop: 16, offsetHeight }, fallback),
        String(offsetHeight),
      ).toEqual(fallback);
    }
  });

  it("always answers the card's overlap at the bottom, whatever the header", () => {
    for (const header of [
      null,
      { offsetTop: 0, offsetHeight: 1 },
      { offsetTop: 400, offsetHeight: 300 },
    ]) {
      expect(insetsOf(header, fallback).bottom).toBe(CARD_OVERLAP_PX);
    }
    expect(insetsOf({ offsetTop: 0, offsetHeight: 1 }, fallback).top).toBe(
      1 + PIN_ROOM_PX,
    );
  });
});

describe("following the bird on the 120 px landscape floor", () => {
  const FLOOR = 120;
  type Ease = {
    center: [number, number];
    offset: [number, number];
    padding: { top: number; bottom: number; left: number; right: number };
  };

  /** Where MapLibre puts the eased-to centre: the padded centre plus offset. */
  const landing = (e: Ease, w: number, h: number) => ({
    x:
      e.padding.left + (w - e.padding.left - e.padding.right) / 2 + e.offset[0],
    y: e.padding.top + (h - e.padding.top - e.padding.bottom) / 2 + e.offset[1],
  });

  async function followOn(from: LatLon, to: LatLon) {
    nextMap.height = FLOOR;
    const { map } = await mounted(
      props({
        from: { ...from, label: "A" },
        to: { ...to, label: "B" },
        plan: null,
        distanceMi: 300,
      }),
    );
    const eases: Ease[] = [];
    map.easeTo = ((e: Ease) => {
      eases.push(e);
      map.eased++;
    }) as FakeMap["easeTo"];
    // With no camera set, the fake map projects the bird to 0, 0: an edge.
    vi.advanceTimersByTime(5000);
    expect(eases, "followed once").toHaveLength(1);
    return { map, ease: eases[0] };
  }

  it("pads the follow with the same given-way clear area the fit uses", async () => {
    const { ease } = await followOn(
      { lat: 40, lon: -75 },
      { lat: 40, lon: -70 },
    );
    expect(ease.padding).toEqual({ top: 49, bottom: 30, left: 0, right: 0 });
  });

  it("lands an east-bound bird inside the padded area", async () => {
    const { map, ease } = await followOn(
      { lat: 40, lon: -75 },
      { lat: 40, lon: -70 },
    );
    const at = landing(ease, map.width, FLOOR);
    expect(at.y).toBeGreaterThanOrEqual(ease.padding.top);
    expect(at.y).toBeLessThanOrEqual(FLOOR - ease.padding.bottom);
    expect(at.x).toBeGreaterThan(0);
    expect(at.x).toBeLessThan(map.width);
  });

  it("counts a bird in the given-way area as clear, not at an edge", () => {
    const map = {
      project: () => ({ x: 200, y: 70 }),
      getContainer: () => ({ clientWidth: 400, clientHeight: FLOOR }),
    } as never;
    const area = cameraInsets({ top: HEADER_TOP, bottom: 68 }, FLOOR);
    expect(nearEdge(map, { lat: 0, lon: 0 }, area)).toBe(false);
  });
});

describe("the follow lead keeps the bird inside the clear area", () => {
  const WIDTH = 400;
  type Ease = {
    offset: [number, number];
    padding: { top: number; bottom: number; left: number; right: number };
  };

  async function follow(h: number, from: LatLon, to: LatLon) {
    nextMap.height = h;
    const { map } = await mounted(
      props({
        from: { ...from, label: "A" },
        to: { ...to, label: "B" },
        plan: null,
        distanceMi: 300,
      }),
    );
    const eases: Ease[] = [];
    map.easeTo = ((e: Ease) => {
      eases.push(e);
      map.eased++;
    }) as FakeMap["easeTo"];
    // With no camera set, the fake map projects the bird to 0, 0: an edge.
    vi.advanceTimersByTime(5000);
    expect(eases, "followed once").toHaveLength(1);
    const e = eases[0];
    const at = {
      x: e.padding.left + (WIDTH - e.padding.left - e.padding.right) / 2,
      y: e.padding.top + (h - e.padding.top - e.padding.bottom) / 2,
    };
    at.x += e.offset[0];
    at.y += e.offset[1];
    // The next follow check, with the bird where the ease put it.
    const stays = !nearEdge(
      {
        project: () => at,
        getContainer: () => ({ clientWidth: WIDTH, clientHeight: h }),
      } as never,
      { lat: 0, lon: 0 },
      e.padding,
    );
    return { at, ease: e, stays };
  }

  const north = [
    { lat: 40, lon: -75 },
    { lat: 41, lon: -75 },
  ] as const;
  const south = [
    { lat: 41, lon: -75 },
    { lat: 40, lon: -75 },
  ] as const;
  const fixture = [calm.input.from, calm.input.to] as const;

  it.each([
    ["north-bound on the 120 px floor", 120, north],
    ["south-bound on the 120 px floor", 120, south],
    ["Brooklyn to Philly on the 120 px floor", 120, fixture],
    ["north-bound on the 203 px 360x568 map", 203, north],
    ["south-bound on the 203 px 360x568 map", 203, south],
  ] as const)(
    "%s: lands in the padded area, clear of nearEdge, so it is not eased again",
    async (_, h, [from, to]) => {
      const { at, ease, stays } = await follow(h, from, to);
      expect(at.y, "below the header's padding").toBeGreaterThan(
        ease.padding.top,
      );
      expect(at.y, "above the card's row").toBeLessThan(
        h - ease.padding.bottom,
      );
      expect(at.x).toBeGreaterThan(0);
      expect(at.x).toBeLessThan(WIDTH);
      expect(stays, "not at an edge on the next check").toBe(true);
    },
  );

  it.each([
    ["north-bound", north, [0, 60]],
    ["south-bound", south, [0, -60]],
  ] as const)(
    "keeps the full 60 px lead on a tall map, %s",
    async (_, [from, to], lead) => {
      const { ease, stays } = await follow(800, from, to);
      expect(ease.offset[0]).toBeCloseTo(lead[0], 6);
      expect(ease.offset[1]).toBeCloseTo(lead[1], 6);
      expect(stays).toBe(true);
    },
  );

  it("keeps the full lead along any heading with room, and none with no room", () => {
    const clear = { top: HEADER_TOP, bottom: CARD_OVERLAP_PX + CREDIT_ROW };
    for (let deg = 0; deg < 360; deg += 15) {
      const b = (deg * Math.PI) / 180;
      const [x, y] = followOffset(b, clear, 400, 800);
      expect(Math.hypot(x, y), `${deg} deg`).toBeCloseTo(60, 6);
    }
    expect(followOffset(0, { top: 0, bottom: 0 }, 0, 0).map(Math.abs)).toEqual([
      0, 0,
    ]);
  });
});

describe("clouds over a tracker whose card overlaps the map by 28 px", () => {
  type Point = { x: number; y: number };
  const OPEN = { lng: -75, lat: 40, zoom: 5 };
  const SPOTS = [0.18, 0.42, 0.64];
  const CROSS_S = [32, 42, 36];
  const stepPx = (map: FakeMap, i: number) => (map.width / CROSS_S[i]) * 0.2;
  const cloudMarkers = () => markers.slice(3);
  const onScreen = (map: FakeMap) =>
    cloudMarkers().map((c) => map.project(c.getLngLat()));
  const cloudBox = (map: FakeMap) => {
    const scale = cloudScale(map.getZoom(), OPEN.zoom);
    return { w: 74 * scale, h: 36 * scale };
  };
  /** The clear area clouds come back into: below the header, above the credit's row. */
  const area = (map: FakeMap) => ({
    top: HEADER_TOP,
    bottom: map.height - CARD_OVERLAP_PX - CREDIT_ROW,
  });
  const spotY = (map: FakeMap, i: number) => {
    const { top, bottom } = area(map);
    return top + SPOTS[i] * (bottom - top);
  };
  /**
   * Wholly out of sight. The card overlaps only the map's bottom 28 px, and
   * its rounded top corners (28 px) leave map showing beside them all the way
   * down, so only map below the map's own bottom edge counts as hidden.
   */
  const offView = (map: FakeMap, p: Point) => {
    const { w, h } = cloudBox(map);
    return (
      p.x + w / 2 <= 0 ||
      p.x - w / 2 >= map.width ||
      p.y + h / 2 <= 0 ||
      p.y - h / 2 >= map.height
    );
  };
  const panDown = (map: FakeMap, px: number) => {
    const at = map.unproject([map.width / 2, map.height / 2 - px]);
    map.camera = { ...map.camera!, lat: at.lat };
    map.fire("move");
  };
  const panRight = (map: FakeMap, px: number) => {
    const at = map.unproject([map.width / 2 - px, map.height / 2]);
    map.camera = { ...map.camera!, lng: at.lng };
    map.fire("move");
  };
  function frame() {
    vi.setSystemTime(Date.now() + 200);
    nextFrame();
  }
  /** Frames for `ms`, checking each cloud only drifts one step east. */
  function onlyDrifts(map: FakeMap, ms: number, label: string) {
    for (let t = 0; t < ms; t += 200) {
      const was = onScreen(map);
      frame();
      onScreen(map).forEach((p, i) => {
        expect(p.x - was[i].x, `${label}: cloud ${i}`).toBeCloseTo(
          stepPx(map, i),
          6,
        );
        expect(p.y, `${label}: cloud ${i}`).toBeCloseTo(was[i].y, 6);
      });
    }
  }

  async function clouds(height: number) {
    Object.assign(nextMap, { camera: { ...OPEN }, height });
    const { map } = await mounted(props());
    expect(cloudMarkers(), "three clouds").toHaveLength(3);
    return map;
  }

  it("place the clouds in the clear area between the header and the card's row", async () => {
    const map = await clouds(800);
    onScreen(map).forEach((p, i) =>
      expect(p.y, `cloud ${i}`).toBeCloseTo(spotY(map, i), 6),
    );
  });

  it.each([1, 10, 17.9])(
    "never jump a cloud straddling the map's bottom edge, %s px still showing",
    async (showing) => {
      const map = await clouds(800);
      const { h } = cloudBox(map);
      // Cloud 2's top edge sits `showing` px above the map's bottom edge,
      // inside the strip the card overlaps.
      panDown(map, map.height - showing + h / 2 - spotY(map, 2));
      const before = onScreen(map);
      expect(before[2].y - h / 2).toBeCloseTo(map.height - showing, 6);
      expect(offView(map, before[2]), "partly showing").toBe(false);
      onlyDrifts(map, 3000, `${showing} px showing`);
    },
  );

  it("never jump a cloud in the card's corners: low, at either side of the map", async () => {
    const map = await clouds(800);
    const { w, h } = cloudBox(map);
    // Cloud 2 low in the overlap strip, half off the west edge, where only
    // the card's rounded corner leaves map showing.
    panDown(map, map.height - 4 + h / 2 - spotY(map, 2));
    panRight(map, -(onScreen(map)[2].x + w / 2 - 2));
    let at = onScreen(map)[2];
    expect(at.x + w / 2).toBeCloseTo(2, 6);
    expect(offView(map, at)).toBe(false);
    onlyDrifts(map, 1000, "west corner");
    // And at the east corner, just before it drifts off the view.
    panRight(map, map.width - 6 - (onScreen(map)[2].x - w / 2));
    at = onScreen(map)[2];
    expect(at.x - w / 2).toBeCloseTo(map.width - 6, 6);
    expect(offView(map, at)).toBe(false);
    const was = onScreen(map);
    frame();
    const now = onScreen(map);
    expect(now[2].x - was[2].x, "east corner: only drifts").toBeCloseTo(
      stepPx(map, 2),
      6,
    );
    expect(now[2].y).toBeCloseTo(was[2].y, 6);
  });

  it("bring a cloud back only once it is wholly below the map, inside the clear area", async () => {
    const map = await clouds(800);
    const { h } = cloudBox(map);
    // Wholly below the map's bottom edge, by more than its own height.
    panDown(map, map.height + 2 * h - spotY(map, 2));
    expect(offView(map, onScreen(map)[2])).toBe(true);
    frame();
    const back = onScreen(map)[2];
    expect(back.y, "back inside the clear area").toBeCloseTo(spotY(map, 2), 6);
    expect(offView(map, back), "came back in out of sight").toBe(true);
  });

  it("on a short portrait map, never jump a cloud straddling the bottom edge", async () => {
    // 360 x 568: the map is at its 45% floor, about 203 px tall.
    const map = await clouds(203);
    const { h } = cloudBox(map);
    panDown(map, map.height - 5 + h / 2 - spotY(map, 2));
    expect(offView(map, onScreen(map)[2])).toBe(false);
    onlyDrifts(map, 2000, "203 px map");
  });
});
