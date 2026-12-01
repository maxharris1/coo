import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { AtcView } from "@/server/services/atc/get";
import { descendants, stubDom, type DomNode } from "@/test/fakeDom";
import { FLIGHT, JOB, VIEW } from "./fixtures.testkit";

const { harness } = vi.hoisted(() => ({
  harness: {
    publish: (() => {}) as (view: AtcView) => void,
    elements: new Map<string, DomNode>(),
    tapMap: () => {},
    corner: { offsetHeight: 0 },
    resized: (() => {}) as () => void,
  },
}));

vi.mock("maplibre-gl", () => ({}));
vi.mock("@/components/Bird", () => ({ Bird: () => null }));
vi.mock("@/components/SyncProvider", () => ({
  useSync: () => ({ offsetMs: 0 }),
}));
vi.mock("./atcPoll", () => ({
  startAtcPoll: ({
    onResult,
  }: {
    onResult: (r: { ok: true; view: AtcView }) => void;
  }) => {
    harness.publish = (view) => onResult({ ok: true, view });
    return () => {};
  },
}));
vi.mock("./startAtcMap", () => ({
  startAtcMap: ({
    container,
    onMapTap,
  }: {
    container: DomNode;
    onMapTap: () => void;
  }) => {
    harness.tapMap = onMapTap;
    Object.assign(container, {
      querySelector: (selector: string) =>
        selector === ".maplibregl-ctrl-bottom-right" ? harness.corner : null,
    });
    return {
      show: (view: AtcView, elementFor: (key: string) => DomNode) => {
        harness.elements = new Map(
          [
            ...view.lofts.map((l) => `loft:${l.id}`),
            ...view.birds.map((b) => `${b.kind}:${b.id}`),
          ].map((key) => [key, elementFor(key)]),
        );
      },
      dispose: () => {},
    };
  },
}));

const { AtcMap } = await import("./AtcMap");

afterEach(() => {
  vi.useRealTimers();
});

async function mount(atMs: number) {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(atMs);
  const container = stubDom();
  Object.assign(document, { visibilityState: "visible" });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: (entries: { target: unknown }[]) => void) {
        harness.resized = () => cb([{ target: harness.corner }]);
      }
      observe(target: unknown) {
        if (target !== harness.corner)
          throw new Error("observed the wrong node");
      }
      disconnect() {}
    },
  );
  const root = createRoot(container as unknown as Element);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
  await act(async () => root.render(<AtcMap />));
  await act(async () => {
    await vi.dynamicImportSettled();
  });

  const nodes = () => [
    ...descendants(container),
    ...[...harness.elements.values()].flatMap((el) => descendants(el)),
  ];
  const marker = (label: RegExp) =>
    nodes().find(
      (n) => n.tagName === "BUTTON" && label.test(n.attrs["aria-label"] ?? ""),
    );
  const card = () => {
    const dialog = nodes().find((n) => n.attrs.role === "dialog");
    return dialog && textOf(dialog);
  };
  const tap = async (label: RegExp) => {
    const button = marker(label)!;
    const host = [...harness.elements.values()].find((el) =>
      el.contains(button),
    )!;
    const event = new Event("click", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "target", { value: button });
    await act(async () => host.dispatchEvent(event));
  };
  return {
    root: container.childNodes[0],
    publish: (view: AtcView) => act(async () => harness.publish(view)),
    advance: (ms: number) => act(async () => vi.advanceTimersByTime(ms)),
    marker,
    card,
    tap,
  };
}

const textOf = (n: DomNode): string =>
  n.nodeType === 3
    ? ((n as unknown as { nodeValue: string }).nodeValue ?? "")
    : n.childNodes.length
      ? n.childNodes.map(textOf).join(" ")
      : (n.textContent ?? "");

const MID = (JOB.startedAt + JOB.endsAt) / 2;

describe("AtcMap cards read the clock, not the last poll (ac-1)", () => {
  it("shows a job's turn home when tapped after the midpoint with no new poll", async () => {
    const atc = await mount(MID - 2000);
    await atc.publish(VIEW);
    expect(atc.marker(/^Dot/)?.attrs["aria-label"]).toBe("Dot, @max_8714, out");

    await atc.advance(4000);
    await atc.tap(/^Dot/);

    expect(atc.card()).toContain("@max_8714, home");
    expect(atc.marker(/^Dot/)?.attrs["aria-label"]).toBe(
      "Dot, @max_8714, home",
    );
  });

  it("updates an open card's route as the clock passes the midpoint", async () => {
    const atc = await mount(MID - 2000);
    await atc.publish(VIEW);
    await atc.tap(/^Dot/);
    expect(atc.card()).toContain("@max_8714, out");

    await atc.advance(4000);

    expect(atc.card()).toContain("@max_8714, home");
  });

  it("gives a flight's ETA from the clock at the tap", async () => {
    const atc = await mount(FLIGHT.arriveAt - 3 * 60 * 60 * 1000);
    await atc.publish(VIEW);
    const before = await (async () => {
      await atc.tap(/^Pip/);
      return atc.card();
    })();

    await atc.advance(3 * 60 * 60 * 1000 - 30_000);

    expect(atc.card()).not.toBe(before);
    expect(atc.card()).toContain("Lands any minute now");
  });
});

describe("AtcMap closes a card whose marker is gone (ac-1)", () => {
  it("does not reopen a card when its loft comes back on a later poll", async () => {
    const atc = await mount(MID);
    await atc.publish(VIEW);
    await atc.tap(/Loft of @rosa/);
    expect(atc.card()).toContain("@rosa");

    await atc.publish({ ...VIEW, lofts: VIEW.lofts.slice(0, 1) });
    expect(atc.card()).toBeUndefined();

    await atc.publish(VIEW);
    expect(atc.card()).toBeUndefined();
  });

  it("does not reopen a card when its bird comes back on a later poll", async () => {
    const atc = await mount(MID);
    await atc.publish(VIEW);
    await atc.tap(/^Dot/);
    expect(atc.card()).toContain("Dot");

    await atc.publish({ ...VIEW, birds: [FLIGHT] });
    expect(atc.card()).toBeUndefined();

    await atc.publish(VIEW);
    expect(atc.card()).toBeUndefined();
  });
});

describe("AtcMap keeps the map attribution visible under a card (docs/09-map.md)", () => {
  it("lifts the card by the attribution corner's live height", async () => {
    const atc = await mount(MID);
    const style = new Map<string, string>();
    Object.assign(atc.root, {
      style: { setProperty: (k: string, v: string) => style.set(k, v) },
    });

    harness.corner.offsetHeight = 64;
    harness.resized();
    expect(style.get("--atc-attribution")).toBe("64px");

    harness.corner.offsetHeight = 44;
    harness.resized();
    expect(style.get("--atc-attribution")).toBe("44px");
  });
});
