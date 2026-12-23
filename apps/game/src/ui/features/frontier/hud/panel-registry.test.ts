import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { HALL_TAB_PATH, type HallTab } from "@/launcher/hall/hall-tabs";
import { windowAt } from "@/launcher/windows/window-address";
import { COSMETICS_HASH, COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { PROFILE_PATH, SETTINGS_PATH } from "@/shell/profile/settings-route";
import { isGameEnd } from "@/shell/season-tab/results-link";
import { SHELL_ROUTE_PATHS, type ShellRouteKey } from "@/shell/shell-routes";
import { nonEmpty } from "@/testing/non-empty";
import type { ComponentProps } from "react";
import type { AppShellModalKind } from "@/app";
import type { PlaceName } from "@/launcher/standing";
import type { LabConnectStep, LabDoorwayState, LabPartnerState } from "@/shell/lab/app-lab-flows";
import type { LabMessageName } from "@/shell/lab/lab-messages";
import type { LabPayState } from "@/shell/lab/lab-pay";
import type { LabWindow } from "@/shell/lab/lab-window";
import type { DesktopAppPlace } from "@/ui/design-system/kit/words";
import type { FrontierOverlaySheetKind } from "../frontier-hud";
import type { SelectionCardKind } from "../frontier-selection-sheet";
import type { HudSurface } from "./frontier-nav";
import rawRegistry from "./panel-registry.json";

type PanelSweepId = keyof typeof rawRegistry;

interface PanelLocalTarget {
  readonly kind: string;
  readonly path?: string;
  readonly phonePath?: string;
  readonly scenario?: string;
  readonly action?: string;
  readonly target?: string;
  readonly label?: string;
  readonly entityId?: number;
  readonly anySheet?: boolean;
}

interface PanelDevTarget {
  readonly kind?: string;
  readonly path?: string;
  readonly phonePath?: string;
  readonly action?: string;
  readonly target?: string;
}

interface PanelSweepEntry {
  readonly label: string;
  readonly category: string;
  readonly viewports: readonly string[];
  readonly selector: string;
  readonly waitFor?: string;
  readonly local: PanelLocalTarget;
  readonly dev: PanelDevTarget;
}

const PANEL_SWEEP_REGISTRY = rawRegistry satisfies Record<PanelSweepId, PanelSweepEntry>;

const HUD_SURFACE_SWEEP = {
  realm: "realm",
  research: "research",
  feed: "feed",
  chat: "chat",
  menu: "menu",
  today: "today",
  settings: "settings",
  season: "season",
  army: "army",
  "army-lost": "army-lost",
  shop: "shop",
  cart: "cart",
  achievements: "achievements",
} as const satisfies Record<HudSurface, PanelSweepId>;

const SELECTION_CARD_SWEEP = {
  transfer: ["transfer"],
  reinforce: ["reinforce"],
  plot: ["plot"],
  "deep-site": ["deep-site"],
  "other-army": ["other-army"],
  target: ["rift", "camp"],
  cleared: ["cleared"],
  site: ["well", "shrine"],
  "realm-spire": ["realm-spire"],
  spire: ["spire"],
  keep: ["keep"],
  building: ["building"],
} as const satisfies Record<SelectionCardKind, readonly PanelSweepId[]>;

const OVERLAY_SHEET_SWEEP = {
  "oath-pick": "oath-pick",
  deploy: "deploy",
  "day-done": "day-done",
} as const satisfies Record<FrontierOverlaySheetKind, PanelSweepId>;

const SHOP_CONFIRM_SWEEP = {
  "shop-confirm": "shop-confirm",
} as const satisfies Record<"shop-confirm", PanelSweepId>;

const PHONE_TRAY_SWEEP = {
  "army-tray": "army-tray",
} as const satisfies Record<"army-tray", PanelSweepId>;

const DESKTOP_APP_PLACE_SWEEP = {
  play: "shell-play",
  season: "shell-season",
  cosmetics: "shell-cosmetics",
  shop: "shell-shop",
} as const satisfies Record<DesktopAppPlace, PanelSweepId>;

const HALL_TAB_SWEEP = {
  you: "shell-profile",
  wins: "shell-profile-wins",
  wallet: "shell-profile-wallet",
  friends: "shell-referrals",
} as const satisfies Record<HallTab, PanelSweepId>;

const SHELL_ROUTE_SWEEP = {
  play: ["shell-play"],
  islands: ["shell-islands"],
  "next-season": ["shell-next-season"],
  "shared-link": ["shell-shared-link"],
  season: ["shell-season"],
  results: ["shell-results", "shell-victory"],
  profile: ["shell-profile"],
  cosmetics: ["shell-cosmetics"],
  referrals: ["shell-referrals", "shell-referrals-leader"],
  shop: ["shell-shop"],
  player: ["shell-player"],
  news: ["shell-news"],
  chat: ["shell-chat"],
  "preregistration-rules": ["shell-preregistration-rules"],
  terms: ["shell-terms"],
  privacy: ["shell-privacy"],
  "account-delete": ["shell-account-delete"],
  credits: ["shell-credits"],
} as const satisfies Record<ShellRouteKey, readonly [PanelSweepId, ...PanelSweepId[]]>;

const PLACE_SWEEP = {
  home: ["shell-play", "shell-shared-link"],
  islands: ["shell-islands"],
  gate: ["doorway"],
  before: ["shell-next-season"],
  founding: ["doorway-founding"],
  victory: ["shell-victory"],
  shop: ["shell-shop"],
  skins: ["shell-cosmetics"],
  hall: ["shell-player", "shell-referrals-leader", ...Object.values(HALL_TAB_SWEEP)],
  season: ["shell-season", "shell-results"],
} as const satisfies Record<PlaceName, readonly [PanelSweepId, ...PanelSweepId[]]>;

const SHELL_MODAL_SWEEP = {
  "sign-in": "shell-sign-in",
} as const satisfies Record<AppShellModalKind, PanelSweepId>;

const LAB_WINDOW_SWEEP = {
  settings: "shell-profile-settings",
  chat: "shell-chat",
  news: "shell-news",
  send: "window-send",
  prizes: "window-prizes",
  recovery: "window-recovery",
  backup: "window-backup",
  code: "window-code",
  invite: "window-invite",
} as const satisfies Record<NonNullable<ComponentProps<typeof LabWindow>["shown"]>, PanelSweepId>;

const LAB_CONNECT_SWEEP = {
  start: "shell-sign-in",
  "start-refused": "shell-sign-in",
  "start-busy": "shell-sign-in",
  "start-no-mail": "shell-sign-in",
  "start-no-codes": "shell-sign-in",
  opening: "shell-sign-in",
  code: "sign-in-code",
  "code-refused": "sign-in-code",
  "code-busy": "sign-in-code",
  handoff: "sign-in-handoff",
  "handoff-busy": "sign-in-handoff",
  name: "sign-in-name",
  "name-refused": "sign-in-name",
  "name-email": "sign-in-name",
} as const satisfies Record<LabConnectStep, PanelSweepId>;

const LAB_PAY_SWEEP = {
  wallets: "pay-wallets",
  declined: "pay-refused",
  pick: "pay-tokens",
  "pick-every": "pay-tokens",
  "pick-one": "pay-tokens",
  "pick-solana": "pay-tokens",
  sending: "pay-tokens",
  reading: "pay-tokens",
  nothing: "pay-tokens",
  "read-failed": "pay-tokens",
  "price-failed": "pay-tokens",
  "switch-chain": "pay-tokens",
  asking: "pay-delivered",
  confirming: "pay-delivered",
  delivering: "pay-delivered",
  delivered: "pay-delivered",
  "delivered-fragments": "pay-delivered",
  gift: "pay-delivered",
  expired: "pay-delivered",
  unread: "pay-delivered",
} as const satisfies Record<LabPayState, PanelSweepId>;

const LAB_MESSAGE_SWEEP = {
  alerts: "message-alerts",
  "alerts-attack": "message-alerts",
  "alerts-install": "message-alerts",
  invite: "message-invite",
  bunker: "message-bunker",
  news: "message-news",
  "gift-one": "message-gift",
  "gift-grouped": "message-gift",
  "gift-referral": "message-gift",
  "gift-invited": "message-gift",
  "gift-giveaway": "message-gift",
  "gift-bunker": "message-gift",
  "gift-season-one": "message-gift",
  redeemed: "message-redeemed",
} as const satisfies Record<LabMessageName, PanelSweepId>;

const LAB_PARTNER_SWEEP = {
  ask: "message-partner",
  connecting: "message-partner",
  signing: "message-partner",
  checking: "message-partner",
  verified: "message-partner",
  "not-listed": "message-partner",
  taken: "message-partner",
  unproven: "message-partner",
  declined: "message-partner",
  failed: "message-partner",
} as const satisfies Record<LabPartnerState, PanelSweepId>;

const LAB_DOORWAY_SWEEP = {
  map: "doorway",
  spectator: "doorway",
  "sign-in": "doorway",
  waiting: "doorway",
  "no-seat": "doorway",
  preparing: "doorway",
  "map-failed": "doorway",
  devices: "doorway",
  ended: "doorway",
  founding: "doorway-founding",
} as const satisfies Record<LabDoorwayState, PanelSweepId>;

const LAB_PAGE_SWEEP: Record<string, Record<string, PanelSweepId>> = {
  "window/:name": LAB_WINDOW_SWEEP,
  "connect/:step": LAB_CONNECT_SWEEP,
  "doorway/:state": LAB_DOORWAY_SWEEP,
  "pay/:state": LAB_PAY_SWEEP,
  "message/:name": LAB_MESSAGE_SWEEP,
  "partner/:state": LAB_PARTNER_SWEEP,
};

const UNSWEPT_LAB_PAGES = ["share/cards"];

const STATIC_ROUTE_PATTERN = /^\/[^:]*$/;

const routePrefixPattern = (routePath: string): RegExp => {
  const escaped = routePath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/:[a-zA-Z0-9_]+/g, "[^/]+");
  return new RegExp(`(^|/lab/app/[^/]+)${escaped === "/" ? "" : escaped}$`);
};

describe("panel sweep registry", () => {
  it("covers every HUD surface, selection card, overlay sheet, and app shell page", () => {
    const referenced = new Set<string>([
      ...Object.values(HUD_SURFACE_SWEEP),
      ...Object.values(SELECTION_CARD_SWEEP).flat(),
      ...Object.values(OVERLAY_SHEET_SWEEP),
      ...Object.values(SHOP_CONFIRM_SWEEP),
      ...Object.values(PHONE_TRAY_SWEEP),
      ...Object.values(DESKTOP_APP_PLACE_SWEEP),
      ...Object.values(HALL_TAB_SWEEP),
      ...Object.values(SHELL_ROUTE_SWEEP).flat(),
      ...Object.values(SHELL_MODAL_SWEEP),
      ...Object.values(LAB_PAGE_SWEEP).flatMap((states) => Object.values(states)),
    ]);
    const registered = new Set(Object.keys(PANEL_SWEEP_REGISTRY));
    expect([...referenced].sort()).toEqual([...registered].sort());

    const selectionCardIds = Object.values(SELECTION_CARD_SWEEP).flat();
    expect(new Set(selectionCardIds).size).toBe(selectionCardIds.length);
  });

  it("waits for each launcher place by its name and for its loading rows to go, never for the page that holds them all", () => {
    for (const [place, ids] of nonEmpty(Object.entries(PLACE_SWEEP)))
      for (const id of ids)
        expect(PANEL_SWEEP_REGISTRY[id].selector, id).toMatch(
          new RegExp(`^html\\[data-place='${place}'\\] \\[data-.+:not\\(:has\\(\\[data-loading\\]\\)\\)$`),
        );
    const held = Object.entries(PANEL_SWEEP_REGISTRY).filter(([, { selector }]) =>
      /\[data-game-interface\]$/.test(selector),
    );
    expect(held.map(([id]) => id)).toEqual([]);
  });

  it("opens in the lab only addresses the lab itself draws, never one that sends the page out of it", () => {
    for (const [id, { local }] of nonEmpty(Object.entries<PanelSweepEntry>(PANEL_SWEEP_REGISTRY)))
      for (const path of [local.path, local.phonePath]) {
        if (path === undefined || !path.startsWith("/lab/app/")) continue;
        const { pathname, search, hash } = new URL(path, "https://lab.test");
        const page = pathname.replace(/^\/lab\/app\/[^/]+/, "") || "/";
        expect(hash, id).not.toBe(COSMETICS_HASH);
        if (hash) expect(windowAt({ pathname: page, search, hash }), id).toBeNull();
      }
  });

  it("opens the victory place by a game's end address alone, and a finished season's results by the plain one", () => {
    const opensTheEnd = (id: PanelSweepId) =>
      isGameEnd(new URL((PANEL_SWEEP_REGISTRY[id].local as PanelLocalTarget).path!, "https://lab.test").search);
    expect(PLACE_SWEEP.victory.map(opensTheEnd)).toEqual(PLACE_SWEEP.victory.map(() => true));
    expect(opensTheEnd("shell-results")).toBe(false);
  });

  it("registers every required Frontier HUD panel and realms.party shell page", () => {
    const required = [
      "army",
      "army-tray",
      "realm",
      "research",
      "shop",
      "shop-confirm",
      "season",
      "oath-pick",
      "deploy",
      "day-done",
      "deep-site",
      "rift",
      "camp",
      "well",
      "shrine",
      "spire",
      "menu",
      "feed",
      "today",
      "chat",
      "settings",
      "army-lost",
      "shell-play",
      "shell-shared-link",
      "shell-season",
      "shell-cosmetics",
      "shell-shop",
      "shell-chat",
      "shell-news",
      "shell-profile",
      "shell-profile-settings",
      "shell-profile-wallet",
      "shell-sign-in",
    ] as const;

    for (const id of required) {
      expect(PANEL_SWEEP_REGISTRY[id]).toBeDefined();
    }

    for (const [id, entry] of nonEmpty(Object.entries(PANEL_SWEEP_REGISTRY))) {
      expect(entry.label.length, id).toBeGreaterThan(0);
      expect(["hud-surface", "selection-card", "overlay-sheet", "shell-page", "shell-modal"]).toContain(entry.category);
      expect(entry.selector.length, id).toBeGreaterThan(0);
      expect(entry.viewports.length, id).toBeGreaterThan(0);
      for (const viewport of entry.viewports) {
        expect(["desktop", "phone"]).toContain(viewport);
      }
    }
  });

  it("keeps panel-registry.json shell paths in lockstep with SHELL_ROUTE_PATHS and the hall's tabs", () => {
    for (const [key, routePath] of nonEmpty(Object.entries(SHELL_ROUTE_PATHS) as [ShellRouteKey, string][])) {
      for (const id of SHELL_ROUTE_SWEEP[key]) {
        const { local } = PANEL_SWEEP_REGISTRY[id];
        expect(local.kind, id).toBe("route");
        if ("path" in local) expect(local.path, id).toMatch(routePrefixPattern(routePath));
      }
      const entry = PANEL_SWEEP_REGISTRY[SHELL_ROUTE_SWEEP[key][0]];
      if (STATIC_ROUTE_PATTERN.test(routePath)) {
        expect(entry.dev, key).toHaveProperty("kind", "route");
        if ("path" in entry.dev) {
          expect(entry.dev.path, key).toBe(routePath);
        }
      }
    }

    for (const tab of nonEmpty(Object.keys(HALL_TAB_SWEEP) as HallTab[])) {
      const { local, dev, selector } = PANEL_SWEEP_REGISTRY[HALL_TAB_SWEEP[tab]];
      expect(dev, tab).toEqual({ kind: "route", path: HALL_TAB_PATH[tab] });
      expect(local.path, tab).toMatch(new RegExp(`^/lab/app/[^/]+${HALL_TAB_PATH[tab]}$`));
      expect(selector, tab).toContain(`[data-hall='${tab}']`);
    }
    expect(PANEL_SWEEP_REGISTRY["shell-profile-settings"].dev).toHaveProperty("path", SETTINGS_PATH);
    expect(PANEL_SWEEP_REGISTRY["shell-cosmetics"].dev).toEqual({
      kind: "route",
      path: COSMETICS_PATH,
      phonePath: `${PROFILE_PATH}${COSMETICS_HASH}`,
    });
  });

  it("enforces that every AppShell route in app.tsx and app-lab.tsx uses SHELL_ROUTE_PATHS", () => {
    const appSource = readFileSync(resolve(import.meta.dirname, "../../../../app.tsx"), "utf8");
    const shellBlockMatch = appSource.match(/<Route element=\{<AppShell \/>\}\>([\s\S]*?)<\/Route>/);
    expect(shellBlockMatch).not.toBeNull();
    const shellBlock = shellBlockMatch![1];
    const routeTags = [...shellBlock.matchAll(/<Route\b([\s\S]*?)\/>/g)].map((match) => match[1]);
    const unmapped: string[] = [];
    for (const tag of routeTags) {
      if (/\bindex\b/.test(tag)) continue;
      if (/path="\*"/.test(tag)) continue;
      if (/RetiredRedirect|SettingsRedirect/.test(tag)) continue;
      if (!/path=\{SHELL_ROUTE_PATHS(?:\.[a-zA-Z0-9_]+|\["[^"]+"\])\.slice\(1\)\}/.test(tag)) {
        unmapped.push(tag.replace(/\s+/g, " ").trim());
      }
    }
    expect(unmapped).toEqual([]);
    expect(Object.keys(SHELL_ROUTE_SWEEP).sort()).toEqual(Object.keys(SHELL_ROUTE_PATHS).sort());

    const labSource = readFileSync(resolve(import.meta.dirname, "../../../../shell/lab/app-lab.tsx"), "utf8");
    const labRoutesMatch = labSource.match(/<Routes>([\s\S]*?)<\/Routes>/);
    expect(labRoutesMatch).not.toBeNull();
    const labTags = [...labRoutesMatch![1].matchAll(/<Route\b([\s\S]*?)\/>/g)].map((match) => match[1]);
    const unmappedLab: string[] = [];
    for (const tag of labTags) {
      if (/\bindex\b/.test(tag)) continue;
      if (/path="\*"/.test(tag)) continue;
      if (/SettingsRedirect/.test(tag)) continue;
      const labPage = tag.match(/path="([^"]+)"/)?.[1];
      if (labPage && (Object.hasOwn(LAB_PAGE_SWEEP, labPage) || UNSWEPT_LAB_PAGES.includes(labPage))) continue;
      if (!/path=\{SHELL_ROUTE_PATHS(?:\.[a-zA-Z0-9_]+|\["[^"]+"\])\.slice\(1\)\}/.test(tag)) {
        unmappedLab.push(tag.replace(/\s+/g, " ").trim());
      }
    }
    expect(unmappedLab).toEqual([]);
  });

  it("opens every swept lab page on one of that page's own states", () => {
    for (const [route, states] of nonEmpty(Object.entries(LAB_PAGE_SWEEP))) {
      const page = route.split("/")[0];
      const opened = Object.entries(PANEL_SWEEP_REGISTRY).flatMap(([id, { local }]) => {
        const state =
          "path" in local ? local.path.match(new RegExp(`^/lab/app/[^/]+/${page}/([^/]+)$`))?.[1] : undefined;
        return state ? [{ id, state }] : [];
      });
      for (const { id, state } of nonEmpty(opened)) expect(states[state], `${route} ${state}`).toBe(id);
    }
  });

  it("enforces that Frontier overlay sheets in frontier-hud.tsx and modals in app.tsx stay mapped", () => {
    const hudSource = readFileSync(resolve(import.meta.dirname, "../frontier-hud.tsx"), "utf8");
    const sheetsBlockMatch = hudSource.match(/const sheets = \([\s\S]*?<>([\s\S]*?)<\/>[\s\S]*?\);/);
    expect(sheetsBlockMatch).not.toBeNull();
    const overlayComponents = [...sheetsBlockMatch![1].matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)]
      .map((match) => match[1])
      .filter((name) => !["BuildingsInFlight", "DeepAttackHeadlines", "VictoryBurst"].includes(name));
    expect(overlayComponents.sort()).toEqual(["DayDone", "FrontierOathPick", "FrontierSurfaces"]);
    expect(Object.keys(OVERLAY_SHEET_SWEEP).sort()).toEqual(["day-done", "deploy", "oath-pick"]);

    const appSource = readFileSync(resolve(import.meta.dirname, "../../../../app.tsx"), "utf8");
    const appBodyMatch = appSource.match(/function App\(\) \{([\s\S]*?)\n\}/);
    expect(appBodyMatch).not.toBeNull();
    const shellModals = [...appBodyMatch![1].matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)]
      .map((match) => match[1])
      .filter(
        (name) =>
          ![
            "BrowserRouter",
            "QueryClientProvider",
            "PwaUpdateRuntime",
            "PwaInstallRuntime",
            "AppPages",
            "AddressedWindow",
            "WalletAlert",
            "InstallCard",
          ].includes(name),
      );
    expect(shellModals).toEqual(["ConnectFlow"]);
    expect(Object.keys(SHELL_MODAL_SWEEP)).toEqual(["sign-in"]);
  });
});
