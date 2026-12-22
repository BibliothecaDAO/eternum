import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { COSMETICS_HASH, COSMETICS_PATH } from "@/shell/cosmetics/cosmetics-route";
import { PROFILE_PATH, PROFILE_TAB_HASH, type ProfileHubTab } from "@/shell/profile/settings-route";
import { SHELL_ROUTE_PATHS, type ShellRouteKey } from "@/shell/shell-routes";
import type { ComponentProps } from "react";
import type { AppShellModalKind } from "@/app";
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
  "season-over": "season-over",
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

const PROFILE_HUB_TAB_SWEEP = {
  overview: "shell-profile",
  cosmetics: "shell-cosmetics",
  wallet: "shell-profile-wallet",
  settings: "shell-profile-settings",
} as const satisfies Record<ProfileHubTab, PanelSweepId>;

const SHELL_ROUTE_SWEEP = {
  play: ["shell-play"],
  islands: ["shell-islands"],
  "next-season": ["shell-next-season"],
  "shared-link": ["shell-shared-link"],
  season: ["shell-season"],
  results: ["shell-results"],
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

const SHELL_MODAL_SWEEP = {
  "sign-in": "shell-sign-in",
} as const satisfies Record<AppShellModalKind, PanelSweepId>;

const LAB_WINDOW_SWEEP = {
  settings: "window-settings",
  chat: "shell-chat",
  news: "shell-news",
  send: "window-send",
  prizes: "window-prizes",
  recovery: "window-recovery",
  backup: "window-backup",
  code: "window-code",
  invite: "window-invite",
} as const satisfies Record<NonNullable<ComponentProps<typeof LabWindow>["shown"]>, PanelSweepId>;

const LAUNCHER_STEP_SWEEP = [
  "sign-in-code",
  "sign-in-handoff",
  "sign-in-name",
  "pay-wallets",
  "pay-tokens",
  "pay-refused",
  "pay-delivered",
  "message-alerts",
  "message-gift",
  "message-news",
  "message-partner",
  "doorway",
  "doorway-founding",
] as const satisfies readonly PanelSweepId[];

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
      ...Object.values(PROFILE_HUB_TAB_SWEEP),
      ...Object.values(SHELL_ROUTE_SWEEP).flat(),
      ...Object.values(SHELL_MODAL_SWEEP),
      ...Object.values(LAB_WINDOW_SWEEP),
      ...LAUNCHER_STEP_SWEEP,
    ]);
    const registered = new Set(Object.keys(PANEL_SWEEP_REGISTRY));
    expect([...referenced].sort()).toEqual([...registered].sort());

    const selectionCardIds = Object.values(SELECTION_CARD_SWEEP).flat();
    expect(new Set(selectionCardIds).size).toBe(selectionCardIds.length);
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
      "season-over",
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

    for (const [id, entry] of Object.entries(PANEL_SWEEP_REGISTRY)) {
      expect(entry.label.length, id).toBeGreaterThan(0);
      expect(["hud-surface", "selection-card", "overlay-sheet", "shell-page", "shell-modal"]).toContain(entry.category);
      expect(entry.selector.length, id).toBeGreaterThan(0);
      expect(entry.viewports.length, id).toBeGreaterThan(0);
      for (const viewport of entry.viewports) {
        expect(["desktop", "phone"]).toContain(viewport);
      }
    }
  });

  it("keeps panel-registry.json shell paths in lockstep with SHELL_ROUTE_PATHS and PROFILE_TAB_HASH", () => {
    for (const [key, routePath] of Object.entries(SHELL_ROUTE_PATHS) as [ShellRouteKey, string][]) {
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

    for (const [tab, hash] of Object.entries(PROFILE_TAB_HASH) as [keyof typeof PROFILE_HUB_TAB_SWEEP, string][]) {
      const entry = PANEL_SWEEP_REGISTRY[PROFILE_HUB_TAB_SWEEP[tab]];
      expect(entry.dev, tab).toHaveProperty("kind", "route");
      if ("path" in entry.dev) {
        if (tab === "cosmetics") {
          expect(entry.dev.path).toBe(COSMETICS_PATH);
          expect("phonePath" in entry.dev ? entry.dev.phonePath : undefined).toBe(`${PROFILE_PATH}${COSMETICS_HASH}`);
        } else if (tab === "overview") {
          expect(entry.dev.path).toBe(PROFILE_PATH);
        } else {
          expect(entry.dev.path).toBe(`${PROFILE_PATH}${hash}`);
        }
      }
    }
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
      if (/SettingsRedirect|element=\{<Lab/.test(tag)) continue;
      if (!/path=\{SHELL_ROUTE_PATHS(?:\.[a-zA-Z0-9_]+|\["[^"]+"\])\.slice\(1\)\}/.test(tag)) {
        unmappedLab.push(tag.replace(/\s+/g, " ").trim());
      }
    }
    expect(unmappedLab).toEqual([]);
  });

  it("enforces that Frontier overlay sheets in frontier-hud.tsx and modals in app.tsx stay mapped", () => {
    const hudSource = readFileSync(resolve(import.meta.dirname, "../frontier-hud.tsx"), "utf8");
    const sheetsBlockMatch = hudSource.match(/const sheets = \([\s\S]*?<>([\s\S]*?)<\/>[\s\S]*?\);/);
    expect(sheetsBlockMatch).not.toBeNull();
    const overlayComponents = [...sheetsBlockMatch![1].matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)]
      .map((match) => match[1])
      .filter(
        (name) =>
          ![
            "AnnouncementLane",
            "BuildingsInFlight",
            "DeepAttackHeadlines",
            "VictoryBurst",
            "TriumphAnnouncements",
          ].includes(name),
      );
    expect(overlayComponents.sort()).toEqual(["DayDone", "FrontierOathPick", "FrontierSurfaces", "SeasonOver"]);
    expect(Object.keys(OVERLAY_SHEET_SWEEP).sort()).toEqual(["day-done", "deploy", "oath-pick", "season-over"]);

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
