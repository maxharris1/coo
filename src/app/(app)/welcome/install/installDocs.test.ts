import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { detectPlatform } from "@/lib/platform";
import { snapshot, UA } from "@/test/fixtures/platform";
import { useInstall } from "./Install";
import { installFlow, installStep, type InstallState } from "./installFlow";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const doc = (name: string) =>
  readFileSync(
    new URL(`../../../../../docs/${name}`, import.meta.url),
    "utf8",
  ).replace(/\s+/g, " ");

const notifications = doc("10-notifications.md");
const screens = doc("07-screens.md");

const ANDROID: Record<string, string> = {
  Chrome: UA.androidChrome,
  Edge: UA.androidEdge,
  "Samsung Internet": UA.androidSamsung,
  Opera: UA.androidOpera,
  Firefox: UA.androidFirefox,
};

const IPHONE: Record<string, string> = {
  CriOS: UA.iphoneChrome,
  FxiOS: UA.iphoneFirefox,
  EdgiOS: UA.iphoneEdge,
};

const names = (list: string) =>
  list
    .replace(/ and other Chromium browsers$/, "")
    .split(/, | and /)
    .map((name) => name.trim());

describe("Home screen install docs on iPhone Chrome, Firefox and Edge", () => {
  it("say these browsers hand off to Safari, as detectPlatform does", () => {
    const tokens = notifications.match(
      /`detectPlatform` reads ((?:`\w+`(?:, | and ))+`\w+`) as in-app with `openIn: "(\w+)"`/,
    );
    expect(tokens, "documented iPhone browser tokens").not.toBeNull();
    const documented = [...tokens![1].matchAll(/`(\w+)`/g)].map((m) => m[1]);
    expect(documented).toEqual(Object.keys(IPHONE));
    for (const token of documented) {
      expect(detectPlatform(snapshot(IPHONE[token]))).toEqual({
        kind: "in-app",
        openIn: tokens![2],
      });
    }
  });

  it("do not claim only Safari can add a web app to the Home Screen", () => {
    expect(notifications).not.toMatch(/only Safari can add/i);
  });
});

describe("Home screen install docs on Android", () => {
  it.each([
    ["docs/10-notifications.md", notifications],
    ["docs/07-screens.md", screens],
  ])("%s names browsers that get the button and menu fallback", (_, text) => {
    const list = text.match(
      /Android browsers whose user agent carries `Chrome\/` \(([^)]+)\)/,
    )?.[1];
    expect(list, "documented Chromium browser list").toBeDefined();
    const documented = names(list!);
    expect(documented).toContain("Samsung Internet");
    for (const name of documented) {
      const platform = detectPlatform(snapshot(ANDROID[name]));
      const waiting = installStep(platform);
      expect(waiting, name).toEqual({ kind: "waiting" });
      const menu = installFlow(waiting, { type: "waitedOut" });
      expect(menu, name).toEqual({ kind: "menu" });
      expect(installFlow(menu, { type: "promptReady" }), name).toEqual({
        kind: "prompt",
      });
    }
    expect(text).not.toMatch(/Android Chrome (?:or|and) Edge/);
  });

  it.each([
    ["docs/10-notifications.md", notifications],
    ["docs/07-screens.md", screens],
  ])("%s names the Android browsers that skip, and they skip", (_, text) => {
    const skipped = text.match(
      /without `Chrome\/` in (?:the|its) user agent[^(]*\((\w+), for one\)/,
    )?.[1];
    expect(skipped, "documented Android browser that skips").toBeDefined();
    const ua = ANDROID[skipped!];
    expect(installStep(detectPlatform(snapshot(ua)))).toEqual({
      kind: "skip",
    });
    expect(
      installStep(detectPlatform(snapshot(ua, { hasInstallPrompt: true }))),
    ).toEqual({ kind: "prompt" });
  });
});

async function mountAfterEarlyPrompt(userAgent: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { userAgent, maxTouchPoints: 5 });
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), {
      HTMLIFrameElement: class {},
      matchMedia: () => ({ matches: false }),
      sessionStorage: { getItem: () => null, setItem() {} },
    }),
  );
  vi.stubGlobal("document", new EventTarget());
  window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true }));
  let state: InstallState = { kind: "detecting" };
  const Probe = () => {
    state = useInstall().state;
    return null;
  };
  const container = Object.assign(new EventTarget(), {
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    ownerDocument: document,
  });
  const root = createRoot(container as unknown as Element);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
  await act(async () => root.render(createElement(Probe)));
  return state;
}

describe("Home screen install docs on a prompt fired before the page mounts", () => {
  it.each([
    ["Chrome", "waiting"],
    ["Firefox", "skip"],
  ])("useInstall on Android %s ignores it: %s", async (name, kind) => {
    const state = await mountAfterEarlyPrompt(ANDROID[name]);
    expect(state.kind).toBe(kind);
  });

  it.each([
    ["docs/10-notifications.md", notifications],
    ["docs/07-screens.md", screens],
  ])("%s ties no browser to whether the prompt already fired", (_, text) => {
    expect(text).not.toMatch(/\bfired\b/i);
  });
});
