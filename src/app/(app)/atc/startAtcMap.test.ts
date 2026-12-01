import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAP_STYLES } from "@/components/MapView";
import {
  FakeMap,
  FakeMarker,
  fakeMaplibre,
  maps,
  nextFrame,
  resetFakes,
  stubBrowser,
} from "@/test/fakeMapLibre";
import type { AtcView } from "@/server/services/atc/get";
import { placeBird } from "./atcModel";
import { startAtcMap, type AtcMap } from "./startAtcMap";
import { DEPART, FLIGHT, JOB, VIEW } from "./fixtures.testkit";

class AtcFakeMap extends FakeMap {
  fits: [number, number][][] = [];
  styles: unknown[] = [];
  center = { lng: -80, lat: 41 };
  fitBounds(bounds: { points: [number, number][] }) {
    this.fits.push(bounds.points);
    return this;
  }
  getCenter() {
    return this.center;
  }
  setStyle(...args: unknown[]) {
    this.styles.push(args[0]);
    return this;
  }
}

const live = new Set<AtcFakeMarker>();

class AtcFakeMarker extends FakeMarker {
  constructor(readonly options: { element: { key: string } }) {
    super();
    live.add(this);
  }
  remove() {
    live.delete(this);
    return this;
  }
}

class Bounds {
  points: [number, number][];
  constructor(a: [number, number]) {
    this.points = [a];
  }
  extend(p: [number, number]) {
    this.points.push(p);
    return this;
  }
}

const lib = {
  ...fakeMaplibre,
  Map: AtcFakeMap,
  Marker: AtcFakeMarker,
  LngLatBounds: Bounds,
} as unknown as Parameters<typeof startAtcMap>[0]["lib"];

const elementFor = (key: string) => ({ key }) as unknown as HTMLElement;
const markerOf = (key: string) =>
  [...live].find((m) => m.options.element.key === key);
const keysOnMap = () => [...live].map((m) => m.options.element.key).sort();
const map = () => maps.at(-1) as unknown as AtcFakeMap;

const MIDDAY_NY = Date.UTC(2026, 10, 20, 17, 0);
const MIDNIGHT_NY = Date.UTC(2026, 10, 21, 5, 0);
let now: number;
let atc: AtcMap;
let taps: number;

const click = (inMarker: boolean) => {
  const target = {
    closest: (selector: string) =>
      inMarker && selector === ".maplibregl-marker" ? {} : null,
  };
  for (const fn of map().handlers.click ?? [])
    fn({ originalEvent: { target } });
};

beforeEach(() => {
  stubBrowser(vi);
  live.clear();
  now = DEPART + 30 * 60 * 1000;
  taps = 0;
  atc = startAtcMap({
    lib,
    container: { clientWidth: 390, clientHeight: 800 } as HTMLElement,
    nowMs: () => now,
    onMapTap: () => taps++,
  });
});

afterEach(() => {
  atc.dispose();
  resetFakes();
  vi.unstubAllGlobals();
});

describe("startAtcMap", () => {
  it("mounts the day style from MapView (ac-3)", () => {
    expect(map().options.style).toBe(MAP_STYLES.day);
  });

  it("shows every loft with the loft pin and every bird (ac-3)", () => {
    atc.show(VIEW, elementFor);
    expect(keysOnMap()).toEqual(["flight:f1", "job:j1", "loft:p1", "loft:p2"]);
    expect(markerOf("loft:p2")?.lngLat).toEqual([-87.63, 41.88]);
  });

  it("fits every loft and bird on the first load (ac-3)", () => {
    atc.show(VIEW, elementFor);
    const flight = placeBird(FLIGHT, now);
    const job = placeBird(JOB, now);
    expect(map().fits).toEqual([
      [
        [-73.99, 40.73],
        [-87.63, 41.88],
        [flight.lon, flight.lat],
        [job.lon, job.lat],
      ],
    ]);
  });

  it("never refits or follows a bird on later polls (ac-3)", () => {
    atc.show(VIEW, elementFor);
    now += 15_000;
    atc.show({ ...VIEW, lofts: [...VIEW.lofts] }, elementFor);
    nextFrame();
    expect(map().fits).toHaveLength(1);
    expect(map().eased).toBe(0);
  });

  it("waits for the first poll with anything on it before fitting", () => {
    atc.show({ lofts: [], birds: [] }, elementFor);
    expect(map().fits).toEqual([]);
    atc.show(VIEW, elementFor);
    atc.show(VIEW, elementFor);
    expect(map().fits).toHaveLength(1);
  });

  it("adds and removes markers as polls change (ac-5)", () => {
    atc.show(VIEW, elementFor);
    const pin = markerOf("loft:p1");
    const next: AtcView = {
      lofts: [VIEW.lofts[0], { id: "p3", handle: "ana", lat: 42, lon: -71 }],
      birds: [JOB],
    };
    atc.show(next, elementFor);
    expect(keysOnMap()).toEqual(["job:j1", "loft:p1", "loft:p3"]);
    expect(markerOf("loft:p1")).toBe(pin);
  });

  it("moves birds every frame from the local clock (ac-4)", () => {
    atc.show(VIEW, elementFor);
    now += 20 * 60 * 1000;
    nextFrame();
    const flight = placeBird(FLIGHT, now);
    const job = placeBird(JOB, now);
    expect(markerOf("flight:f1")?.lngLat).toEqual([flight.lon, flight.lat]);
    expect(markerOf("job:j1")?.lngLat).toEqual([job.lon, job.lat]);
  });

  it("switches to the night style when the sun is down at the centre (ac-3)", () => {
    now = MIDDAY_NY;
    atc.show(VIEW, elementFor);
    expect(map().styles).toEqual([]);
    now = MIDNIGHT_NY;
    atc.show(VIEW, elementFor);
    expect(map().styles).toEqual([MAP_STYLES.night]);
    now = MIDDAY_NY + 24 * 60 * 60 * 1000;
    atc.show(VIEW, elementFor);
    expect(map().styles).toEqual([MAP_STYLES.night, MAP_STYLES.day]);
  });

  it("removes every marker and the map on dispose", () => {
    atc.show(VIEW, elementFor);
    atc.dispose();
    expect(live.size).toBe(0);
    expect(map().removed).toBe(true);
  });

  it("reports a tap on the map itself so the card can close", () => {
    atc.show(VIEW, elementFor);
    click(false);
    expect(taps).toBe(1);
  });

  it("ignores a map click that came from tapping a marker", () => {
    atc.show(VIEW, elementFor);
    click(true);
    expect(taps).toBe(0);
  });
});
