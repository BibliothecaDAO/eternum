import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRow } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useResourceManager } from "@/hooks/helpers/use-resources";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useDocumentClass } from "@/hooks/use-document-class";
import { useFactView } from "@/hooks/use-fact-view";
import { playerStructuresView } from "@/sync/fact-views";
import { HudSheet } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { useUnreadImportantCount } from "@/ui/features/event-feed/quick-feed";
import { ArmyDock } from "@/ui/features/frontier/hud/army-dock";
import { useChatKey } from "@/ui/features/frontier/hud/chat-key";
import { ChatPage } from "@/ui/features/frontier/hud/chat-page";
import { useDockArmies } from "@/ui/features/frontier/hud/dock-armies";
import { FrontierDesktop, FrontierPlaces } from "@/ui/features/frontier/hud/frontier-desktop";
import { BlitzPageSlot } from "./blitz-page-slot";
import { FrontierFeed } from "@/ui/features/frontier/hud/frontier-feed";
import { type HudSurface, PhoneTabBar, usePhoneMenuProps } from "@/ui/features/frontier/hud/frontier-nav";
import { storeFlyTarget } from "@/ui/features/frontier/hud/frontier-strip";
import { HudBands } from "@/ui/features/frontier/hud/hud-bands";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { MenuPage } from "@/ui/features/frontier/hud/menu-page";
import { useOnePanel, usePlaceChangeClosesSurface } from "@/ui/features/frontier/hud/one-panel";
import { TopBarView } from "@/ui/features/frontier/hud/phone-top-bar";
import { SceneFailureNotice } from "@/ui/features/frontier/hud/scene-failure-notice";
import type { StoreReading } from "@/ui/features/frontier/hud/status-strip";
import { PhonePlaceTabs, PlaceSwitch } from "@/ui/features/frontier/hud/surface-deep-switch";
import { FRONTIER_STORES, STORE_KINDS } from "@/ui/features/frontier/stores";
import { useSelectedTileDetails } from "@/ui/features/world/components/bottom-right-panel/bottom-right-panel";
import { HudChatWindow, useGameChat } from "@/ui/features/world/containers/hud-chat-window";
import { GameClock, useGameFinished } from "@/ui/features/world/containers/top-header/game-clock";
import { IdentityChip } from "@/ui/features/world/containers/top-header/identity-chip";
import { useTopBarNavigation } from "@/ui/features/world/containers/top-header/use-top-bar-navigation";
import { HoldingsList, useHoldings } from "@/ui/features/world/hud/holdings";
import { useHudKeys } from "@/ui/features/world/hud/hud-keys";
import { useIdleArmies } from "@/ui/features/world/hud/idle-armies";
import { HudMinimap } from "@/ui/features/world/hud/minimap";
import { OutOfGameLine } from "@/ui/features/world/hud/out-of-game";
import { RealmCard as HoldingCard } from "@/ui/features/world/hud/realm-card";
import { HudFrameContext } from "@/ui/layouts/hud-for";
import { useHowToPlay } from "@/ui/modules/leave-game-links";
import { SettingsPanel } from "@/ui/modules/settings/settings";
import { knownAmount } from "@/ui/utils/utils";
import { isWatching } from "@/utils/can-issue-orders";
import { configManager } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

import { BlitzMatchEnd } from "./blitz-match-end";
import { BlitzStandings } from "./blitz-standings";
import { MatchStartLine } from "./match-start";
import { PointsChip } from "./points-chip";
import { useCountPointsEachSecondWhile, usePointsToWinReached } from "./points-to-win";

export const BlitzHud = () => (
  <HudFrameContext.Provider value="blitz">
    <BlitzHudBody />
  </HudFrameContext.Provider>
);

const BlitzHudBody = () => {
  useDocumentClass("frontier-hud");
  useHudKeys({ idleArmies: useIdleArmies() });
  useCountPointsEachSecondWhile(usePointsToWinReached());
  const showBlankOverlay = useUIStore((state) => state.showBlankOverlay);
  const spectating = useUIStore(isWatching);
  const { isMapView } = useQuery();
  const desktop = useHudNavForm() === "desktop";
  const realm = useHeldRealm();
  const card = useSelectionSheet();
  const { surface, openSurface: setSurface, showsCard } = useOnePanel(card?.key ?? null, !desktop);
  usePlaceChangeClosesSurface(isMapView, setSurface);
  const chat = useGameChat(surface === "chat");
  const chatPane = useChatKey(() => setSurface("chat"), { enabled: !desktop });
  const feedUnread = useUnreadImportantCount(surface === "feed");
  const phoneMenu = usePhoneMenuProps({ surface, onSurface: setSurface, feedUnread });
  const navigation = useTopBarNavigation();
  const stores = useRealmStores(realm);
  const realmName = useRealmName(realm);
  const guide = useHowToPlay();
  const navigate = useNavigate();
  const finished = useGameFinished();
  if (showBlankOverlay) return null;
  const close = () => setSurface(null);
  const toggle = (target: HudSurface) => setSurface(surface === target ? null : target);
  const placeChoices = {
    isMapView,
    canOpenRealm: navigation.canOpenLocal,
    layers: null,
    onGoRealm: () => (isMapView ? navigation.navigateToView(false) : close()),
    onGoSurface: () => (isMapView ? close() : navigation.navigateToView(true)),
    onSwitch: close,
  };
  const page =
    surface === "season" ? (
      <BlitzStandings onClose={close} />
    ) : surface === "feed" ? (
      <>
        <BlitzPageSlot desktop={desktop} />
        <FrontierFeed onClose={close} />
      </>
    ) : surface === "chat" && !desktop ? (
      <ChatPage
        rooms={chat.rooms}
        signedIn={chat.initializer !== null}
        onSignIn={chat.requestSignIn}
        pane={chatPane}
        onClose={close}
      />
    ) : surface === "menu" ? (
      <MenuPage
        onFeed={() => setSurface("feed")}
        onSettings={() => setSurface("settings")}
        events={feedUnread}
        guide={guide}
        onExit={() => navigate("/")}
        onClose={close}
      />
    ) : undefined;
  const spectatorChip = spectating ? <IdentityChip compact /> : undefined;
  const armyDock = realm ? <RealmArmies realm={realm} /> : null;
  const pointsChip = <PointsChip open={surface === "season"} onOpen={() => toggle("season")} />;
  const notices = (
    <>
      <MatchStartLine />
      <OutOfGameLine />
      <SceneFailureNotice />
    </>
  );
  const sheets = (
    <>
      {showsCard && card?.sheet}
      {surface === "settings" && (
        <HudSheet label={words.settingsWord} onClose={close}>
          <SettingsPanel />
        </HudSheet>
      )}
    </>
  );
  if (desktop)
    return (
      <FrontierDesktop
        placeSwitch={<PlaceSwitch {...placeChoices} />}
        clock={<GameClock />}
        quest={pointsChip}
        chat={<HudChatWindow open={surface === "chat"} onOpenChange={(open) => setSurface(open ? "chat" : null)} />}
        realm={realm && <Holdings />}
        armies={
          <>
            {armyDock}
            <HudMinimap className="pointer-events-auto mt-auto h-auto w-full flex-none" />
          </>
        }
        page={page}
        widePage={surface === "season"}
        foot={
          <>
            {notices}
            <BlitzMatchEnd finished={finished} />
          </>
        }
        places={<FrontierPlaces surface={surface} onSurface={setSurface} lead={spectatorChip} />}
      >
        {sheets}
      </FrontierDesktop>
    );
  return (
    <HudBands
      strip={
        <TopBarView
          stocks={{
            stores,
            realmName,
            realmOwner: realm?.owner,
            realmOpen: surface === "realm",
            onOpenRealm: realm ? () => toggle("realm") : undefined,
          }}
          clock={<GameClock compact />}
          quest={pointsChip}
          menu={phoneMenu}
          spectatorChip={spectatorChip}
          realmCard={surface === "realm" && realm ? <Holdings /> : undefined}
        />
      }
      page={page}
      notices={
        <>
          {notices}
          <BlitzMatchEnd finished={finished} />
        </>
      }
      dock={
        <div className="frontier-phone-foot">
          <div className="min-w-0 flex-1">{armyDock}</div>
        </div>
      }
      nav={
        <PhoneTabBar
          surface={surface}
          onSurface={setSurface}
          feedUnread={feedUnread}
          chatUnread={chat.unread}
          placeTabs={<PhonePlaceTabs {...placeChoices} surfaceOpen={surface !== null} />}
        />
      }
    >
      {sheets}
    </HudBands>
  );
};

const Holdings = () => {
  const holdings = useHoldings();
  return (
    <>
      <HoldingsList holdings={holdings} />
      <HoldingCard holding={holdings.selected} />
    </>
  );
};

const RealmArmies = ({ realm }: { realm: NativeRows["Structure"] }) => (
  <ArmyDock realm={realm} armies={useDockArmies(realm)} />
);

const useHeldRealm = (): NativeRows["Structure"] | null => {
  const structureEntityId = useUIStore((state) => state.structureEntityId);
  const held = useFactView(playerStructuresView).some((structure) => structure.entityId === structureEntityId);
  const realm = useNativeRow(
    "Structure",
    held ? { game_id: configManager.getActiveGameId(), entity_id: structureEntityId } : undefined,
  );
  return held ? (realm ?? null) : null;
};

const useRealmName = (realm: NativeRows["Structure"] | null): string | null => {
  const mode = useGameModeConfig();
  return realm ? mode.structure.getName(realm).name : null;
};

const useRealmStores = (realm: NativeRows["Structure"] | null): StoreReading[] => {
  const resources = useResourceManager(realm ? safeInteger(realm.entity_id) : undefined);
  const tick = useCurrentDefaultTick();
  return STORE_KINDS.map((kind) => ({
    kind,
    amount: knownAmount(resources?.balanceWithProduction(tick, FRONTIER_STORES[kind].resource)?.balance),
    limit: undefined,
    tone: "calm",
    flyTarget: storeFlyTarget(kind),
  }));
};

const useSelectionSheet = (): { key: string; sheet: ReactNode } | null => {
  const details = useSelectedTileDetails();
  const selectedHex = useUIStore((state) => state.selectedHex);
  const selectedBuildingHex = useUIStore((state) => state.selectedBuildingHex);
  const closeSelectedTile = useUIStore((state) => state.closeSelectedTile);
  const setSelectedBuildingHex = useUIStore((state) => state.setSelectedBuildingHex);
  if (!details) return null;
  const close = () => {
    closeSelectedTile();
    setSelectedBuildingHex(null);
  };
  return {
    key: `${selectedHex?.col},${selectedHex?.row}:${selectedBuildingHex?.innerCol},${selectedBuildingHex?.innerRow}`,
    sheet: (
      <HudSheet label={words.hud.tileDetails} onClose={close}>
        {details}
      </HudSheet>
    ),
  };
};
