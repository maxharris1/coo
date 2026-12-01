import {
  useCallback,
  useId,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import { useSync } from "@/components/SyncProvider";
import { useToast } from "@/components/Toasts";
import { buyShot, shot, shotRow } from "./espressoBuy";
import styles from "./EspressoSheet.module.css";
import { Burst } from "./shop/Burst";
import { ConfirmBuy } from "./shop/ConfirmBuy";
import { CupIcon } from "./shop/CupIcon";
import { buyItem, purchase, toGoLine } from "./shop/shop";

const { name, effect, price } = shot;

const FOCUSABLE = "button, a[href], [tabindex]:not([tabindex='-1'])";

const focusables = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (c) => !(c as HTMLButtonElement).disabled,
  );

const entry = (root: HTMLElement) => focusables(root)[0] ?? root;

export function EspressoSheet({
  seeds,
  held,
  onClose,
}: {
  seeds: number;
  held: number;
  onClose: () => void;
}) {
  const titleId = useId();
  const toast = useToast();
  const { refresh } = useSync();
  const [state, dispatch] = useReducer(purchase, { kind: "idle" });
  const [burst, setBurst] = useState(0);
  const row = shotRow(seeds, held);
  const { action } = row;
  if (state.kind === "confirming" && action.kind !== "buy")
    dispatch({ type: "cancel" });
  const sheet = useRef<HTMLDivElement | null>(null);
  const buyButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const confirmBox = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });

  const onConfirm = async () => {
    if (state.kind !== "confirming") return;
    confirmBox.current?.focus();
    dispatch({ type: "confirm" });
    await buyShot(state.row, {
      buy: buyItem,
      refresh,
      toast,
      burst: () => setBurst((n) => n + 1),
    });
    dispatch({ type: "settled" });
  };

  const mountConfirm = useCallback((box: HTMLDivElement) => {
    confirmBox.current = box;
    entry(box).focus();
    return () => {
      confirmBox.current = null;
      queueMicrotask(() => {
        const to = sheet.current;
        if (!to) return;
        const buy = buyButton.current;
        (buy && !buy.disabled ? buy : (closeButton.current ?? to)).focus();
      });
    };
  }, []);

  const mountDialog = useCallback((el: HTMLDivElement) => {
    const opener = document.activeElement as HTMLElement | null;
    sheet.current = el;
    el.focus();
    const top = () => el.querySelector<HTMLElement>("[role='dialog']") ?? el;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      } else if (e.key === "Tab") {
        e.preventDefault();
        const box = top();
        const items = focusables(box);
        const at = items.indexOf(e.target as HTMLElement);
        (
          items.at(
            e.shiftKey ? Math.max(at, 0) - 1 : (at + 1) % items.length,
          ) ?? box
        ).focus();
      }
    };
    let last: HTMLElement = el;
    let check: ReturnType<typeof setTimeout> | undefined;
    const back = () => {
      const box = top();
      const usable =
        box.contains(last) && !(last as HTMLButtonElement).disabled;
      (usable ? last : entry(box)).focus();
    };
    const contain = () => {
      if (!top().contains(document.activeElement)) back();
    };
    const onFocusIn = (e: FocusEvent) => {
      if (top().contains(e.target as Node)) last = e.target as HTMLElement;
      else back();
    };
    const onFocusOut = () => {
      clearTimeout(check);
      check = setTimeout(contain);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("focus", contain);
    return () => {
      clearTimeout(check);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("focus", contain);
      sheet.current = null;
      opener?.focus();
    };
  }, []);

  return (
    <div className={styles.layer}>
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        className={styles.scrim}
        onClick={onClose}
      />
      <div
        ref={mountDialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={styles.sheet}
      >
        <span aria-hidden="true" className={styles.grab} />
        <div className={styles.head}>
          <span aria-hidden="true" className={styles.tile}>
            <CupIcon />
          </span>
          <h2 id={titleId} className={styles.title}>
            {name}
          </h2>
        </div>
        <p className={styles.line}>{effect}</p>
        <p className={styles.price}>{`${price} seeds`}</p>
        <p className={styles.line}>
          {`You hold ${held} ${held === 1 ? "shot" : "shots"}`}
        </p>
        <div className={styles.buyAt}>
          {action.kind === "buy" ? (
            <button
              ref={buyButton}
              type="button"
              aria-label={`Buy ${name} for ${price} seeds`}
              className={styles.buy}
              onClick={() => dispatch({ type: "tap", row: { ...row, action } })}
            >
              Buy
            </button>
          ) : (
            <button
              ref={buyButton}
              type="button"
              disabled
              aria-label={`Buy ${name}, ${toGoLine(action.toGo)}`}
              className={styles.buy}
            >
              {toGoLine(action.toGo)}
            </button>
          )}
          {burst > 0 && <Burst key={burst} className={styles.burst} />}
        </div>
        <button
          ref={closeButton}
          type="button"
          className={styles.close}
          onClick={onClose}
        >
          Close
        </button>
        {state.kind !== "idle" && (
          <ConfirmBuy
            ref={mountConfirm}
            row={state.row}
            busy={state.kind === "buying"}
            onConfirm={() => void onConfirm()}
            onCancel={() => dispatch({ type: "cancel" })}
          />
        )}
      </div>
    </div>
  );
}
