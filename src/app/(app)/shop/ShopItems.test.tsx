import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { config } from "@/lib/config";
import type { ShopRow, ShopRows } from "./shop";
import { ShopItems, type SeedBurst } from "./ShopItems";

const css = readFileSync(
  new URL("./ShopItems.module.css", import.meta.url),
  "utf8",
);
const burstCss = readFileSync(
  new URL("./Burst.module.css", import.meta.url),
  "utf8",
);
const rule = (cls: string, sheet = css) =>
  sheet.match(new RegExp(`\\.${cls}\\s*\\{[^}]*\\}`))?.[0] ?? "";

const MOCK: ShopRows = {
  seeds: 240,
  gear: [
    {
      itemId: "goggles",
      name: "Aviator goggles",
      effect: "Holds full speed in rain",
      action: { kind: "owned", label: "Unlocked" },
    },
    {
      itemId: "rainhat",
      name: "Rain hat",
      effect: "Shrugs off downpours",
      action: { kind: "buy", price: 180 },
    },
    {
      itemId: "cap",
      name: "Captain's cap",
      effect: "Steadier in a headwind",
      action: { kind: "buy", price: 240 },
    },
    {
      itemId: "tube",
      name: "Roomy leg tube",
      effect: "Notes up to 280 characters",
      action: { kind: "buy", price: 300 },
    },
    {
      itemId: "booties",
      name: "Rain booties",
      effect: "No muddy feet on the sill",
      action: { kind: "buy", price: 60 },
    },
  ],
  loft: [
    {
      itemId: "birdbath",
      name: "Rooftop birdbath",
      effect: "Feathers stay clean twice as long",
      action: { kind: "buy", price: 220 },
    },
    {
      itemId: "perch",
      name: "Fifth perch",
      effect: "Room for one more bird",
      action: { kind: "short", price: 400, toGo: 160 },
    },
  ],
};

const backpack: ShopRow = {
  itemId: "backpack",
  name: "Tiny backpack",
  effect: "Carries more",
  action: { kind: "buy", price: 450 },
};
const nightgoggles: ShopRow = {
  itemId: "nightgoggles",
  name: "Night-vision goggles",
  effect: "Flies through the night",
  action: { kind: "buy", price: 300 },
};

const render = (
  rows: Pick<ShopRows, "gear" | "loft">,
  burst: SeedBurst | null = null,
) =>
  renderToStaticMarkup(
    <ShopItems
      gear={rows.gear}
      loft={rows.loft}
      burst={burst}
      onBuy={() => {}}
    />,
  ).replaceAll("&#x27;", "'");

const cards = (html: string) =>
  html.match(/<li[^>]*class="[^"]*row[^"]*"[^>]*>.*?<\/li>/g) ?? [];

describe("/shop gear and loft lists (ac-1)", () => {
  it("prices every gear fixture at its config/gear.json price", () => {
    const configPrice = new Map(
      config.gear.items.map((item) => [item.id, item.price]),
    );
    const priced = [...MOCK.gear, backpack, nightgoggles].flatMap((row) =>
      row.action.kind === "buy"
        ? [{ itemId: row.itemId, price: row.action.price }]
        : [],
    );
    expect(priced).toEqual(
      priced.map(({ itemId }) => ({ itemId, price: configPrice.get(itemId) })),
    );
  });

  const html = render(MOCK);

  it("heads the gear list Gear for the flock with Any bird can wear it", () => {
    expect(html).toMatch(/<h2[^>]*>Gear for the flock<\/h2>/);
    expect(html).toContain(">Any bird can wear it<");
  });

  it("heads the loft list For the loft", () => {
    expect(html).toMatch(/<h2[^>]*>For the loft<\/h2>/);
    expect(html.indexOf("For the loft")).toBeGreaterThan(
      html.indexOf("Rain booties"),
    );
  });

  it("draws one card per row in order", () => {
    const names = cards(html).map(
      (card) => card.match(/class="[^"]*name[^"]*">([^<]*)</)?.[1],
    );
    expect(names).toEqual([
      "Aviator goggles",
      "Rain hat",
      "Captain's cap",
      "Roomy leg tube",
      "Rain booties",
      "Rooftop birdbath",
      "Fifth perch",
    ]);
  });

  it("gives every card its effect line", () => {
    const effects = cards(html).map(
      (card) => card.match(/class="[^"]*effect[^"]*">([^<]*)</)?.[1],
    );
    expect(effects).toEqual([
      "Holds full speed in rain",
      "Shrugs off downpours",
      "Steadier in a headwind",
      "Notes up to 280 characters",
      "No muddy feet on the sill",
      "Feathers stay clean twice as long",
      "Room for one more bird",
    ]);
  });

  it("puts each gear icon from assets in a tile tinted as the mock", () => {
    const tiles = cards(html).map(
      (card) =>
        card.match(/<div aria-hidden="true" class="[^"]*tile[^"]*"[^>]*>/)?.[0],
    );
    expect(tiles.every(Boolean)).toBe(true);
    expect(html).toContain('src="/assets/svg/gear/icons/goggles.svg"');
    expect(html).toContain('src="/assets/svg/gear/icons/booties.svg"');
    const tints = tiles.map((tile) => tile?.match(/var\(--coo-(\w+)\)/)?.[1]);
    expect(tints).toEqual([
      "sky",
      "sky",
      "lilac",
      "sun",
      "peach",
      "sky",
      "sun",
    ]);
  });

  it("draws the birdbath and perch icons inline", () => {
    const [bath, perch] = cards(html).slice(5);
    expect(bath).toMatch(/<svg[^>]*viewBox="0 0 32 32"/);
    expect(perch).toMatch(/<svg[^>]*viewBox="0 0 32 32"/);
  });

  it("falls back to a sky tile for gear the mock does not draw", () => {
    const [card] = cards(render({ gear: [backpack], loft: [] }));
    expect(card).toMatch(/class="[^"]*tile[^"]*" style="[^"]*--coo-sky/);
    expect(card).toContain('src="/assets/svg/gear/icons/backpack.svg"');
  });

  it("draws the night-vision goggles in a lilac tile with their icon", () => {
    const [card] = cards(render({ gear: [nightgoggles], loft: [] }));
    expect(card).toMatch(/class="[^"]*tile[^"]*" style="[^"]*--coo-lilac/);
    expect(card).toContain('src="/assets/svg/gear/icons/nightgoggles.svg"');
  });

  it("shows Unlocked as a mint chip on owned gear", () => {
    const [goggles] = cards(html);
    expect(goggles).toMatch(/class="[^"]*chip[^"]*">Unlocked</);
    expect(goggles).not.toContain("<button");
    expect(rule("chip")).toMatch(/background:\s*var\(--coo-mint\)/);
  });

  it("shows In the loft on an owned birdbath", () => {
    const bath: ShopRow = {
      ...MOCK.loft[0],
      action: { kind: "owned", label: "In the loft" },
    };
    const [card] = cards(render({ gear: [], loft: [bath] }));
    expect(card).toMatch(/class="[^"]*chip[^"]*">In the loft</);
  });

  it("shows a seed price button on buyable rows", () => {
    const rainhat = cards(html)[1];
    expect(rainhat).toMatch(
      /<button type="button"[^>]*class="[^"]*price[^"]*"[^>]*><svg[^>]*aria-hidden="true"[^>]*>.*<\/svg><span>180<\/span><\/button>/,
    );
    expect(rule("price")).toMatch(/background:\s*var\(--coo-sun\)/);
    expect(rule("price")).toMatch(/box-shadow:\s*var\(--coo-shadow-1\)/);
  });

  it("shows the price and n to go as text when short of seeds", () => {
    const perch = cards(html)[6];
    expect(perch).not.toContain("<button");
    expect(perch).toMatch(/<span>400<\/span>/);
    expect(perch).toContain(">160 to go<");
  });

  it("holds at 360 px by letting the text wrap beside a fixed action", () => {
    expect(rule("text")).toMatch(/min-width:\s*0/);
    expect(rule("text")).toMatch(/flex:\s*1/);
    expect(rule("chip")).toMatch(/flex-shrink:\s*0/);
    expect(rule("chip")).toMatch(/white-space:\s*nowrap/);
    expect(rule("price")).toMatch(/flex-shrink:\s*0/);
    expect(rule("short")).toMatch(/flex-shrink:\s*0/);
    expect(rule("tile")).toMatch(/flex-shrink:\s*0/);
  });

  it("keeps the mock's outer tile and row height under the global border-box reset", () => {
    const mock = readFileSync(
      new URL("../../../../reference/screens/html/Shop.html", import.meta.url),
      "utf8",
    );
    const tokens = readFileSync(
      new URL("../../../../public/assets/tokens.css", import.meta.url),
      "utf8",
    );
    const resolve = (decl: string) =>
      decl.replace(
        /var\((--coo-[\w-]+)\)/g,
        (_, name: string) =>
          tokens.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1] ?? "",
      );
    const px = (decl: string, prop: string) =>
      Number(
        resolve(decl).match(
          new RegExp(`(?:^|[;{\\s])${prop}:\\s*([\\d.]+)px`),
        )?.[1] ?? 0,
      );
    const padY = (decl: string) => {
      const [top, , bottom = top] = resolve(decl)
        .match(/(?:^|[;{\s])padding:\s*([^;]+);/)![1]
        .trim()
        .split(/\s+/)
        .map(parseFloat);
      return top + bottom;
    };
    const outerHeight = (decl: string, globalBorderBox: boolean) => {
      const borderBox = /box-sizing:\s*border-box/.test(decl)
        ? true
        : /box-sizing:\s*content-box/.test(decl)
          ? false
          : globalBorderBox;
      const border = 2 * px(decl, "border");
      return borderBox ? px(decl, "height") : px(decl, "height") + border;
    };
    const [mockRow, mockTile] = mock
      .match(
        /<div style="(display: flex; align-items: center; gap: 12px; min-height: 62px;[^"]*)"><div aria-hidden="true" style="([^"]*)"/,
      )!
      .slice(1);
    const rowHeight = (row: string, tile: number) =>
      Math.max(px(row, "min-height"), tile + padY(row) + 2 * px(row, "border"));

    const mockTileOuter = outerHeight(mockTile, false);
    const tileOuter = outerHeight(rule("tile"), true);
    expect(mockTileOuter).toBe(52);
    expect(tileOuter).toBe(mockTileOuter);
    expect(rowHeight(rule("row"), tileOuter)).toBe(
      rowHeight(mockRow, mockTileOuter),
    );
    expect(rowHeight(rule("row"), tileOuter)).toBe(69);
  });
});

describe("/shop price buttons (ac-2)", () => {
  const html = render(MOCK);

  it("labels every price button Buy {name} for {price} seeds", () => {
    const labels = [...html.matchAll(/<button[^>]*aria-label="([^"]*)"/g)].map(
      (m) => m[1],
    );
    expect(labels).toEqual([
      "Buy Rain hat for 180 seeds",
      "Buy Captain's cap for 240 seeds",
      "Buy Roomy leg tube for 300 seeds",
      "Buy Rain booties for 60 seeds",
      "Buy Rooftop birdbath for 220 seeds",
    ]);
  });

  it("keeps every price button at least 44 px", () => {
    expect(rule("price")).toMatch(/min-height:\s*var\(--coo-touch\)/);
    expect(rule("price")).toMatch(/min-width:\s*78px/);
  });

  it("shows a focus ring on price buttons", () => {
    expect(css).toMatch(/\.price:focus-visible\s*\{[^}]*outline:/);
  });
});

describe("/shop seed burst (part 4 ac-2)", () => {
  const burstCard = (burst: SeedBurst | null) =>
    cards(render(MOCK, burst)).filter((card) => card.includes("burst"));

  it("draws no burst until an item is bought", () => {
    expect(burstCard(null)).toEqual([]);
  });

  it("plays three seeds from the bought item's row only", () => {
    const [card, ...rest] = burstCard({ itemId: "rainhat", seq: 1 });
    expect(rest).toEqual([]);
    expect(card).toContain("Rain hat");
    const seeds = card.match(/<span class="[^"]*seed[^"]*"/g) ?? [];
    expect(seeds).toHaveLength(3);
    expect(card).toMatch(/<span aria-hidden="true" class="[^"]*burst[^"]*"/);
  });

  it("sends the seeds right, left and up for 1.8 s", () => {
    expect(rule("seed", burstCss)).toMatch(
      /animation:\s*coo-burst 1\.8s ease-out/,
    );
    expect(rule("seedL", burstCss)).toMatch(/animation-name:\s*coo-burst-l/);
    expect(rule("seedU", burstCss)).toMatch(/animation-name:\s*coo-burst-u/);
  });

  it("plays no burst under prefers-reduced-motion", () => {
    expect(burstCss).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.burst \{\s*display: none;/,
    );
  });
});

describe("/shop espresso shot", () => {
  const shot: ShopRow = {
    itemId: "espresso",
    name: "Espresso shot",
    effect: "One night of flying",
    held: 2,
    action: { kind: "buy", price: 25 },
  };
  const card = (row: ShopRow) =>
    cards(render({ gear: [], loft: [row] }))[0] ?? "";

  it("draws the shot in the loft with its effect, price and how many are owned", () => {
    const html = card(shot);
    expect(html).toContain(">Espresso shot<");
    expect(html).toContain("One night of flying");
    expect(html).toContain(">2 owned<");
    expect(html).toMatch(
      /<button[^>]*aria-label="Buy Espresso shot for 25 seeds"[^>]*>.*<span>25<\/span><\/button>/,
    );
    expect(html).toMatch(
      /<div aria-hidden="true" class="[^"]*tile[^"]*"[^>]*><svg/,
    );
  });

  it("shows zero owned to a player who holds none", () => {
    expect(card({ ...shot, held: 0 })).toContain(">0 owned<");
  });

  it("shows no owned count on a row that is not held", () => {
    expect(card({ ...shot, held: undefined })).not.toContain("owned");
  });
});

describe("/shop loft add-ons (#1045 ac-1)", () => {
  const addOns = config.game.loftItems
    .filter((item) => item.id !== "birdbath")
    .map(({ id, name, effect, price }): ShopRow => ({
      itemId: id,
      name,
      effect,
      action: { kind: "buy", price },
    }));
  const [bath, perch] = MOCK.loft;
  const html = render({ gear: [], loft: [bath, ...addOns, perch] });

  it("lists flower boxes, weathervane and espresso cart under For the loft after the birdbath", () => {
    const names = cards(html).map(
      (card) => card.match(/class="[^"]*name[^"]*">([^<]*)</)?.[1],
    );
    expect(names).toEqual([
      "Rooftop birdbath",
      "Flower boxes",
      "Weathervane",
      "Espresso cart",
      "Fifth perch",
    ]);
    expect(html.indexOf("Flower boxes")).toBeGreaterThan(
      html.indexOf("For the loft"),
    );
  });

  it("draws each add-on's tile from its supplied standalone SVG", () => {
    const pieces: Record<string, string> = {
      "flower-boxes": "planter",
      weathervane: "weathervane",
      "espresso-cart": "espresso-cart",
    };
    expect(addOns.map((row) => row.itemId).sort()).toEqual(
      Object.keys(pieces).sort(),
    );
    const byId = new Map(
      cards(html).map((card, i) => [[bath, ...addOns, perch][i].itemId, card]),
    );
    for (const [itemId, piece] of Object.entries(pieces)) {
      const src = `/assets/svg/loft/addons/${piece}.svg`;
      const tile = byId
        .get(itemId)
        ?.match(/<div[^>]*class="[^"]*tile[^"]*"[^>]*>(.*?)<\/div>/)?.[1];
      expect(tile, itemId).toMatch(new RegExp(`^<img[^>]*src="${src}"`));
      expect(tile, `${itemId} draws no art of its own`).not.toContain("<svg");
      expect(
        readFileSync(
          new URL(`../../../../public${src}`, import.meta.url),
          "utf8",
        ),
      ).toContain(`id="${piece}"`);
    }
  });

  it("gives each add-on a buy button with the same row design", () => {
    for (const card of cards(html).slice(1, 4)) {
      expect(card).toMatch(/class="[^"]*tile[^"]*"/);
      expect(card).toMatch(/<button[^>]*aria-label="Buy [^"]+ for \d+ seeds"/);
    }
  });

  it("shows On the roof on an owned add-on", () => {
    const owned: ShopRow = {
      ...addOns[1],
      action: { kind: "owned", label: "On the roof" },
    };
    const [card] = cards(render({ gear: [], loft: [owned] }));
    expect(card).toMatch(/class="[^"]*chip[^"]*">On the roof</);
    expect(card).not.toContain("<button");
  });
});
