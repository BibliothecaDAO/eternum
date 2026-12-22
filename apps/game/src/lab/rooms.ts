import { GAME_MODES, type GameModeName } from "@bibliothecadao/types";
import { type ComponentType, type LazyExoticComponent } from "react";
import { lazyComponent } from "@/utils/lazy-component";

/** The devices a page can draw for; the lab's Device switch writes one into the address as `device`. */
export type Device = "desktop" | "phone" | "both";

export interface LabView {
  label: string;
  /** The address the lab opens it at. */
  path: string;
  /** Its route under /lab. */
  route: string;
  View: LazyExoticComponent<ComponentType>;
}
export interface LabPage {
  title: string;
  /** Its views, a tab each when there are several. */
  views: LabView[];
  /** The games it draws, the first the one it draws with no `mode` in its address; one or none, and no Game switch. */
  modes?: readonly GameModeName[];
  devices?: readonly Device[];
  /** Routes it opens inside itself (the HUD's frames), which belong to it but have no tab. */
  inside?: LabView[];
}
export interface LabRoom {
  title: string;
  pages: LabPage[];
}

const view = (label: string, path: string, route: string, View: LazyExoticComponent<ComponentType>): LabView => ({
  label,
  path,
  route,
  View,
});

const FRONTIER: readonly GameModeName[] = ["frontier"];

/** Every route the HUD room's In game page draws in its frames, by address. */
const HUD_INSIDE = {
  state: view(
    "Frontier states",
    "/lab/kit/hud/idle",
    "kit/hud/:state",
    lazyComponent(() => import("../ui/features/debug/kit-lab/hud-lab"), "HudLab"),
  ),
  desktop: view(
    "Desktop HUD",
    "/lab/kit/unified/frontier",
    "kit/unified/:view?",
    lazyComponent(() => import("../ui/features/debug/kit-lab/unified-hud-lab"), "UnifiedHudLab"),
  ),
  panels: view(
    "Panels",
    "/lab/kit/panels",
    "kit/panels",
    lazyComponent(() => import("../ui/features/debug/kit-lab/panels-lab"), "PanelsLab"),
  ),
  guidance: view(
    "Guidance",
    "/lab/kit/guidance",
    "kit/guidance",
    lazyComponent(() => import("../ui/features/debug/kit-lab/guidance-lab"), "GuidanceLab"),
  ),
  blitzBuild: view(
    "Build on a plot",
    "/lab/kit/blitz-build",
    "kit/blitz-build",
    lazyComponent(() => import("../ui/features/debug/kit-lab/blitz-build-lab"), "BlitzBuildLab"),
  ),
  progression: view(
    "Research & army",
    "/lab/kit/progression",
    "kit/progression",
    lazyComponent(() => import("../ui/features/debug/kit-lab/progression/progression-lab"), "ProgressionLab"),
  ),
  windows: view(
    "Windows",
    "/lab/kit/windows/army-transfer",
    "kit/windows/:surface?",
    lazyComponent(() => import("../ui/features/debug/kit-lab/windows-lab"), "WindowsLab"),
  ),
  standings: view(
    "Standings",
    "/lab/kit/standings",
    "kit/standings",
    lazyComponent(() => import("../testing/frontier/standings-lab"), "StandingsLab"),
  ),
  areaD: view(
    "Area D",
    "/lab/kit/area-d",
    "kit/area-d",
    lazyComponent(() => import("../ui/features/debug/kit-lab/area-d-lab"), "AreaDLab"),
  ),
  deploy: view(
    "Deploy",
    "/lab/kit/deploy",
    "kit/deploy",
    lazyComponent(() => import("../ui/features/debug/kit-lab/deploy-lab"), "DeployLab"),
  ),
  chat: view(
    "Chat",
    "/lab/kit/chat",
    "kit/chat",
    lazyComponent(() => import("../ui/features/debug/kit-lab/chat-lab"), "ChatLab"),
  ),
};

/**
 * The lab, room by room (the owner's pick, 25 October 2026: six rooms). A lane adds a page as one entry here; the header,
 * each room's page list and the routes are drawn from it.
 */
export const ROOMS: LabRoom[] = [
  {
    title: "Kit",
    pages: [
      {
        title: "HUD sheet",
        modes: GAME_MODES,
        devices: ["desktop", "phone"],
        views: [
          view(
            "Sheet",
            "/lab/kit",
            "kit",
            lazyComponent(() => import("../ui/features/debug/kit-lab/style-sheet-lab"), "StyleSheetLab"),
          ),
          view(
            "Tokens",
            "/lab/kit/tokens",
            "kit/tokens",
            lazyComponent(() => import("../ui/features/debug/kit-lab/tokens-lab"), "TokensLab"),
          ),
        ],
      },
      {
        title: "App sheet",
        views: [
          view(
            "Sheet",
            "/lab/kit/app",
            "kit/app",
            lazyComponent(() => import("../ui/features/debug/kit-lab/app-lab/app-sheet-lab"), "AppSheetLab"),
          ),
          view(
            "Shell kit",
            "/lab/kit/shell",
            "kit/shell",
            lazyComponent(() => import("../ui/features/debug/kit-lab/shell-kit-lab"), "ShellKitLab"),
          ),
          view(
            "Paintings",
            "/lab/kit/app-art",
            "kit/app-art",
            lazyComponent(() => import("../ui/features/debug/kit-lab/app-art-lab"), "AppArtLab"),
          ),
        ],
      },
      {
        title: "Three.js kit",
        modes: GAME_MODES,
        devices: ["desktop", "phone"],
        views: [
          view(
            "App",
            "/lab/three-kit/app",
            "three-kit/app",
            lazyComponent(() => import("./three-kit/view"), "AppKitView"),
          ),
          view(
            "Match",
            "/lab/three-kit/match",
            "three-kit/match",
            lazyComponent(() => import("./three-kit/view"), "MatchKitView"),
          ),
        ],
      },
      {
        title: "Icons",
        views: [
          view(
            "Catalog",
            "/lab/kit/icons",
            "kit/icons",
            lazyComponent(() => import("../ui/features/debug/kit-lab/icon-lab"), "IconLab"),
          ),
          view(
            "Resources",
            "/lab/kit/resource-icons",
            "kit/resource-icons",
            lazyComponent(() => import("../ui/features/debug/kit-lab/resource-icons-lab"), "ResourceIconsLab"),
          ),
          view(
            "Blitz queue",
            "/lab/kit/blitz-queue",
            "kit/blitz-queue",
            lazyComponent(() => import("../ui/features/debug/kit-lab/blitz-queue-lab"), "BlitzQueueLab"),
          ),
          view(
            "Chest tiers",
            "/lab/kit/reward-chests",
            "kit/reward-chests",
            lazyComponent(() => import("../ui/features/debug/kit-lab/reward-chests-lab"), "RewardChestsLab"),
          ),
          view(
            "Home levels",
            "/lab/kit/home-icons",
            "kit/home-icons",
            lazyComponent(() => import("../ui/features/debug/kit-lab/home-icons-lab"), "HomeIconsLab"),
          ),
          view(
            "Frontier guards",
            "/lab/kit/beast-icons",
            "kit/beast-icons",
            lazyComponent(() => import("../ui/features/debug/kit-lab/beast-icons-lab"), "BeastIconsLab"),
          ),
        ],
      },
      {
        title: "Words",
        views: [
          view(
            "Words",
            "/lab/kit/words",
            "kit/words",
            lazyComponent(() => import("../ui/features/debug/kit-lab/words-lab"), "WordsLab"),
          ),
        ],
      },
    ],
  },
  {
    title: "HUD",
    pages: [
      {
        title: "In game",
        modes: ["frontier", "blitz"],
        devices: ["both", "desktop", "phone"],
        views: [
          view(
            "In game",
            "/lab/hud",
            "hud",
            lazyComponent(() => import("./hud/view"), "HudRoomView"),
          ),
        ],
        inside: Object.values(HUD_INSIDE),
      },
      {
        title: "App pages",
        views: [
          view(
            "App pages",
            "/lab/app/home",
            "app/:screen/*",
            lazyComponent(() => import("../shell/lab/app-lab"), "AppLabView"),
          ),
        ],
      },
    ],
  },
  {
    title: "Game",
    pages: [
      {
        title: "Spire",
        views: [
          view(
            "Spire",
            "/lab/game?scenario=spire",
            "game",
            lazyComponent(() => import("./game/game-lab-view"), "GameLabView"),
          ),
        ],
      },
      {
        title: "Realm upgrade",
        views: [
          view(
            "Realm upgrade",
            "/lab/game?scenario=realm",
            "game",
            lazyComponent(() => import("./game/game-lab-view"), "GameLabView"),
          ),
        ],
      },
      {
        title: "Painted buildings",
        views: [
          view(
            "Painted buildings",
            "/lab/game?scenario=painted-buildings",
            "game",
            lazyComponent(() => import("./game/game-lab-view"), "GameLabView"),
          ),
        ],
      },
      {
        title: "Nature places",
        views: [
          view(
            "Nature places",
            "/lab/game?scenario=nature-places",
            "game",
            lazyComponent(() => import("./game/game-lab-view"), "GameLabView"),
          ),
        ],
      },
      {
        title: "Visiting a realm",
        views: [
          view(
            "Visiting a realm",
            "/lab/game?scenario=visit",
            "game",
            lazyComponent(() => import("./game/game-lab-view"), "GameLabView"),
          ),
        ],
      },
      {
        title: "Day end",
        modes: FRONTIER,
        views: [
          view(
            "Day end",
            "/lab/day-end",
            "day-end",
            lazyComponent(() => import("./day-end/view"), "DayEndLabView"),
          ),
        ],
      },
    ],
  },
  {
    title: "Art",
    pages: [
      {
        title: "Biomes",
        views: [
          view(
            "Biomes",
            "/lab/biomes",
            "biomes",
            lazyComponent(() => import("./biomes/biomes-lab-view"), "BiomesLabView"),
          ),
        ],
      },
      {
        title: "Motion",
        views: [
          view(
            "Motion",
            "/lab/motion",
            "motion",
            lazyComponent(() => import("./motion/motion-view"), "MotionView"),
          ),
        ],
      },
    ],
  },
  {
    title: "Studio",
    pages: [
      {
        title: "Set",
        views: [
          view(
            "Set",
            "/lab/studio",
            "studio",
            lazyComponent(() => import("./studio/view"), "StudioLabView"),
          ),
        ],
      },
    ],
  },
];
