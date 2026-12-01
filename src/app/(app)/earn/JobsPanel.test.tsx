import { readFileSync } from "node:fs";
import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
import { SyncContext, type SyncState } from "@/components/SyncProvider";
import type { SyncPayload } from "@/components/sync";
import { ToastProvider } from "@/components/Toasts";
import type { Earn } from "@/server/services/earn";
import {
  FoundList,
  JobsList,
  JobsPanel,
  foundRows,
  runningJobs,
  sendJob,
  tradeAndReload,
} from "./JobsPanel";
import { BirdPicker } from "./BirdPicker";

type Bird = SyncPayload["birds"][number];

const bird = (over: Partial<Bird>): Bird =>
  ({
    id: "b-gerald",
    name: "Gerald",
    status: "home",
    busyKind: null,
    busyUntil: null,
    jobId: null,
    look: "gerald",
    gear: [],
    ...over,
  }) as Bird;

const JOBS: Earn["jobs"] = {
  offers: [
    {
      id: "job-deli",
      text: "Rush an order slip to the deli on 4th",
      minutes: 12,
      pay: 8,
    },
    {
      id: "job-cat",
      text: "Carry a love note for the bodega cat",
      minutes: 40,
      pay: 15,
    },
  ],
  leftToday: 4,
};

const UNTIL = Date.parse("2026-11-20T19:40:00Z");
const NOW = UNTIL - 40 * 60_000;

const list = (props: Partial<Parameters<typeof JobsList>[0]> = {}) => (
  <JobsList
    jobs={JOBS}
    birds={[bird({})]}
    timeZone="UTC"
    nowMs={NOW}
    sending={false}
    onSend={() => {}}
    picking={null}
    onPick={() => {}}
    onUnpick={() => {}}
    {...props}
  />
);

const html = (props: Partial<Parameters<typeof JobsList>[0]> = {}) =>
  renderToStaticMarkup(list(props));

const buttons = (markup: string) =>
  [...markup.matchAll(/<button[^>]*>.*?<\/button>/gs)].map((m) => m[0]);

function clickables(node: ReactNode): ReactElement<{
  children?: ReactNode;
  onClick?: (e?: { currentTarget: unknown }) => void;
}>[] {
  if (
    !isValidElement<{
      children?: ReactNode;
      onClick?: (e?: { currentTarget: unknown }) => void;
    }>(node)
  )
    return [];
  const own = node.props.onClick ? [node] : [];
  return [...own, ...Children.toArray(node.props.children).flatMap(clickables)];
}

const pickerIn = (node: ReactElement<{ children?: ReactNode }>) => {
  const picker = Children.toArray(node.props.children).find(
    (child): child is ReactElement<Parameters<typeof BirdPicker>[0]> =>
      isValidElement(child) && child.type === BirdPicker,
  );
  if (!picker) throw new Error("no BirdPicker in the list");
  return picker;
};

const tree = (props: Partial<Parameters<typeof JobsList>[0]> = {}) =>
  JobsList({
    jobs: JOBS,
    birds: [bird({})],
    timeZone: "UTC",
    nowMs: NOW,
    sending: false,
    onSend: () => {},
    picking: null,
    onPick: () => {},
    onUnpick: () => {},
    ...props,
  });

describe("JobsPanel offers (ac-1)", () => {
  it("draws the Odd jobs heading and subline from the mock", () => {
    const markup = html();
    expect(markup).toContain("Odd jobs");
    expect(markup).toContain("For birds with nothing to do");
  });

  it("shows each offer's text, minutes and pay", () => {
    const markup = html();
    expect(markup).toContain("Rush an order slip to the deli on 4th");
    expect(markup).toContain("12 minutes, pays 8 seeds");
    expect(markup).toContain("Carry a love note for the bodega cat");
    expect(markup).toContain("40 minutes, pays 15 seeds");
  });

  it("says Send a bird on every offer when two birds are home", () => {
    const markup = html({
      birds: [
        bird({ id: "b-ada", name: "Ada", status: "flying" }),
        bird({ id: "b-gerald", name: "Gerald" }),
        bird({ id: "b-pip", name: "Pip" }),
      ],
    });
    const sends = buttons(markup);
    expect(sends).toHaveLength(2);
    for (const b of sends) {
      expect(b).toMatch(/>Send a bird<\/button>$/);
      expect(b).not.toContain("disabled");
    }
  });

  it("opens the picker for that offer instead of sending when two are home", () => {
    const onSend = vi.fn();
    const onPick = vi.fn();
    const [, second] = clickables(
      tree({
        birds: [bird({}), bird({ id: "b-pip", name: "Pip" })],
        onSend,
        onPick,
      }),
    );
    const opener = { tagName: "BUTTON" };
    second.props.onClick?.({ currentTarget: opener });
    expect(onPick).toHaveBeenCalledWith({ offerId: "job-cat", opener });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("draws no picker until Send a bird is tapped", () => {
    const markup = html({
      birds: [bird({}), bird({ id: "b-pip", name: "Pip" })],
    });
    expect(markup).not.toContain('role="dialog"');
  });

  it("lists only the home birds in the open picker, each with avatar and name", () => {
    const markup = html({
      birds: [
        bird({ id: "b-gerald", name: "Gerald" }),
        bird({ id: "b-brenda", name: "Brenda", look: "brenda" }),
        bird({ id: "b-ada", name: "Ada", status: "flying" }),
        bird({ id: "b-kev", name: "Kev", status: "busy", busyKind: "job" }),
      ],
      picking: { offerId: "job-cat", opener: null },
    });
    expect(markup).toMatch(/<div[^>]*role="dialog"[^>]*aria-modal="true"/);
    const dialog = markup.slice(markup.indexOf('role="dialog"'));
    expect(dialog.match(/<svg/g)).toHaveLength(2);
    expect(dialog).toContain(">Gerald<");
    expect(dialog).toContain(">Brenda<");
    expect(dialog).not.toContain(">Ada<");
    expect(dialog).not.toContain(">Kev<");
  });

  it("sends the picked offer with the chosen bird, telling two Pips apart", () => {
    const onSend = vi.fn();
    const onUnpick = vi.fn();
    const picker = pickerIn(
      tree({
        birds: [
          bird({ id: "b-pip-1", name: "Pip" }),
          bird({ id: "b-pip-2", name: "Pip", look: "brenda" }),
        ],
        onSend,
        onUnpick,
        picking: { offerId: "job-cat", opener: null },
      }),
    );
    expect(picker.props.birds.map((b) => b.id)).toEqual(["b-pip-1", "b-pip-2"]);
    const labels = [
      ...renderToStaticMarkup(picker).matchAll(/aria-label="(Pip[^"]*)"/g),
    ].map((m) => m[1]);
    expect(labels).toHaveLength(2);
    expect(labels[0]).not.toBe(labels[1]);

    picker.props.onChoose("b-pip-2");
    expect(onUnpick).toHaveBeenCalledOnce();
    expect(onSend).toHaveBeenCalledWith("job-cat", "b-pip-2");
  });

  it("closes the picker without sending", () => {
    const onSend = vi.fn();
    const onUnpick = vi.fn();
    pickerIn(
      tree({
        birds: [bird({}), bird({ id: "b-pip", name: "Pip" })],
        onSend,
        onUnpick,
        picking: { offerId: "job-cat", opener: null },
      }),
    ).props.onClose();
    expect(onUnpick).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("names the only home bird when the others are busy or flying", () => {
    const onSend = vi.fn();
    const onPick = vi.fn();
    const birds = [
      bird({ id: "b-ada", name: "Ada", status: "flying" }),
      bird({ id: "b-kev", name: "Kev", status: "busy", busyKind: "job" }),
      bird({ id: "b-pip", name: "Pip" }),
    ];
    for (const b of buttons(html({ birds }))) {
      expect(b).toMatch(/>Send Pip<\/button>$/);
      expect(b).not.toContain("disabled");
    }
    const [, second] = clickables(tree({ birds, onSend, onPick }));
    second.props.onClick?.({ currentTarget: {} });
    expect(onSend).toHaveBeenCalledWith("job-cat", "b-pip");
    expect(onPick).not.toHaveBeenCalled();
  });

  it("sends the offer's id with the home bird's id", () => {
    const onSend = vi.fn();
    const [, second] = clickables(
      tree({
        birds: [bird({ id: "b-pip", name: "Pip" })],
        onSend,
      }),
    );
    second.props.onClick?.({ currentTarget: {} });
    expect(onSend).toHaveBeenCalledWith("job-cat", "b-pip");
  });

  it("disables Send with a reason when no bird is home", () => {
    const markup = html({ birds: [bird({ status: "flying" })] });
    for (const b of buttons(markup)) expect(b).toContain("disabled");
    expect(markup).toContain("No bird is home right now.");
  });

  it("disables Send with a reason when today's jobs are used up", () => {
    const markup = html({ jobs: { ...JOBS, leftToday: 0 } });
    for (const b of buttons(markup)) expect(b).toContain("disabled");
    expect(markup).toContain("That&#x27;s all the odd jobs for today.");
  });

  it("keeps Send a bird disabled with the reason when today's jobs are used up and two are home", () => {
    const markup = html({
      jobs: { ...JOBS, leftToday: 0 },
      birds: [bird({}), bird({ id: "b-pip", name: "Pip" })],
    });
    const sends = buttons(markup);
    expect(sends).toHaveLength(2);
    for (const b of sends) {
      expect(b).toContain("disabled");
      expect(b).toContain(">Send a bird<");
    }
    expect(markup).toContain("That&#x27;s all the odd jobs for today.");
  });

  it("disables Send while a job is being sent", () => {
    for (const b of buttons(html({ sending: true })))
      expect(b).toContain("disabled");
  });
});

describe("JobsPanel running jobs (ac-1)", () => {
  const working = bird({
    id: "b-gerald",
    name: "Gerald",
    status: "busy",
    busyKind: "job",
    busyUntil: UNTIL,
  });

  it("finds birds busy on a job and nothing else", () => {
    expect(
      runningJobs([
        working,
        bird({
          id: "b-nap",
          status: "busy",
          busyKind: "nap",
          busyUntil: UNTIL,
        }),
        bird({ id: "b-home" }),
      ]),
    ).toEqual([
      { birdId: "b-gerald", name: "Gerald", until: UNTIL, jobId: null },
    ]);
  });

  it("shows a running job with its return time in the profile timezone", () => {
    const markup = html({ birds: [working], timeZone: "America/New_York" });
    expect(markup).toContain(
      "Gerald is out on an odd job. Home this afternoon.",
    );
    expect(markup).not.toMatch(/\d{1,2}:\d{2}\s?[ap]m/i);
  });

  it("links a running job to its tracker when the job id is known", () => {
    const markup = html({ birds: [{ ...working, jobId: "j-77" }] });
    expect(markup).toMatch(
      /<a[^>]*href="\/jobs\/j-77"[^>]*>Gerald is out on an odd job\. Home this evening\.<\/a>/,
    );
  });

  it("keeps a running job as text when the job id is null", () => {
    const markup = html({ birds: [{ ...working, jobId: null }] });
    expect(markup).toContain("Gerald is out on an odd job. Home this evening.");
    expect(markup).not.toContain("<a");
  });

  it("does not show a napping bird as a job", () => {
    const markup = html({
      birds: [bird({ status: "busy", busyKind: "nap", busyUntil: UNTIL })],
    });
    expect(markup).not.toContain("odd job.");
  });
});

describe("JobsPanel taken offers", () => {
  const [deli, cat] = JOBS.offers;
  const onDeli = bird({
    id: "b-gerald",
    name: "Gerald",
    status: "busy",
    busyKind: "job",
    busyUntil: UNTIL,
    jobId: "j-deli",
  });
  const onCat = bird({
    id: "b-ada",
    name: "Ada",
    status: "busy",
    busyKind: "job",
    busyUntil: UNTIL,
    jobId: "j-cat",
  });
  const home = bird({ id: "b-pip", name: "Pip" });

  it("shows no Send for the taken offer and links its running row (ac-1)", () => {
    const markup = html({
      jobs: { offers: [cat], leftToday: 3 },
      birds: [onDeli, home],
    });
    expect(markup).not.toContain(deli.text);
    expect(markup).toContain(cat.text);
    const sends = buttons(markup);
    expect(sends).toHaveLength(1);
    expect(sends[0]).toContain("Send Pip");
    expect(sends[0]).not.toContain("disabled");
    expect(markup).toMatch(
      /<a[^>]*href="\/jobs\/j-deli"[^>]*>Gerald is out on an odd job\. Home this evening\.<\/a>/,
    );
  });

  it("shows both running rows and no Send while both offers run (ac-3)", () => {
    const markup = html({
      jobs: { offers: [], leftToday: 2 },
      birds: [onDeli, onCat, home],
    });
    expect(buttons(markup)).toEqual([]);
    expect(markup).toContain('href="/jobs/j-deli"');
    expect(markup).toContain('href="/jobs/j-cat"');
    expect(markup).toContain("Gerald is out on an odd job.");
    expect(markup).toContain("Ada is out on an odd job.");
    expect(markup).not.toContain("That&#x27;s all the odd jobs for today.");
  });

  it("says the day's jobs are used up only when none are left (ac-3)", () => {
    const markup = html({
      jobs: { offers: [], leftToday: 0 },
      birds: [onDeli, onCat, home],
    });
    expect(buttons(markup)).toEqual([]);
    expect(markup).toContain("That&#x27;s all the odd jobs for today.");
  });
});

describe("sendJob (ac-1)", () => {
  const STARTED = { ok: true as const, data: { job: { id: "j-77" } } };

  it("starts the job, refreshes sync and opens the job tracker", async () => {
    const calls: string[] = [];
    const start = vi.fn(async () => {
      calls.push("start");
      return STARTED;
    });
    const toast = vi.fn();
    const changed = vi.fn(async () => {});
    await sendJob(
      "job-deli",
      "b-gerald",
      start,
      () => calls.push("refresh"),
      changed,
      toast,
      (path) => calls.push(`open ${path}`),
    );
    expect(start).toHaveBeenCalledWith("job-deli", "b-gerald");
    expect(calls).toEqual(["start", "refresh", "open /jobs/j-77"]);
    expect(changed).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("stays on Earn with the server's refusal as a toast", async () => {
    const toast = vi.fn();
    const refresh = vi.fn();
    const changed = vi.fn(async () => {});
    const open = vi.fn();
    await sendJob(
      "job-deli",
      "b-gerald",
      async () => ({ ok: false, message: "Gerald is not home right now." }),
      refresh,
      changed,
      toast,
      open,
    );
    expect(toast).toHaveBeenCalledWith("Gerald is not home right now.");
    expect(refresh).toHaveBeenCalled();
    expect(changed).toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("stays pending after a refusal until the Earn reload finishes", async () => {
    let finishReload = () => {};
    let done = false;
    const sent = sendJob(
      "job-deli",
      "b-gerald",
      async () => ({ ok: false, message: "No." }),
      () => {},
      () => new Promise<void>((resolve) => (finishReload = resolve)),
      vi.fn(),
      vi.fn(),
    ).then(() => (done = true));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(done).toBe(false);
    finishReload();
    await sent;
    expect(done).toBe(true);
  });
});

describe("JobsPanel mounted (ac-1)", () => {
  const render = (data: SyncPayload | null) =>
    renderToStaticMarkup(
      <SyncContext.Provider
        value={
          {
            data,
            error: null,
            offsetMs: 0,
            refresh: () => {},
          } satisfies SyncState
        }
      >
        <ToastProvider>
          <JobsPanel jobs={JOBS} found={[]} onChanged={async () => {}} />
        </ToastProvider>
      </SyncContext.Provider>,
    );

  it("reads birds and the timezone from sync", () => {
    const markup = render({
      me: { timezone: "America/New_York" },
      serverNow: NOW,
      birds: [
        bird({
          id: "b-ada",
          name: "Ada",
          status: "busy",
          busyKind: "job",
          busyUntil: UNTIL,
        }),
        bird({ id: "b-gerald", name: "Gerald" }),
      ],
    } as unknown as SyncPayload);
    expect(markup).toContain("Ada is out on an odd job. Home this afternoon.");
    expect(markup).toContain("Send Gerald");
  });

  it("keeps Send disabled until the first sync lands", () => {
    const markup = render(null);
    expect(markup).toContain("Rush an order slip to the deli on 4th");
    for (const b of buttons(markup)) expect(b).toContain("disabled");
  });
});

const found = (id: string, birdId: string | null, value: number) => ({
  id,
  objectId: "bottle-cap",
  name: "Bottle cap",
  value,
  birdId,
});

const FOUND: Earn["found"] = [
  found("f1", "b-gerald", 4),
  found("f2", "b-gerald", 6),
  found("f3", "b-gerald", 4),
];

const foundHtml = (props: Partial<Parameters<typeof FoundList>[0]> = {}) =>
  renderToStaticMarkup(
    <FoundList
      found={FOUND}
      birds={[bird({})]}
      trading={false}
      onTrade={() => {}}
      {...props}
    />,
  );

describe("JobsPanel found objects (ac-1)", () => {
  it("says who brought back how many things, with the trade sum", () => {
    const markup = foundHtml();
    expect(markup).toContain("Found on the way home");
    expect(markup).toContain("Gerald brought back 3 things.");
    const [trade] = buttons(markup);
    expect(trade).toContain("Trade for 14");
    expect(trade).not.toContain("disabled");
  });

  it("groups finds by bird and sums every find into one trade", () => {
    expect(
      foundRows(
        [...FOUND, found("f4", "b-pip", 5), found("f5", null, 1)],
        [bird({}), bird({ id: "b-pip", name: "Pip" })],
      ),
    ).toEqual({
      lines: [
        "Gerald brought back 3 things.",
        "Pip brought back 1 thing.",
        "A bird brought back 1 thing.",
      ],
      sum: 20,
    });
  });

  it("draws nothing when nothing was found", () => {
    expect(foundHtml({ found: [] })).toBe("");
  });

  it("calls onTrade when Trade is pressed", () => {
    const onTrade = vi.fn();
    const [trade] = clickables(
      FoundList({ found: FOUND, birds: [], trading: false, onTrade }),
    );
    trade.props.onClick?.();
    expect(onTrade).toHaveBeenCalledTimes(1);
  });

  it("disables Trade while a trade is in flight", () => {
    const [trade] = buttons(foundHtml({ trading: true }));
    expect(trade).toContain("disabled");
  });
});

describe("tradeAndReload (ac-1)", () => {
  it("trades once, then refreshes sync and reloads Earn's seed count", async () => {
    const calls: string[] = [];
    const trade = vi.fn(async () => {
      calls.push("trade");
      return { ok: true as const, data: { seeds: 254, traded: 14 } };
    });
    const toast = vi.fn();
    await tradeAndReload(
      trade,
      () => calls.push("refresh"),
      async () => {
        calls.push("changed");
      },
      toast,
    );
    expect(trade).toHaveBeenCalledTimes(1);
    expect(calls).toEqual(["trade", "refresh", "changed"]);
    expect(toast).not.toHaveBeenCalled();
  });

  it("shows a failed trade as a toast", async () => {
    const toast = vi.fn();
    await tradeAndReload(
      async () => ({ ok: false, message: "We could not reach the loft." }),
      () => {},
      async () => {},
      toast,
    );
    expect(toast).toHaveBeenCalledWith("We could not reach the loft.");
  });
});

describe("JobsPanel found mounted (ac-1)", () => {
  it("names the finder from sync", () => {
    const markup = renderToStaticMarkup(
      <SyncContext.Provider
        value={
          {
            data: {
              me: { timezone: "UTC" },
              birds: [bird({ id: "b-ada", name: "Ada" })],
            } as unknown as SyncPayload,
            error: null,
            offsetMs: 0,
            refresh: () => {},
          } satisfies SyncState
        }
      >
        <ToastProvider>
          <JobsPanel
            jobs={JOBS}
            found={[found("f1", "b-ada", 3), found("f2", "b-ada", 2)]}
            onChanged={async () => {}}
          />
        </ToastProvider>
      </SyncContext.Provider>,
    );
    expect(markup).toContain("Ada brought back 2 things.");
    expect(markup).toContain("Trade for 5");
  });
});

describe("JobsPanel styles", () => {
  const css = readFileSync(
    new URL("./Earn.module.css", import.meta.url),
    "utf8",
  );

  it("gives the Send button a 44 px touch target in sun yellow", () => {
    expect(css).toMatch(/\.send\s*{[^}]*min-height:\s*var\(--coo-touch\)/);
    expect(css).toMatch(/\.send\s*{[^}]*background:\s*var\(--coo-sun\)/);
  });
});
