"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bird, type GearId, type Look } from "@/components/Bird";
import { useSync } from "@/components/SyncProvider";
import { config } from "@/lib/config";
import type { AtcView } from "@/server/services/atc/get";
import styles from "./Atc.module.css";
import {
  birdKey,
  birdLabel,
  cardFor,
  loftKey,
  loftLabel,
  placeBird,
  type AtcCard,
} from "./atcModel";
import { startAtcMap, type AtcMap as AtcMapHandle } from "./startAtcMap";
import { startAtcPoll } from "./atcPoll";

const UNREACHABLE = "We could not reach the loft. Try again.";
const TICK_MS = 1000;
const clockMs = (offsetMs: number) => Date.now() + offsetMs;

type Scene = {
  view: AtcView;
  els: Map<string, HTMLDivElement>;
};

const keysOf = (view: AtcView) => [
  ...view.lofts.map(loftKey),
  ...view.birds.map(birdKey),
];

export function AtcMap() {
  const { offsetMs } = useSync();
  const offset = useRef(offsetMs);
  const atc = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const handle = useRef<AtcMapHandle | null>(null);
  const elements = useRef(new Map<string, HTMLDivElement>());
  const [ready, setReady] = useState(false);
  const [scene, setScene] = useState<Scene | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const select = (key: string) => {
    setNowMs(clockMs(offset.current));
    setSelected(key);
  };
  const card =
    scene && selected
      ? cardFor(
          scene.view,
          selected,
          nowMs,
          Intl.DateTimeFormat().resolvedOptions().timeZone,
        )
      : null;

  useEffect(() => {
    offset.current = offsetMs;
  }, [offsetMs]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(clockMs(offset.current)), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let corner: ResizeObserver | undefined;
    void import("maplibre-gl").then((lib) => {
      if (cancelled || !container.current) return;
      handle.current = startAtcMap({
        lib,
        container: container.current,
        nowMs: () => clockMs(offset.current),
        onMapTap: () => setSelected(null),
      });
      corner = new ResizeObserver(([entry]) =>
        atc.current?.style.setProperty(
          "--atc-attribution",
          `${(entry.target as HTMLElement).offsetHeight}px`,
        ),
      );
      corner.observe(
        container.current.querySelector(".maplibregl-ctrl-bottom-right")!,
      );
      setReady(true);
    });
    return () => {
      cancelled = true;
      corner?.disconnect();
      handle.current?.dispose();
      handle.current = null;
    };
  }, []);

  useEffect(
    () =>
      startAtcPoll({
        fetch,
        win: window,
        doc: document,
        everyMs: config.game.atc.pollSeconds * 1000,
        onResult: (r) => {
          setFailed(!r.ok);
          if (!r.ok) return;
          const els = new Map(
            keysOf(r.view).map((key) => [
              key,
              elements.current.get(key) ?? document.createElement("div"),
            ]),
          );
          elements.current = els;
          setScene({ view: r.view, els });
          setNowMs(clockMs(offset.current));
          setSelected((key) => (key && els.has(key) ? key : null));
        },
      }),
    [],
  );

  const open = card !== null;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const marker = selected ? elements.current.get(selected) : undefined;
      setSelected(null);
      marker?.querySelector("button")?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, selected]);

  useEffect(() => {
    if (!scene || !ready) return;
    handle.current?.show(scene.view, (key) => scene.els.get(key)!);
  }, [scene, ready]);

  return (
    <div ref={atc} className={styles.atc}>
      <div ref={container} className={styles.map} />
      {failed && (
        <p role="alert" className={styles.error}>
          {UNREACHABLE}
        </p>
      )}
      {scene?.view.lofts.map((loft) =>
        createPortal(
          <button
            type="button"
            className={styles.marker}
            aria-label={loftLabel(loft.handle)}
            onClick={() => select(loftKey(loft))}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/svg/map/pin-loft.svg"
              alt=""
              width={32}
              height={40}
              style={{ display: "block" }}
            />
          </button>,
          scene.els.get(loftKey(loft))!,
          loftKey(loft),
        ),
      )}
      {scene?.view.birds.map((bird) => {
        const key = birdKey(bird);
        return createPortal(
          <button
            type="button"
            className={styles.marker}
            aria-label={birdLabel(bird, nowMs)}
            onClick={() => select(key)}
          >
            <Bird
              look={bird.bird.look as Look}
              gear={bird.bird.gear as GearId[]}
              pose="fly"
              animated
              size={82}
              flip={placeBird(bird, nowMs).west}
            />
          </button>,
          scene.els.get(key)!,
          key,
        );
      })}
      {card && <Card card={card} onClose={() => setSelected(null)} />}
    </div>
  );
}

function Card({ card, onClose }: { card: AtcCard; onClose: () => void }) {
  const title = card.kind === "bird" ? card.name : card.handle;
  return (
    <div role="dialog" aria-label={title} className={styles.card}>
      <div className={styles.cardText}>
        <p className={styles.cardTitle}>{title}</p>
        {card.kind === "bird" && (
          <>
            <p className={styles.cardLine}>{card.route}</p>
            <p className={styles.cardLine}>{card.eta}</p>
          </>
        )}
      </div>
      <button
        type="button"
        className={styles.close}
        aria-label={config.copy.atc.close}
        onClick={onClose}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/svg/icons/close.svg" alt="" width={20} height={20} />
      </button>
    </div>
  );
}
