import type { AppShellModalKind } from "@/app";
import type { ProfileHubTab } from "@/shell/profile/settings-route";
import type { ShellRouteKey } from "@/shell/shell-routes";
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

export const PANEL_SWEEP_REGISTRY = rawRegistry satisfies Record<PanelSweepId, PanelSweepEntry>;

export const HUD_SURFACE_SWEEP = {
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

export const SELECTION_CARD_SWEEP = {
  transfer: ["transfer"],
  reinforce: ["reinforce"],
  plot: ["plot"],
  "deep-site": ["deep-site"],
  "other-army": ["other-army"],
  target: ["ruin", "rift", "camp"],
  cleared: ["cleared"],
  site: ["well", "shrine"],
  "realm-spire": ["realm-spire"],
  spire: ["spire"],
  keep: ["keep"],
  building: ["building"],
} as const satisfies Record<SelectionCardKind, readonly PanelSweepId[]>;

export const OVERLAY_SHEET_SWEEP = {
  "oath-pick": "oath-pick",
  deploy: "deploy",
  "season-over": "season-over",
  "day-done": "day-done",
} as const satisfies Record<FrontierOverlaySheetKind, PanelSweepId>;

export const SHOP_CONFIRM_SWEEP = {
  "shop-confirm": "shop-confirm",
} as const satisfies Record<"shop-confirm", PanelSweepId>;

export const PHONE_TRAY_SWEEP = {
  "army-tray": "army-tray",
} as const satisfies Record<"army-tray", PanelSweepId>;

export const DESKTOP_APP_PLACE_SWEEP = {
  play: "shell-play",
  season: "shell-season",
  cosmetics: "shell-cosmetics",
  shop: "shell-shop",
} as const satisfies Record<DesktopAppPlace, PanelSweepId>;

export const PROFILE_HUB_TAB_SWEEP = {
  overview: "shell-profile",
  cosmetics: "shell-cosmetics",
  wallet: "shell-profile-wallet",
  settings: "shell-profile-settings",
} as const satisfies Record<ProfileHubTab, PanelSweepId>;

export const SHELL_ROUTE_SWEEP = {
  play: ["shell-play"],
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
  terms: ["shell-terms"],
  privacy: ["shell-privacy"],
  "account-delete": ["shell-account-delete"],
  credits: ["shell-credits"],
} as const satisfies Record<ShellRouteKey, readonly [PanelSweepId, ...PanelSweepId[]]>;

export const SHELL_MODAL_SWEEP = {
  "sign-in": "shell-sign-in",
} as const satisfies Record<AppShellModalKind, PanelSweepId>;
