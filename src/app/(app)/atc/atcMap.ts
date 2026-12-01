import type { Marker } from "maplibre-gl";
import { MAP_STYLES } from "@/components/MapView";
import { mountMap } from "@/components/mountMap";
import type { AtcBird, AtcView } from "@/server/services/atc/get";
import { birdKey, isNight, loftKey, placeBird } from "./atcModel";

type MapLib = Pick<
  typeof import("maplibre-gl"),
  "Map" | "Marker" | "LngLatBounds" | "setWorkerUrl"
>;

export type AtcMap = {
  show: (view: AtcView, elementFor: (key: string) => HTMLElement) => void;
  dispose: () => void;
};

const FIT = { padding: 48, maxZoom: 12, animate: false } as const;

export function startAtcMap({
  lib,
  container,
  nowMs,
}: {
  lib: MapLib;
  container: HTMLElement;
  nowMs: () => number;
}): AtcMap {
  const mounted = mountMap(
    lib,
    container,
    {
      style: MAP_STYLES.day,
      center: [-98, 39],
      zoom: 3,
      minZoom: 1,
      maxZoom: 17,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    },
    { compact: true },
  );
  const m = mounted.map;
  m.touchZoomRotate.disableRotation();
  m.keyboard.disableRotation();

  const lofts = new Map<string, Marker>();
  const birds = new Map<string, { marker: Marker; bird: AtcBird }>();
  let style: string = MAP_STYLES.day;
  let fitted = false;

  const tick = () => {
    const now = nowMs();
    for (const { marker, bird } of birds.values()) {
      const p = placeBird(bird, now);
      marker.setLngLat([p.lon, p.lat]);
    }
    frame = requestAnimationFrame(tick);
  };
  let frame = requestAnimationFrame(tick);

  const drop = <T>(
    markers: Map<string, T>,
    keep: Set<string>,
    at: (t: T) => Marker,
  ) => {
    for (const [key, entry] of markers) {
      if (keep.has(key)) continue;
      at(entry).remove();
      markers.delete(key);
    }
  };

  return {
    show(view, elementFor) {
      const now = nowMs();
      drop(lofts, new Set(view.lofts.map(loftKey)), (marker) => marker);
      drop(birds, new Set(view.birds.map(birdKey)), (entry) => entry.marker);
      for (const loft of view.lofts) {
        const key = loftKey(loft);
        const marker =
          lofts.get(key) ??
          new lib.Marker({ element: elementFor(key), anchor: "bottom" }).addTo(
            m,
          );
        marker.setLngLat([loft.lon, loft.lat]);
        lofts.set(key, marker);
      }
      for (const bird of view.birds) {
        const key = birdKey(bird);
        const p = placeBird(bird, now);
        const marker =
          birds.get(key)?.marker ??
          new lib.Marker({ element: elementFor(key) }).addTo(m);
        marker.setLngLat([p.lon, p.lat]);
        birds.set(key, { marker, bird });
      }

      if (!fitted) {
        fitted = true;
        const points = [
          ...view.lofts,
          ...view.birds.map((b) => placeBird(b, now)),
        ];
        const [first, ...rest] = points;
        if (first) {
          const bounds = new lib.LngLatBounds(
            [first.lon, first.lat],
            [first.lon, first.lat],
          );
          for (const p of rest) bounds.extend([p.lon, p.lat]);
          m.fitBounds(bounds, FIT);
        }
      }

      const { lng, lat } = m.getCenter();
      const next =
        MAP_STYLES[isNight({ lat, lon: lng }, now) ? "night" : "day"];
      if (next !== style) {
        style = next;
        m.setStyle(next, { diff: false });
      }
    },
    dispose() {
      cancelAnimationFrame(frame);
      for (const marker of lofts.values()) marker.remove();
      for (const { marker } of birds.values()) marker.remove();
      lofts.clear();
      birds.clear();
      mounted.dispose();
    },
  };
}
