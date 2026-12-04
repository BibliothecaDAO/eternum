import { describe, expect, it, vi } from "vitest";
import { useUIStore } from "./use-ui-store";
import { configManager, Position } from "@bibliothecadao/eternum";
import type { GameClient } from "@bibliothecadao/eternum/game-client";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { installActiveGameClient } from "@/sync/active-game-client";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";

vi.spyOn(configManager, "getMapCenter").mockReturnValue(2010831280);

const OWNED_REALM = 7;
const installFixtureGame = () => {
  configManager.setActiveGame(1);
  useAccountStore.setState({ account: { address: "0x111" } as never });
  installActiveGameClient({
    setup: { store: frontierDay().store },
    connect: vi.fn(),
    disconnect: vi.fn(),
    visit: vi.fn(),
  } as unknown as GameClient);
};

describe("use-realm-store spectator lifecycle", () => {
  it("enters spectator mode while preserving last controlled owned structure", () => {
    installFixtureGame();
    useUIStore.setState({
      structureEntityId: OWNED_REALM,
      isSpectating: false,
    });

    useUIStore.getState().setStructureEntityId(303, {
      spectator: true,
      worldMapPosition: Position.fromNormalized({ x: 12, y: 34 }),
    });

    const next = useUIStore.getState();
    expect(next.structureEntityId).toBe(303);
    expect(next.isSpectating).toBe(true);
    expect(next.lastControlledStructureEntityId).toBe(OWNED_REALM);
    expect(next.worldMapReturnPosition).toEqual({ col: 12, row: 34 });
  });

  it("stores a contract position as its normalized map hex, near the centre or at a Frontier site far from it", () => {
    installFixtureGame();
    useUIStore.setState({
      structureEntityId: OWNED_REALM,
      isSpectating: false,
    });

    useUIStore.getState().setStructureEntityId(303, {
      spectator: true,
      worldMapPosition: Position.fromContract({ x: 2010831286, y: 2010831278 }),
    });
    expect(useUIStore.getState().worldMapReturnPosition).toEqual({ col: 6, row: -2 });

    useUIStore.getState().setStructureEntityId(303, {
      spectator: true,
      worldMapPosition: Position.fromContract({ x: 13850, y: 19650 }),
    });
    expect(useUIStore.getState().worldMapReturnPosition).toEqual({ col: 13850 - 2010831280, row: 19650 - 2010831280 });
  });

  it("exits spectator mode using last controlled structure fallback", () => {
    useUIStore.setState({
      isSpectating: true,
      structureEntityId: 999,
      lastControlledStructureEntityId: 444,
    });

    useUIStore.getState().exitSpectatorMode();

    const next = useUIStore.getState();
    expect(next.isSpectating).toBe(false);
    expect(next.structureEntityId).toBe(444);
  });
});
