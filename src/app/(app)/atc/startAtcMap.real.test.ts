import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { nextFrame, resetFakes, stubBrowser } from "@/test/fakeMapLibre";
import {
  fakeElement,
  realMapLibre,
  type FakeElement,
} from "@/test/realMapLibre";
import type { AtcView } from "@/server/services/atc/get";
import { placeBird } from "./atcModel";
import { startAtcMap, type AtcMap } from "./startAtcMap";
import { DEPART, FLIGHT, JOB, VIEW } from "./fixtures.testkit";

let real: Awaited<ReturnType<typeof realMapLibre>>;
let atc: AtcMap;
let now: number;
const WIDTH = 390;
const HEIGHT = 800;

beforeAll(async () => {
  real = await realMapLibre();
});

beforeEach(() => {
  stubBrowser(vi);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  now = DEPART + 30 * 60 * 1000;
  atc = startAtcMap({
    lib: real.lib,
    container: { clientWidth: WIDTH, clientHeight: HEIGHT } as HTMLElement,
    nowMs: () => now,
  });
});

afterEach(() => {
  atc.dispose();
  real.maps.length = 0;
  resetFakes();
  vi.unstubAllGlobals();
});

const map = () => real.maps.at(-1)!;
const elementFor = (key: string) => fakeElement(key) as unknown as HTMLElement;
const markerElements = () =>
  (map().getCanvasContainer() as unknown as FakeElement).children;
const onMap = () =>
  markerElements()
    .map((el) => el.key)
    .sort();

const expectOnScreen = (points: { lat: number; lon: number }[]) => {
  for (const p of points) {
    const { x, y } = map().project([p.lon, p.lat]);
    expect(x, `x of ${p.lat},${p.lon}`).toBeGreaterThanOrEqual(0);
    expect(x, `x of ${p.lat},${p.lon}`).toBeLessThanOrEqual(WIDTH);
    expect(y, `y of ${p.lat},${p.lon}`).toBeGreaterThanOrEqual(0);
    expect(y, `y of ${p.lat},${p.lon}`).toBeLessThanOrEqual(HEIGHT);
  }
};

describe("startAtcMap with MapLibre's own marker and camera", () => {
  it("places a loft alone (ac-3)", () => {
    atc.show({ lofts: [VIEW.lofts[0]], birds: [] }, elementFor);
    expect(onMap()).toEqual(["loft:p1"]);
  });

  it("places a bird alone (ac-3)", () => {
    atc.show({ lofts: [], birds: [JOB] }, elementFor);
    expect(onMap()).toEqual(["job:j1"]);
  });

  it("adds and removes real markers as polls change (ac-5)", () => {
    atc.show(VIEW, elementFor);
    const next: AtcView = {
      lofts: [VIEW.lofts[0], { id: "p3", handle: "ana", lat: 42, lon: -71 }],
      birds: [JOB],
    };
    atc.show(next, elementFor);
    expect(onMap()).toEqual(["job:j1", "loft:p1", "loft:p3"]);
  });

  it("moves real bird markers from the local clock (ac-4)", () => {
    atc.show(VIEW, elementFor);
    now += 20 * 60 * 1000;
    nextFrame();
    const flight = placeBird(FLIGHT, now);
    const marker = markerElements().find((el) => el.key === "flight:f1");
    const { x, y } = map().project([flight.lon, flight.lat]);
    expect(marker?.style.transform).toContain(
      `translate(${Math.round(x)}px, ${Math.round(y)}px)`,
    );
  });

  it("fits every loft and bird on screen on the first load (ac-3)", () => {
    atc.show(VIEW, elementFor);
    expectOnScreen([
      ...VIEW.lofts,
      placeBird(FLIGHT, now),
      placeBird(JOB, now),
    ]);
  });

  it.each([
    [
      "San Francisco and Athens",
      [
        [37.8, -122.4],
        [38, 23.7],
      ],
    ],
    [
      "Sydney, San Francisco and Reykjavik",
      [
        [-33.87, 151.21],
        [37.8, -122.4],
        [64.15, -21.94],
      ],
    ],
  ])("fits lofts as far apart as %s (ac-3)", (_, places) => {
    const lofts = places.map(([lat, lon], i) => ({
      id: `w${i}`,
      handle: `h${i}`,
      lat,
      lon,
    }));
    atc.show({ lofts, birds: [] }, elementFor);
    expectOnScreen(lofts);
  });
});
