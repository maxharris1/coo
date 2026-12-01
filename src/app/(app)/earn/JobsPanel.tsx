"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSync } from "@/components/SyncProvider";
import type { SyncPayload } from "@/components/sync";
import { useToast } from "@/components/Toasts";
import { fuzzyWhen } from "@/lib/format";
import type { Earn } from "@/server/services/earn";
import { BirdPicker } from "./BirdPicker";
import { startJob, tradeFound, type Result, type Started } from "./earn";
import styles from "./Earn.module.css";

type Bird = Pick<
  SyncPayload["birds"][number],
  | "id"
  | "name"
  | "status"
  | "busyKind"
  | "busyUntil"
  | "jobId"
  | "look"
  | "gear"
>;

export type Picking = { offerId: string; opener: HTMLElement | null };

export type RunningJob = {
  birdId: string;
  name: string;
  until: number | null;
  jobId: string | null;
};

export const onJob = (b: Pick<Bird, "status" | "busyKind">) =>
  b.status === "busy" && b.busyKind === "job";

const sendBlock = (jobs: Earn["jobs"], homeCount: number): string | null =>
  jobs.leftToday === 0
    ? "That's all the odd jobs for today."
    : homeCount
      ? null
      : "No bird is home right now.";

const canPick = (
  jobs: Earn["jobs"],
  birds: Pick<Bird, "id" | "status">[],
  picking: Picking,
): boolean =>
  sendBlock(jobs, birds.filter((b) => b.status === "home").length) === null &&
  jobs.offers.some((o) => o.id === picking.offerId);

export const runningJobs = (birds: Bird[]): RunningJob[] =>
  birds.filter(onJob).map((b) => ({
    birdId: b.id,
    name: b.name,
    until: b.busyUntil,
    jobId: b.jobId,
  }));

export async function sendJob(
  jobId: string,
  birdId: string,
  start: (jobId: string, birdId: string) => Promise<Result<Started>>,
  refresh: () => void,
  onChanged: () => Promise<void>,
  toast: (message: string) => void,
  open: (path: string) => void,
): Promise<void> {
  const result = await start(jobId, birdId);
  refresh();
  if (result.ok) return open(`/jobs/${result.data.job.id}`);
  toast(result.message);
  await onChanged();
}

export async function tradeAndReload(
  trade: () => Promise<Result<unknown>>,
  refresh: () => void,
  onChanged: () => Promise<void>,
  toast: (message: string) => void,
): Promise<void> {
  const result = await trade();
  if (!result.ok) toast(result.message);
  refresh();
  await onChanged();
}

export function foundRows(
  found: Earn["found"],
  birds: Pick<Bird, "id" | "name">[],
): { lines: string[]; sum: number } {
  const counts = new Map<string | null, number>();
  for (const item of found)
    counts.set(item.birdId, (counts.get(item.birdId) ?? 0) + 1);
  const names = new Map(birds.map((b) => [b.id, b.name]));
  return {
    lines: [...counts].map(
      ([birdId, n]) =>
        `${(birdId && names.get(birdId)) ?? "A bird"} brought back ${n} ${n === 1 ? "thing" : "things"}.`,
    ),
    sum: found.reduce((total, item) => total + item.value, 0),
  };
}

export function FoundList({
  found,
  birds,
  trading,
  onTrade,
}: {
  found: Earn["found"];
  birds: Pick<Bird, "id" | "name">[];
  trading: boolean;
  onTrade: () => void;
}) {
  if (found.length === 0) return null;
  const { lines, sum } = foundRows(found, birds);
  return (
    <section aria-labelledby="earn-found" className={styles.jobs}>
      <h2 id="earn-found" className={styles.payTitle}>
        Found on the way home
      </h2>
      <div className={styles.found}>
        <div className={styles.foundText}>
          {lines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
        <button
          type="button"
          className={styles.trade}
          disabled={trading}
          onClick={onTrade}
        >
          {`Trade for ${sum}`}
        </button>
      </div>
    </section>
  );
}

export function JobsList({
  jobs,
  birds,
  timeZone,
  nowMs,
  sending,
  onSend,
  picking,
  onPick,
  onUnpick,
}: {
  jobs: Earn["jobs"];
  birds: Bird[];
  timeZone: string;
  nowMs: number;
  sending: boolean;
  onSend: (jobId: string, birdId: string) => void;
  picking: Picking | null;
  onPick: (picking: Picking) => void;
  onUnpick: () => void;
}) {
  const home = birds.filter((b) => b.status === "home");
  const [only] = home;
  const reason = sendBlock(jobs, home.length);
  return (
    <section aria-labelledby="earn-jobs" className={styles.jobs}>
      <div className={styles.jobsHead}>
        <h2 id="earn-jobs" className={styles.payTitle}>
          Odd jobs
        </h2>
        <div className={styles.jobsSub}>For birds with nothing to do</div>
      </div>
      {runningJobs(birds).map((job) => {
        const text =
          job.until === null
            ? `${job.name} is out on an odd job.`
            : `${job.name} is out on an odd job. Home ${fuzzyWhen(job.until, nowMs, timeZone)}.`;
        return job.jobId === null ? (
          <div key={job.birdId} className={styles.running}>
            {text}
          </div>
        ) : (
          <Link
            key={job.birdId}
            href={`/jobs/${job.jobId}`}
            className={styles.running}
          >
            {text}
          </Link>
        );
      })}
      {jobs.offers.map((offer) => (
        <div key={offer.id} className={styles.offer}>
          <div className={styles.offerText}>
            <div className={styles.offerTitle}>{offer.text}</div>
            <div className={styles.offerMeta}>
              {`${offer.minutes} minutes, pays ${offer.pay} seeds`}
            </div>
          </div>
          <button
            type="button"
            className={styles.send}
            disabled={sending || reason !== null}
            onClick={(e) =>
              home.length === 1
                ? onSend(offer.id, only.id)
                : onPick({ offerId: offer.id, opener: e.currentTarget })
            }
          >
            {home.length === 0
              ? "Send"
              : home.length === 1
                ? `Send ${only.name}`
                : "Send a bird"}
          </button>
        </div>
      ))}
      {reason && <p className={styles.jobsReason}>{reason}</p>}
      {picking && canPick(jobs, birds, picking) && (
        <BirdPicker
          birds={home}
          opener={picking.opener}
          onChoose={(birdId) => {
            onUnpick();
            onSend(picking.offerId, birdId);
          }}
          onClose={onUnpick}
        />
      )}
    </section>
  );
}

export function JobsPanel({
  jobs,
  found,
  onChanged,
}: {
  jobs: Earn["jobs"];
  found: Earn["found"];
  onChanged: () => Promise<void>;
}) {
  const { data, refresh } = useSync();
  const toast = useToast();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [picking, setPicking] = useState<Picking | null>(null);
  const onSend = (jobId: string, birdId: string) => {
    setSending(true);
    void sendJob(jobId, birdId, startJob, refresh, onChanged, toast, (path) =>
      router.push(path),
    ).finally(() => setSending(false));
  };
  const [trading, setTrading] = useState(false);
  const onTrade = () => {
    setTrading(true);
    void tradeAndReload(tradeFound, refresh, onChanged, toast).finally(() =>
      setTrading(false),
    );
  };
  const birds = data?.birds ?? [];
  if (picking && !canPick(jobs, birds, picking)) setPicking(null);
  return (
    <>
      <JobsList
        jobs={jobs}
        birds={birds}
        timeZone={data?.me.timezone ?? "UTC"}
        nowMs={data?.serverNow ?? 0}
        sending={sending}
        onSend={onSend}
        picking={picking}
        onPick={setPicking}
        onUnpick={() => setPicking(null)}
      />
      <FoundList
        found={found}
        birds={birds}
        trading={trading}
        onTrade={onTrade}
      />
    </>
  );
}
