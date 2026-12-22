import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { formatDate } from "@bibliothecadao/types";
import { createRoot, type Root } from "react-dom/client";
import { createRoutesFromChildren, MemoryRouter, Routes, useLocation, type RouteObject } from "react-router-dom";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { appRoutes, RETIRED_REDIRECTS } from "@/app";
import { noteDefaultWallet } from "@/hooks/context/default-wallet";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { PwaUpdateRuntime } from "@/pwa/pwa-update-prompt";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { releaseWaiting, withdrawRelease } from "@/testing/waiting-release";
import { words } from "@/ui/design-system/kit/words";

import { REALMS_MARK } from "@/ui/design-system/icon-meaning";

import { PageFrame } from "./page-frame";
import { TABS } from "./tabs";
import { setViewportWidth } from "./test-viewport";

// Every service stays silent: the guard holds the frame, not the data, so each page shows its waiting state.
vi.hoisted(() => vi.stubGlobal("fetch", () => new Promise<Response>(() => {})));
vi.mock("@/runtime/l2-rpc", async (actual) => ({
  ...(await actual<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => ({
    callContract: ({ entrypoint }: { entrypoint: string }) =>
      entrypoint === "get_escape_and_status" ? Promise.resolve(RECOVERY_UNDER_WAY) : new Promise(() => {}),
  }),
}));

const RECOVERY_READY_AT = 1_900_000_000;
const RECOVERY_UNDER_WAY = [`0x${RECOVERY_READY_AT.toString(16)}`, "0x2", "0x0", "0x4", "0x99", "0x1"];
const REMEMBERED_WALLET = { address: "0x6c3d", credentialId: "passkey", publicKeyX: "0x1", origin: "", rpId: "" };

const SIZES = [
  [390, 844],
  [360, 640],
  [1440, 900],
  [1920, 1080],
] as const;

/** The four places, the tabs' own pages. */
const PLACES = new Set(TABS.map((tab) => tab.to));
/** A page that is its own scroller: on a phone it fills the page over the tabs, with no footer under it. */
const FILL_PATHS = new Set(["/chat"]);
const SCENE_PATHS = new Set(["/season"]);
const OTHER_PATHS = ["/blitz/0x111"];
const CONTROLS = "a[href], button, input, select, textarea";

/**
 * The app shell's pages (the route without a path), each with a sample for its parameters. Former addresses
 * only lead to Play (app-hosting.test.ts holds them), so they draw no page of their own.
 */
const shellPaths = (): string[] => {
  const shell = createRoutesFromChildren(appRoutes).find((route) => route.path === undefined) as RouteObject;
  const retired: readonly string[] = RETIRED_REDIRECTS.map(([path]) => path);
  return (shell.children ?? [])
    .map((route) =>
      route.index
        ? "/"
        : `/${route.path}`.replace("*", "nothing-here").replace(":code", "ABCD2345").replace(/:\w+/, "0x111"),
    )
    .filter((path) => !retired.includes(path));
};

let root: Root | null = null;
beforeAll(giveTestPageAnInterfaceSurface);
beforeEach(() => {
  vi.spyOn(identityClient, "getSession").mockResolvedValue(null);
  useIdentitySessionStore.setState({ status: "anonymous", session: null, error: null });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

const renderPath = async (path: string) => {
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <PwaUpdateRuntime />
          <Routes>{appRoutes}</Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(container.querySelector("[data-band]")).not.toBeNull());
  return container;
};

const band = (container: HTMLElement, name: string) => container.querySelector<HTMLElement>(`[data-band="${name}"]`);
const controlsIn = (element: Element | null) => (element ? [...element.querySelectorAll<HTMLElement>(CONTROLS)] : []);
const bandOrder = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>("[data-band]")].map((element) => element.dataset.band);

describe.each(SIZES)("every page at %i × %i keeps each control in its band", (width) => {
  const layout = width >= 1024 ? "desktop" : "phone";

  it.each([...new Set([...shellPaths(), ...OTHER_PATHS])])("%s", async (path) => {
    setViewportWidth(width);
    const container = await renderPath(path);
    const top = band(container, "top");

    // Every control on the page sits in one of the frame's bands.
    for (const control of controlsIn(container))
      expect(control.closest("[data-band]"), control.outerHTML).not.toBeNull();

    // Every page ends on the footer but a phone's page that fills, and a phone's step: a stage that is not one of the
    // places (the doorway, a landing, Not found), one screen with nothing under it to scroll to (the Devcon reveal on a
    // real phone, 4 November 2026).
    const step = container.querySelector("[data-stage]") !== null && !PLACES.has(path);
    const fills = SCENE_PATHS.has(path) || (layout === "phone" && (FILL_PATHS.has(path) || step));
    expect(band(container, "footer") !== null).toBe(!fills);
    // No page has Back: the places are the way out (the owner's pick A, 2 November 2026).
    expect(container.querySelectorAll('[data-role="back"]')).toHaveLength(0);

    if (layout === "phone") {
      // The top row holds the lockup or the page's title, and nothing to tap.
      expect(controlsIn(top)).toEqual([]);
      // The tabs are the foot, below the notice and the foot row; a page's footer follows its body in the same scroll,
      // as on the desktop.
      if (band(container, "footer"))
        expect(band(container, "footer")!.previousElementSibling).toBe(band(container, "body"));
      expect(bandOrder(container).filter((name) => name !== "body" && name !== "footer")).toEqual(
        ["top", "notice", "foot", "tabs"].filter((name) => band(container, name)),
      );
      expect(controlsIn(band(container, "tabs")).filter((control) => control.dataset.role === "tab")).toHaveLength(5);
    } else {
      expect(top).toBeNull();
      const bar = band(container, "bar");
      expect(bandOrder(container)[0]).toBe("bar");
      expect(bar!.querySelector('[data-role="lockup"]')!.matches(CONTROLS)).toBe(false);
      const controls = controlsIn(bar);
      expect(controls.map((control) => control.dataset.role)).toEqual(["tab", "tab", "tab", "tab", "tab"]);
      expect(band(container, "tabs")).toBeNull();
    }
  });
});

describe.each([
  ["a phone", 390],
  ["a computer", 1440],
])("on %s, whatever the page draws", (_, width) => {
  afterEach(() => {
    localStorage.clear();
    withdrawRelease();
    vi.restoreAllMocks();
  });

  it.each([...new Set([...shellPaths(), ...OTHER_PATHS])])(
    "%s tells of a wallet recovery under way and of a lost connection",
    async (path) => {
      setViewportWidth(width);
      noteDefaultWallet("0x23", REMEMBERED_WALLET);
      vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
      const container = await renderPath(path);
      await vi.waitFor(async () => {
        await act(async () => {});
        expect(band(container, "recovery")?.textContent).toContain(
          words.wallet.recoveryUnderWay(formatDate(RECOVERY_READY_AT)),
        );
        expect(band(container, "notice")?.textContent).toContain(words.offline);
      });
    },
  );

  it.each([...new Set([...shellPaths(), ...OTHER_PATHS])])("%s offers a new version", async (path) => {
    setViewportWidth(width);
    releaseWaiting();
    const container = await renderPath(path);
    await vi.waitFor(() => expect(band(container, "notice")?.textContent).toContain(words.appState.updateReady));
    const later = controlsIn(band(container, "notice")).find((control) => control.textContent === words.later);
    await act(async () => later!.click());
    expect(band(container, "notice")).toBeNull();
  });
});

describe.each(SIZES)("the current place at %i × %i", (width) => {
  const current = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>('[data-role="tab"][aria-current="page"]')].map(
      (tab) => tab.textContent,
    );

  it.each(["/terms", "/privacy", "/credits", "/scroll"])(
    "marks no place current on %s, read from the footer (qa-app-1 P3-3)",
    async (path) => {
      setViewportWidth(width);
      expect(current(await renderPath(path))).toEqual([]);
    },
  );

  it("marks Shop current on /shop", async () => {
    setViewportWidth(width);
    expect(current(await renderPath("/shop"))).toEqual(["Shop"]);
  });

  it("marks Cosmetics current on a desktop's /cosmetics, and You on a phone's", async () => {
    setViewportWidth(width);
    const lit = current(await renderPath(COSMETICS_PATH));
    expect(lit).toEqual(width >= 1024 ? [words.cosmetics.title] : [words.app.connect]);
  });
});

describe("a stage on a phone", () => {
  const renderFrame = async (stage: boolean) => {
    setViewportWidth(390);
    const container = document.createElement("div");
    document.body.replaceChildren(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <PageFrame title="Frontier" painting="dark-plains" stage={stage}>
              <p>Steps</p>
            </PageFrame>
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    return container;
  };

  it("stands on its painting as a desktop's does, so the doorway's few steps never sit on a black page", async () => {
    const staged = await renderFrame(true);
    expect(staged.querySelector('[data-layout="phone"] .app-frame[data-stage] img.app-frame__painting')).not.toBeNull();
  });

  it("leaves a page that is no stage on the plain ground", async () => {
    const plain = await renderFrame(false);
    expect(plain.querySelector("img.app-frame__painting")).toBeNull();
  });
});

describe.each([
  [1440, "bar"],
  [390, "top"],
] as const)("the app's mark at %i wide", (width, where) => {
  it("is the brand's lettered mark, its word in the artwork (owner, 29 October 2026)", async () => {
    setViewportWidth(width);
    const container = await renderPath("/");
    // The images that name something: the places' icons beside the mark are decoration (no alt).
    const marks = [...band(container, where)!.querySelectorAll<HTMLImageElement>("img[alt]:not([alt=''])")].map(
      (img) => `${img.alt} ${img.getAttribute("src")}`,
    );
    expect(marks).toEqual([`Realms ${REALMS_MARK.lettered}`]);
  });
});

/**
 * Android's Chrome measures 100vh with its toolbar hidden, so a page sized in vh runs past the visible screen while the
 * toolbar shows and the whole page scrolls (the Devcon reveal's title slid away on a real phone, 4 November 2026). The
 * shell, the kit and the game's entry size themselves in dvh.
 */
describe("the app's frame sizes itself to the visible screen", () => {
  const ROOTS = ["src/shell", "src/ui/design-system", "src/ui/features/game-entry"];
  const VIEWPORT_HEIGHT = /\b\d+vh\b|\b(?:min-|max-)?h-screen\b/;
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sources(path);
      return /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
    });

  it("in dvh, never vh or h-screen", () => {
    const offenders = ROOTS.flatMap(sources).filter((path) => VIEWPORT_HEIGHT.test(readFileSync(path, "utf8")));
    expect(offenders).toEqual([]);
  });
});

it("redirects /shop/fragments to FRAGMENTS_PATH while preserving query parameters", async () => {
  let seen = { pathname: "", search: "", hash: "" };
  const Probe = () => {
    const { pathname, search, hash } = useLocation();
    seen = { pathname, search, hash };
    return null;
  };
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/shop/fragments?chain=0x1&game=1&next=%2Fg%2F0x1%2F1"]}>
          <Probe />
          <Routes>{appRoutes}</Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  expect(seen).toEqual({ pathname: FRAGMENTS_PATH, search: "?chain=0x1&game=1&next=%2Fg%2F0x1%2F1", hash: "" });
});
