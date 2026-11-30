import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GLOBAL_CHAT_CHANNEL_ID, TroopTier, TroopType } from "@bibliothecadao/types";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-player-profile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/use-player-profile")>()),
  usePlayers: () => [],
}));
vi.mock("@/hooks/use-fact-view", () => ({ useFactView: () => [] }));
vi.mock("@/shell/herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shell/herald")>()),
  useRealmsPlayer: () => ({ data: null }),
}));

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { DesktopBar, TabBar } from "@/shell/frame/tabs";
import { useStandingPrompt } from "@/shell/standing-prompts";
import { setViewportWidth } from "@/shell/frame/test-viewport";
import { troopMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconPixelsForSize } from "@/ui/design-system/icon";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { ATTACK_REFUSAL_WORDS, CHAT_WORDS, WORDS } from "@/ui/design-system/kit/words";
import { flush, useOpeningStore } from "./opening/opening-store";
import { FIGHT_PORTRAIT_SIZE, preloadTroopPortraits } from "./sites/fight-side";
import { siteVerb } from "./sites/tile-card";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";
import { useChatStrip } from "@/ui/features/social/realtime-chat/ui/chat-dock";
import { resolveIdentityChipState } from "@/ui/features/world/containers/top-header/identity-chip-state";
import { IdentityChip } from "@/ui/features/world/containers/top-header/identity-chip";

const mount = async (element: React.ReactElement) => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/"]}>{element}</MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  return {
    host,
    unmount: async () => {
      await act(async () => root.unmount());
      host.remove();
    },
  };
};

afterEach(() => {
  useIdentitySessionStore.getState().applySession(null);
  useRealtimeChatStore.getState().actions.resetClient();
  vi.restoreAllMocks();
});

describe("unknown-before-known transient state contract", () => {
  it("T1: holds neutral unknown placeholders in DesktopBar, TabBar, and IdentityChip while identity is loading", async () => {
    vi.spyOn(identityClient, "getSession").mockImplementation(() => new Promise(() => {}));
    useIdentitySessionStore.setState({ status: "loading", session: null, error: null });
    setViewportWidth(1440);

    expect(
      resolveIdentityChipState({
        isExplicitSpectateSession: false,
        identity: { status: "loading", name: null },
        gameplayAccount: { address: null, provisioningError: null },
        playerName: null,
        owned: { structures: 0, realms: 0 },
      }),
    ).toEqual({ kind: "loading" });

    const desktop = await mount(<DesktopBar notice={null} />);
    try {
      expect(desktop.host.querySelector('[data-state="unknown"][aria-busy="true"]')).not.toBeNull();
      expect(desktop.host.querySelector('button[data-action="connect"]')).toBeNull();
      expect(desktop.host.textContent).not.toContain(WORDS.connect);
    } finally {
      await desktop.unmount();
    }

    setViewportWidth(390);
    const phone = await mount(<TabBar />);
    try {
      expect(phone.host.querySelector('[data-state="unknown"][aria-busy="true"]')).not.toBeNull();
      expect(phone.host.querySelector('button[data-action="connect"]')).toBeNull();
      expect(phone.host.textContent).not.toContain(WORDS.connect);
    } finally {
      await phone.unmount();
    }

    const chip = await mount(<IdentityChip />);
    try {
      expect(chip.host.querySelector('[data-state="unknown"][aria-busy="true"]')).not.toBeNull();
      expect(chip.host.textContent).not.toContain(WORDS.signIn);
    } finally {
      await chip.unmount();
    }
  });

  it("T2: preloads exact iconPixelsForSize(FIGHT_PORTRAIT_SIZE) troop URLs for every TroopType x TroopTier", () => {
    const loaded: string[] = [];
    class FakeImage {
      decoding = "";
      set src(value: string) {
        loaded.push(value);
      }
    }
    vi.stubGlobal("Image", FakeImage);
    preloadTroopPortraits();
    const expected = Object.values(TroopType).flatMap((category) =>
      Object.values(TroopTier).map((tier) =>
        iconUrl(troopMeaning({ category, tier }), iconPixelsForSize(FIGHT_PORTRAIT_SIZE)),
      ),
    );
    expect(loaded).toEqual(expected);
    vi.unstubAllGlobals();
  });

  it("T3: holds attack in-flight over mid-flight cooldown while still showing blocks for non-attack or idle orders", () => {
    const attackInFlight = siteVerb({
      hasArmy: true,
      blocked: "cooldown",
      inReach: true,
      approach: null,
      stamina: undefined,
      attack: { stamina: 30, inFlight: "attack", onAttack: () => {} },
    });
    expect(attackInFlight?.kind).toBe("attack");

    const exploreInFlight = siteVerb({
      hasArmy: true,
      blocked: "cooldown",
      inReach: true,
      approach: null,
      stamina: undefined,
      attack: { stamina: 30, inFlight: "explore", onAttack: () => {} },
    });
    expect(exploreInFlight).toEqual({ kind: "blocked", reason: ATTACK_REFUSAL_WORDS.cooldown });

    const idle = siteVerb({
      hasArmy: true,
      blocked: "cooldown",
      inReach: true,
      approach: null,
      stamina: undefined,
      attack: { stamina: 30, inFlight: undefined, onAttack: () => {} },
    });
    expect(idle).toEqual({ kind: "blocked", reason: ATTACK_REFUSAL_WORDS.cooldown });
  });

  it("T5: distinguishes granted joining from ungranted, left, and error rooms, and renders unknown while identity loads", async () => {
    useRealtimeChatStore.setState({
      connectionStatus: "connected",
      grantedRooms: [GLOBAL_CHAT_CHANNEL_ID],
      joinedZoneIds: [],
      leftZoneIds: [],
      worldZones: {},
      blockList: null,
    });

    const Strip = ({ identityStatus }: { identityStatus: "loading" | "anonymous" | "signed-in" }) => {
      const { stripLine } = useChatStrip({
        zoneId: GLOBAL_CHAT_CHANNEL_ID,
        identityStatus,
        readPlace: (place) => place.name,
      });
      return <div data-strip>{stripLine}</div>;
    };

    const loading = await mount(<Strip identityStatus="loading" />);
    try {
      expect(loading.host.querySelector('[data-state="unknown"][aria-busy="true"]')).not.toBeNull();
      expect(loading.host.textContent).not.toContain(CHAT_WORDS.signInToChat);
    } finally {
      await loading.unmount();
    }

    const joining = await mount(<Strip identityStatus="signed-in" />);
    try {
      expect(joining.host.textContent).toBe("Loading chat…");
    } finally {
      await joining.unmount();
    }

    useRealtimeChatStore.setState({ grantedRooms: [] });
    const ungranted = await mount(<Strip identityStatus="signed-in" />);
    try {
      expect(ungranted.host.textContent).toBe("Chat unavailable");
    } finally {
      await ungranted.unmount();
    }

    useRealtimeChatStore.setState({
      grantedRooms: [GLOBAL_CHAT_CHANNEL_ID],
      leftZoneIds: [GLOBAL_CHAT_CHANNEL_ID],
    });
    const leftRoom = await mount(<Strip identityStatus="signed-in" />);
    try {
      expect(leftRoom.host.textContent).toBe("Chat unavailable");
    } finally {
      await leftRoom.unmount();
    }

    useRealtimeChatStore.setState({ leftZoneIds: [], connectionStatus: "error" });
    const failed = await mount(<Strip identityStatus="signed-in" />);
    try {
      expect(failed.host.textContent).toBe("Chat unavailable");
    } finally {
      await failed.unmount();
    }
  });

  it("Sibling: opening-store flush skips network POST when already ready with no unsent moments", async () => {
    const spy = vi.spyOn(identityClient, "addOpeningProgress").mockResolvedValue({ reached: [], seen: [] });
    useOpeningStore.setState({
      owner: "0x7",
      loaded: true,
      status: "ready",
      reached: new Set(["realm"]),
      seen: new Set(["realm"]),
      unsent: { reached: new Set(), seen: new Set() },
      showing: null,
      confirmed: null,
      onDevice: true,
    });
    await flush();
    expect(spy).not.toHaveBeenCalled();
  });

  it("Sibling: useStandingPrompt does not flip opening-store to signed-out while identity is loading", async () => {
    vi.spyOn(identityClient, "getSession").mockImplementation(() => new Promise(() => {}));
    useIdentitySessionStore.setState({ status: "loading", session: null, error: null });
    useOpeningStore.setState({
      owner: null,
      loaded: false,
      status: "loading",
      reached: new Set(),
      seen: new Set(),
      unsent: { reached: new Set(), seen: new Set() },
      showing: null,
      confirmed: null,
      onDevice: false,
    });

    const Host = () => {
      useStandingPrompt("alerts-popup", true);
      return null;
    };

    const mounted = await mount(<Host />);
    try {
      expect(useOpeningStore.getState().status).toBe("loading");
      expect(useOpeningStore.getState().loaded).toBe(false);
    } finally {
      await mounted.unmount();
    }
  });
});
