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
  onMapTap,
}: {
  lib: MapLib;
  container: HTMLElement;
  nowMs: () => number;
  onMapTap: () => void;
}): AtcMap {
  const mounted = mountMap(
    lib,
    container,
    {
      style: MAP_STYLES.day,
      center: [-98, 39],
      zoom: 3,
      maxZoom: 17,
      maxPitch: 0,
      transformConstrain: (center, zoom) => ({ center, zoom }),
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    },
    { compact: true },
  );
  const m = mounted.map;
  m.touchZoomRotate.disableRotation();
  m.keyboard.disableRotation();
  // Markers live inside the map container, so tapping one also fires a map click.
  m.on("click", (e) => {
    const target = e.originalEvent.target as Element | null;
    if (!target?.closest?.(".maplibregl-marker")) onMapTap();
  });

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
      const [first, ...rest] = [
        ...view.lofts,
        ...view.birds.map((b) => placeBird(b, now)),
      ];
      if (!fitted && first) {
        fitted = true;
        const bounds = new lib.LngLatBounds(
          [first.lon, first.lat],
          [first.lon, first.lat],
        );
        for (const p of rest) bounds.extend([p.lon, p.lat]);
        m.fitBounds(bounds, FIT);
      }

      drop(lofts, new Set(view.lofts.map(loftKey)), (marker) => marker);
      drop(birds, new Set(view.birds.map(birdKey)), (entry) => entry.marker);
      for (const loft of view.lofts) {
        const key = loftKey(loft);
        const at: [number, number] = [loft.lon, loft.lat];
        const marker =
          lofts.get(key)?.setLngLat(at) ??
          new lib.Marker({ element: elementFor(key), anchor: "bottom" })
            .setLngLat(at)
            .addTo(m);
        lofts.set(key, marker);
      }
      for (const bird of view.birds) {
        const key = birdKey(bird);
        const p = placeBird(bird, now);
        const at: [number, number] = [p.lon, p.lat];
        const marker =
          birds.get(key)?.marker.setLngLat(at) ??
          new lib.Marker({ element: elementFor(key) }).setLngLat(at).addTo(m);
        birds.set(key, { marker, bird });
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
