import { config } from "@/lib/config";
import {
  priced,
  type BuyRow,
  type PricedAction,
  type ShopRow,
} from "./shop/shop";

const SHOT = config.game.consumables.find((c) => c.id === "espresso");
if (!SHOT) throw new Error("config/game.json has no espresso consumable");

export const shot = SHOT;

export function shotRow(seeds: number, held: number): ShopRow<PricedAction> {
  const { id, name, effect, price } = shot;
  return {
    itemId: id,
    name,
    effect,
    held,
    action: priced(price, seeds >= price, price - seeds),
  };
}

export async function buyShot(
  row: BuyRow,
  deps: {
    buy(row: BuyRow): Promise<{ ok: true } | { ok: false; message: string }>;
    refresh(): void;
    toast(message: string): void;
    burst(): void;
  },
): Promise<void> {
  const result = await deps.buy(row);
  if (result.ok) deps.burst();
  else deps.toast(result.message);
  deps.refresh();
}
