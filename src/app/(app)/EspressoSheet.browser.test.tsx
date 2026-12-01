import { fileURLToPath } from "node:url";
import {
  chromium,
  type Browser,
  type Page,
  type Route,
} from "@playwright/test";
import { build, type Rolldown } from "vite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { config } from "@/lib/config";

const ORIGIN = "https://coo.test";
const INSTALL = "npx playwright install chromium";
const price = config.game.consumables.find((c) => c.id === "espresso")!.price;

const STUBS: Record<string, string> = {
  "@/components/SyncProvider": `export const useSync = () => ({ refresh: () => window.__refresh() });`,
  "@/components/Toasts": `export const useToast = () => () => {};`,
  "virtual:entry": `
    import { createElement } from "react";
    import { createRoot } from "react-dom/client";
    import { EspressoSheet } from "@/app/(app)/EspressoSheet";
    const root = createRoot(document.getElementById("root"));
    const show = (seeds) =>
      root.render(createElement(EspressoSheet, { seeds, held: 0, onClose: () => {} }));
    window.__refresh = () => show(window.__seedsAfter);
    show(${price});
  `,
};

const SRC = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");

async function bundle() {
  const out = (await build({
    configFile: false,
    logLevel: "silent",
    root: fileURLToPath(new URL("../../../", import.meta.url)),
    resolve: {
      alias: { "@": SRC },
    },
    define: { "process.env.NODE_ENV": JSON.stringify("development") },
    plugins: [
      {
        name: "espresso-harness",
        enforce: "pre",
        resolveId: (id) => {
          const key = id.replace(SRC, "@").replace(/\.tsx$/, "");
          return key in STUBS ? `\0${key}` : null;
        },
        load: (id) => (id.startsWith("\0") ? STUBS[id.slice(1)] : null),
      },
    ],
    build: {
      write: false,
      minify: false,
      cssCodeSplit: false,
      rollupOptions: { input: "virtual:entry" },
    },
  })) as Rolldown.RolldownOutput;
  const files = out.output;
  const js = files.find((f) => f.type === "chunk")!.code;
  const css = files
    .filter((f) => f.type === "asset" && f.fileName.endsWith(".css"))
    .map((f) => (f.type === "asset" ? String(f.source) : ""))
    .join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}</style></head>
<body><div id="root"></div><script type="module">${js.replaceAll("</script", "<\\/script")}</script></body></html>`;
}

let browser: Browser;
let html: string;
let page: Page;

beforeAll(async () => {
  html = await bundle();
  try {
    browser = await chromium.launch();
  } catch (error) {
    throw new Error(`Chromium is missing. Run \`${INSTALL}\`.\n${error}`);
  }
}, 60_000);

afterAll(() => browser?.close());

afterEach(() => page?.close());

async function open(seedsAfter: number) {
  page = await browser.newPage();
  const posted: Route[] = [];
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/") {
      return route.fulfill({ body: html, contentType: "text/html" });
    }
    if (pathname === "/api/shop/buy") {
      posted.push(route);
      return;
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(`${ORIGIN}/`);
  await page.evaluate((n) => {
    (window as unknown as { __seedsAfter: number }).__seedsAfter = n;
  }, seedsAfter);
  await page.getByRole("button", { name: /^Buy Espresso/ }).waitFor();
  return posted;
}

const focused = () =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    const confirm = document.querySelector("[aria-busy]");
    return {
      label: el?.getAttribute("aria-label") ?? el?.textContent ?? "",
      enabled: !(el as HTMLButtonElement | null)?.disabled,
      inConfirm: Boolean(confirm?.contains(el)),
    };
  });

async function buyAndHold() {
  await page.keyboard.press("Tab");
  expect((await focused()).label).toMatch(/^Buy Espresso/);
  await page.keyboard.press("Enter");
  expect(await focused()).toMatchObject({ label: "Buy it", inConfirm: true });
  await page.keyboard.press("Tab");
  expect(await focused()).toMatchObject({ label: "Not now", inConfirm: true });
  await page.keyboard.press("Tab");
  expect(await focused()).toMatchObject({ label: "Buy it", inConfirm: true });
  await page.keyboard.press("Enter");
  await expect.poll(() => page.locator("[aria-busy=true]").count()).toBe(1);
}

async function staysInsideWhilePending() {
  expect((await focused()).inConfirm).toBe(true);
  for (const shift of [false, true]) {
    await page.keyboard.press(shift ? "Shift+Tab" : "Tab");
    expect((await focused()).inConfirm).toBe(true);
  }
  await page.getByText("Close", { exact: true }).focus();
  expect((await focused()).inConfirm).toBe(true);
  await page.keyboard.press("Tab");
  expect((await focused()).inConfirm).toBe(true);
}

describe("focus in the buy confirmation while Buy it is pending (#1047 ac-1)", () => {
  it("keeps focus inside the confirmation, then lands on Close when the bought shot leaves too few seeds", async () => {
    const posted = await open(0);
    await buyAndHold();
    await staysInsideWhilePending();
    await expect.poll(() => posted.length).toBe(1);
    await posted[0]!.fulfill({ json: { me: {}, closet: [] } });
    await expect.poll(() => page.locator("[aria-busy]").count()).toBe(0);
    await expect
      .poll(focused)
      .toMatchObject({ label: "Close", enabled: true, inConfirm: false });
  });

  it("keeps focus inside the confirmation, then lands back on Buy when the purchase fails", async () => {
    const posted = await open(price);
    await buyAndHold();
    await staysInsideWhilePending();
    await expect.poll(() => posted.length).toBe(1);
    await posted[0]!.fulfill({ status: 500, json: {} });
    await expect.poll(() => page.locator("[aria-busy]").count()).toBe(0);
    await expect
      .poll(focused)
      .toMatchObject({ enabled: true, inConfirm: false });
    expect((await focused()).label).toMatch(/^Buy Espresso/);
  });

  it("lands back on Buy after Not now", async () => {
    await open(price);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    expect(await focused()).toMatchObject({
      label: "Not now",
      inConfirm: true,
    });
    await page.keyboard.press("Enter");
    await expect.poll(() => page.locator("[aria-busy]").count()).toBe(0);
    await expect
      .poll(async () => (await focused()).label)
      .toMatch(/^Buy Espresso/);
  });
});
