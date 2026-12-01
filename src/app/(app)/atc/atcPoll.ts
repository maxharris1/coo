import type { AtcView } from "@/server/services/atc/get";

export function startAtcPoll({
  fetch: fetchImpl,
  win,
  doc,
  everyMs,
  onResult,
}: {
  fetch: typeof fetch;
  win: EventTarget;
  doc: EventTarget & { visibilityState: DocumentVisibilityState };
  everyMs: number;
  onResult: (r: { ok: true; view: AtcView } | { ok: false }) => void;
}): () => void {
  const lifetime = new AbortController();
  let loading = false;

  const run = async () => {
    try {
      const res = await fetchImpl("/api/atc", {
        cache: "no-store",
        signal: lifetime.signal,
      });
      const view = res.ok ? ((await res.json()) as AtcView) : null;
      if (!lifetime.signal.aborted)
        onResult(view ? { ok: true, view } : { ok: false });
    } catch {
      if (!lifetime.signal.aborted) onResult({ ok: false });
    }
  };
  const poll = () => {
    if (loading || lifetime.signal.aborted) return;
    if (doc.visibilityState !== "visible") return;
    loading = true;
    void run().finally(() => {
      loading = false;
    });
  };

  const timer = setInterval(poll, everyMs);
  win.addEventListener("focus", poll);
  doc.addEventListener("visibilitychange", poll);
  poll();

  return () => {
    lifetime.abort();
    clearInterval(timer);
    win.removeEventListener("focus", poll);
    doc.removeEventListener("visibilitychange", poll);
  };
}
