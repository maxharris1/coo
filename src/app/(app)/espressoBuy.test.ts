import { describe, expect, it, vi } from "vitest";
import { config } from "@/lib/config";
import { buyShot, shotRow } from "./espressoBuy";
import { buyItem, type BuyRow } from "./shop/shop";

const { price } = config.game.consumables.find((c) => c.id === "espresso")!;

const buyable = (): BuyRow => {
  const row = shotRow(price, 0);
  if (row.action.kind !== "buy") throw new Error("expected a buy row");
  return { ...row, action: row.action };
};

const answering = (status: number, body: unknown) =>
  vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
    Response.json(body, { status }),
  );

const deps = (fetchImpl: ReturnType<typeof answering>) => ({
  buy: (row: BuyRow) => buyItem(row, fetchImpl),
  refresh: vi.fn(),
  toast: vi.fn(),
  burst: vi.fn(),
});

describe("the espresso row (#1047 ac-2)", () => {
  it("is buyable at the config price when the player has enough seeds", () => {
    expect(shotRow(price, 3)).toMatchObject({
      itemId: "espresso",
      held: 3,
      action: { kind: "buy", price },
    });
  });

  it("is short by the missing seeds when the player has too few", () => {
    expect(shotRow(price - 7, 0).action).toEqual({
      kind: "short",
      price,
      toGo: 7,
    });
  });
});

describe("buying an espresso shot (#1047 ac-1)", () => {
  it("posts espresso to the store's buy endpoint, bursts seeds and refreshes sync", async () => {
    const fetchImpl = answering(200, { me: {}, closet: [] });
    const d = deps(fetchImpl);
    await buyShot(buyable(), d);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("/api/shop/buy");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      itemId: "espresso",
      price,
    });
    expect(d.burst).toHaveBeenCalledOnce();
    expect(d.refresh).toHaveBeenCalledOnce();
    expect(d.toast).not.toHaveBeenCalled();
  });

  it("shows the refusal, bursts nothing and still refreshes sync", async () => {
    const message = "You need more seeds.";
    const d = deps(answering(409, { error: { code: "conflict", message } }));
    await buyShot(buyable(), d);
    expect(d.toast).toHaveBeenCalledWith(message);
    expect(d.burst).not.toHaveBeenCalled();
    expect(d.refresh).toHaveBeenCalledOnce();
  });
});
