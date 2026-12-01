import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { MapOptions } from "maplibre-gl";

type Bundle = typeof import("maplibre-gl") & {
  __Camera: new (options: object) => {
    setEventedParent: (parent: object) => void;
    resize: (width: number, height: number) => void;
    jumpTo: (options: object) => void;
  };
  __createMapStore: () => object;
  __mapDefaults: Record<string, unknown>;
  __locale: Record<string, string>;
};

const INTERNALS =
  "\nexport { Camera as __Camera, createMapStore as __createMapStore, defaultOptions$4 as __mapDefaults, defaultLocale as __locale };\n";

async function loadBundle(): Promise<Bundle> {
  const require = createRequire(import.meta.url);
  const root = dirname(require.resolve("maplibre-gl/package.json"));
  const { version } = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  ) as { version: string };
  const dir = join(root, "..", ".cache", "real-maplibre");
  const file = join(dir, `maplibre-gl-dev-${version}.mjs`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    file,
    readFileSync(join(root, "dist", "maplibre-gl-dev.mjs"), "utf8") + INTERNALS,
  );
  return import(/* @vite-ignore */ pathToFileURL(file).href);
}

export type FakeElement = {
  key: string;
  children: FakeElement[];
  parent: FakeElement | undefined;
  style: Record<string, string>;
};

export function fakeElement(key = "") {
  const classes = new Set<string>();
  const children: FakeElement[] = [];
  const el: FakeElement & Record<string, unknown> = {
    key,
    children,
    parent: undefined,
    style: {},
    classList: {
      add: (...names: string[]) => names.forEach((n) => classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
      contains: (name: string) => classes.has(name),
      toggle: (name: string, on: boolean) =>
        on ? classes.add(name) : classes.delete(name),
    },
    setAttribute() {},
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll: () => [],
    appendChild(child: FakeElement) {
      child.parent = el;
      children.push(child);
      return child;
    },
    remove() {
      if (!el.parent) return;
      el.parent.children.splice(el.parent.children.indexOf(el), 1);
      el.parent = undefined;
    },
  };
  return el;
}

export async function realMapLibre() {
  const bundle = await loadBundle();
  const maps: InstanceType<Bundle["Map"]>[] = [];

  function CameraMap(options: MapOptions) {
    const o = { ...bundle.__mapDefaults, ...options };
    const container = options.container as unknown as {
      clientWidth: number;
      clientHeight: number;
    };
    const camera = new bundle.__Camera({
      store: bundle.__createMapStore(),
      minZoom: o.minZoom,
      maxZoom: o.maxZoom,
      minPitch: o.minPitch,
      maxPitch: o.maxPitch,
      bearingSnap: o.bearingSnap,
      zoomSnap: o.zoomSnap,
      renderWorldCopies: o.renderWorldCopies,
      transformConstrain: o.transformConstrain,
      renderLoop: { requestRenderFrame: () => 0, cancelRenderFrame() {} },
    });
    const map = Object.assign(Object.create(bundle.Map.prototype), {
      _camera: camera,
      _canvasContainer: fakeElement(),
      _locale: bundle.__locale,
      _clickTolerance: o.clickTolerance,
      style: undefined,
      terrain: undefined,
      touchZoomRotate: { disableRotation() {} },
      keyboard: { disableRotation() {} },
      setStyle() {
        return map;
      },
      resize() {
        return map;
      },
      remove() {},
    });
    camera.setEventedParent(map);
    camera.resize(container.clientWidth, container.clientHeight);
    camera.jumpTo({ center: o.center, zoom: o.zoom });
    maps.push(map);
    return map;
  }

  return {
    lib: {
      Map: CameraMap as unknown as Bundle["Map"],
      Marker: bundle.Marker,
      LngLatBounds: bundle.LngLatBounds,
      setWorkerUrl: () => {},
    },
    maps,
  };
}
