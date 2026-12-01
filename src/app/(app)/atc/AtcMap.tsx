"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bird, type GearId, type Look } from "@/components/Bird";
import { useSync } from "@/components/SyncProvider";
import { config } from "@/lib/config";
import type { AtcView } from "@/server/services/atc/get";
import styles from "./Atc.module.css";
import { birdKey, loftKey, placeBird } from "./atcModel";
import { startAtcMap, type AtcMap as AtcMapHandle } from "./startAtcMap";
import { startAtcPoll } from "./atcPoll";

const UNREACHABLE = "We could not reach the loft. Try again.";

type Scene = {
  view: AtcView;
  els: Map<string, HTMLDivElement>;
  nowMs: number;
};

const keysOf = (view: AtcView) => [
  ...view.lofts.map(loftKey),
  ...view.birds.map(birdKey),
];

export function AtcMap() {
  const { offsetMs } = useSync();
  const offset = useRef(offsetMs);
  const container = useRef<HTMLDivElement>(null);
  const handle = useRef<AtcMapHandle | null>(null);
  const elements = useRef(new Map<string, HTMLDivElement>());
  const [ready, setReady] = useState(false);
  const [scene, setScene] = useState<Scene | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    offset.current = offsetMs;
  }, [offsetMs]);

  useEffect(() => {
    let cancelled = false;
    void import("maplibre-gl").then((lib) => {
      if (cancelled || !container.current) return;
      handle.current = startAtcMap({
        lib,
        container: container.current,
        nowMs: () => Date.now() + offset.current,
      });
      setReady(true);
    });
    return () => {
      cancelled = true;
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
          setScene({ view: r.view, els, nowMs: Date.now() + offset.current });
        },
      }),
    [],
  );

  useEffect(() => {
    if (!scene || !ready) return;
    handle.current?.show(scene.view, (key) => scene.els.get(key)!);
  }, [scene, ready]);

  return (
    <div className={styles.atc}>
      <div ref={container} className={styles.map} />
      {failed && (
        <p role="alert" className={styles.error}>
          {UNREACHABLE}
        </p>
      )}
      {scene?.view.lofts.map((loft) =>
        createPortal(
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src="/assets/svg/map/pin-loft.svg"
            alt={loft.handle}
            width={32}
            height={40}
            style={{ display: "block" }}
          />,
          scene.els.get(loftKey(loft))!,
          loftKey(loft),
        ),
      )}
      {scene?.view.birds.map((bird) =>
        createPortal(
          <Bird
            look={bird.bird.look as Look}
            gear={bird.bird.gear as GearId[]}
            pose="fly"
            animated
            size={82}
            flip={placeBird(bird, scene.nowMs).west}
            title={bird.bird.name}
          />,
          scene.els.get(birdKey(bird))!,
          birdKey(bird),
        ),
      )}
    </div>
  );
}
