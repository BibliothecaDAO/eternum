import { FrontierFrame } from "./frame/frontier-frame";
import { useFrameRoom } from "./frame/frame-room";
import { identityUsername, useIdentitySession } from "@/hooks/context/identity-session";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { isWatching } from "@/utils/can-issue-orders";
import { isExplicitSpectateSession } from "@/utils/spectator-session";
import { useRealmVisit } from "@/sync/active-game-client";
import { words } from "@/ui/design-system/kit/words";
import { HudChatWindow, useGameChat } from "@/ui/features/world/containers/hud-chat-window";
import { HudSheet, SheetDock } from "@/ui/design-system/kit/hud-elements";
import { SettingsPanel } from "@/ui/modules/settings/settings";
import { configManager } from "@bibliothecadao/eternum";
import { type ComponentType, memo, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useRealmVisitNavigation, useVisitedRealm } from "./board/realm-visit";
import { FrontierSeason } from "./board/season-board";
import { useSpectatorWatch } from "./board/spectator-watch";
import { useExpeditionRules, useFrontierRealm, useGoToFrontierPlace } from "./frontier-home";
import { ArmyLostSheet } from "./army/army-lost";
import { useArmyPanelOpens, usePickArmy } from "./army/army-opens";
import { FrontierArmy } from "./army/frontier-army";
import { FrontierOathPick } from "./army/oath-pick";
import { preloadTroopPortraits } from "./sites/fight-side";
import { VictoryBurst } from "./sites/victory-burst";
import { TriumphAnnouncements } from "./aspect/triumph-announcements";
import { useSelectionCard } from "./frontier-selection-sheet";
import { FrontierSurfaces } from "./frontier-surfaces";
import { useChatKey } from "./hud/chat-key";
import { BaneDayProvider } from "./day/bane-mark";
import { closeQuestDock, QuestDock, useQuestDockOpen } from "./day/quest-dock";
import { FrontierDesktop } from "./hud/frontier-desktop";
import { FrontierFeed } from "./hud/frontier-feed";
import { ChatPage } from "./hud/chat-page";
import { type HudSurface } from "./hud/frontier-nav";
import { useHudNavForm } from "./hud/hud-places";
import { selectLayer, useMapLayers } from "./hud/map-layers";
import { useOnePanel, useOrderSettledReturnsToTheArmy, usePlaceChangeClosesSurface } from "./hud/one-panel";
import { useFirstBuild, useMarkFirstBuild } from "./build/first-build";
import { HudBands } from "./hud/hud-bands";
import { ShopOpener, ShopSheet, useReturnToShop } from "./shop/shop-sheet";
import { AnnouncementLane } from "./hud/announcement-lane";
import { DeepAttackHeadlines } from "@/ui/features/news-headlines";
import { ReopenedNotice } from "./hud/reopened-notice";
import { SceneFailureNotice } from "./hud/scene-failure-notice";
import { OpeningProvider } from "./opening/opening-context";
import { OpeningOffer } from "./opening/opening-offer";
import { useOpening } from "./opening/use-opening";
import { useSiteAlertOffer } from "./opening/use-site-alert-offer";
import { AspectEmissaryDock } from "./tutorial/aspect-emissary-dock";
import { FrontierToday } from "./log/frontier-today";
import { FrontierResearch } from "./research/frontier-research";

import { BuildingsInFlight } from "./build/build-sheet";
import { DayDone } from "./rollover/day-done";

import { useDocumentClass } from "@/hooks/use-document-class";

type ExpeditionRules = NonNullable<ReturnType<typeof useExpeditionRules>>;

type FrontierHudProps = {
  rules: ExpeditionRules;
  seasonOver: ComponentType<{ withdraw?: ReactNode; unread?: ReactNode }>;
};

/**
 * Frontier's HUD, one set of parts in two compositions (the desktop's shared regions, a phone's bands): the realm and
 * its stores, a nav page or the map, the action bar while an army is selected, the armies and the places.
 * Everything else opens from these as a sheet. Its parts wait on their moment, and a moment's line shows once.
 */
export const FrontierHud = (props: FrontierHudProps) => {
  const realm = useFrontierRealm();
  const visit = useRealmVisit();
  const [openedSurface, setOpenedSurface] = useState<HudSurface | null>(null);
  const { opened, line, dismiss, skipAll, offerDue } = useOpening(props.rules, visit ? null : realm, openedSurface);
  const offer = useSiteAlertOffer(offerDue);
  const opening = useMemo(() => ({ line, offer, dismiss, skipAll }), [line, offer, dismiss, skipAll]);
  return (
    <OpeningProvider opened={opened}>
      <FrontierHudBody {...props} opening={opening} onSurfaceChange={setOpenedSurface} />
    </OpeningProvider>
  );
};

const FrontierHudBody = memo(FrontierHudBodyView);

function FrontierHudBodyView({
  rules,
  seasonOver: SeasonOver,
  opening,
  onSurfaceChange,
}: FrontierHudProps & {
  opening: Pick<ReturnType<typeof useOpening>, "line" | "dismiss" | "skipAll"> & {
    offer: ReturnType<typeof useSiteAlertOffer>;
  };
  onSurfaceChange: (surface: HudSurface | null) => void;
}) {
  // Parts shared with the Blitz and Eternum HUD read upright, untracked and in sentence case here (index.css).
  useDocumentClass("frontier-hud");
  useEffect(() => {
    preloadTroopPortraits();
  }, []);
  const showBlankOverlay = useUIStore((state) => state.showBlankOverlay);
  const { isMapView } = useQuery();
  const spectating = useUIStore(isWatching);
  const identity = useIdentitySession();
  const realm = useFrontierRealm();
  // The realm on the board: on a visit (a spectator's watch is one too) the visited realm, whose strip, panel and
  // armies the HUD shows; no order renders for a realm the player does not own.
  const visit = useRealmVisit();
  const visited = useVisitedRealm(visit);
  const shown = visit ? visited : realm;
  // The visit's way in and out lives here, above the two layouts, so switching layout replays no visit.
  useRealmVisitNavigation(realm);
  // A spectator watches their own realm when they have one this season, else the leader; the strip reads it.
  useSpectatorWatch();
  // What the map has selected opens its card; the one panel decides which of it, a surface and a deploy order stands.
  // A tap on the board names the realm the board draws, so its cards read that realm: on a visit, the visited one's.
  // A card's way to Research may name the node it opens on (the castle's own research, a building's gate).
  const [researchPick, setResearchPick] = useState<string | undefined>();
  // The realm's first build: its board lights a plot for it and the build sheet opens on it; a visit marks none.
  useMarkFirstBuild(useFirstBuild(visit ? null : realm));
  const card = useSelectionCard({
    realm: shown,
    onResearch: (node) => {
      setResearchPick(node);
      setSurface("research");
    },
  });
  const navForm = useHudNavForm();
  const desktop = navForm === "desktop";
  const seasonWon = useSeasonEndingStore((ending) => ending.phase !== "playing");
  const noticeAtFoot = navForm !== "phone";
  const { surface, openSurface: setSurface, showsCard } = useOnePanel(card?.key ?? null, !desktop);
  useEffect(() => {
    onSurfaceChange(surface);
  }, [surface, onSurfaceChange]);
  const openShop = useCallback(() => setSurface("shop"), [setSurface]);
  useReturnToShop(openShop);
  // Selecting one of the realm's armies opens its panel; a pick in the dock or Today goes the same way.
  const armyPanel = useArmyPanelOpens(
    visit ? null : realm,
    () => {
      setSurface("army");
    },
    desktop,
  );
  useOrderSettledReturnsToTheArmy(card?.key ?? null, {
    returnTo: armyPanel.returnTo,
    showLoss: () => setSurface("army-lost"),
  });
  const openArmy = armyPanel.pick;
  const pickArmy = usePickArmy();
  const layers = useMapLayers(rules, shown, visit ? null : realm);
  usePlaceChangeClosesSurface(isMapView, setSurface);
  const chat = useGameChat(surface === "chat");
  const chatPane = useChatKey(() => setSurface("chat"), { enabled: !desktop });
  const headerFacts = useNativeFacts(RACE_MODELS);
  const own = realm && !visit ? realm : null;
  const frameRoom = useFrameRoom();
  const goToPlace = useGoToFrontierPlace(shown);
  const questOpen = useQuestDockOpen();
  useEffect(() => {
    return closeQuestDock;
  }, []);
  if (showBlankOverlay) return null;
  const close = () => setSurface(null);
  const switchView = (toRealm: boolean) => {
    close();
    goToPlace(!toRealm);
  };
  const openFromFrame = (opened: HudSurface | null) => {
    setResearchPick(undefined);
    setSurface(opened);
  };
  const goRealm = () => {
    if (isMapView) switchView(true);
    else close();
  };
  const goSurface = () => {
    if (!isMapView) switchView(false);
    else if (layers) selectLayer(layers, 0, close);
    else close();
  };
  const page =
    surface === "research" && realm ? (
      <FrontierResearch key={researchPick} realm={realm} pick={researchPick} onClose={close} />
    ) : surface === "season" ? (
      <FrontierSeason rules={rules} onVisited={close} onClose={close} />
    ) : surface === "feed" ? (
      <FrontierFeed onClose={close} />
    ) : surface === "chat" && !desktop ? (
      <ChatPage
        rooms={chat.rooms}
        signedIn={chat.initializer !== null}
        onSignIn={chat.requestSignIn}
        pane={chatPane}
        onClose={close}
      />
    ) : surface === "shop" && own && !desktop ? (
      <ShopSheet realm={own} place="page" onClose={close} />
    ) : undefined;
  const widePage =
    surface === "research" ||
    (surface === "season" &&
      headerFacts.store.get("RaceRules", { game_id: configManager.getActiveGameId() }) !== undefined);
  const showOpening = !(desktop && widePage);
  const questDock = own && questOpen && <QuestDock realm={own} layout={desktop ? "desktop" : "phone"} />;
  const footQuest = noticeAtFoot && questDock;
  const openingNotice = showOpening && (footQuest || opening.line || opening.offer) && (
    <div data-opening-notice className="flex flex-col gap-1.5 empty:hidden">
      {footQuest}
      {!footQuest && opening.line && (
        <AspectEmissaryDock
          moment={opening.line.moment}
          rules={opening.line.rules}
          layout={desktop ? "desktop" : "phone"}
          status={opening.line.status}
          onDismiss={opening.dismiss}
          onSkipAll={opening.skipAll}
        />
      )}
      {opening.offer && <OpeningOffer offer={opening.offer} />}
    </div>
  );
  const todayCard = surface === "today" && (
    <FrontierToday rules={rules} realm={realm ?? visited} own={Boolean(own)} onClose={close} />
  );
  const isPlayingVisitor = Boolean(
    realm &&
    visit &&
    identity.status === "signed-in" &&
    identityUsername(identity.session) !== null &&
    !isExplicitSpectateSession(),
  );
  const phoneStrip = (
    <div className="flex flex-col gap-2" style={{ paddingTop: frameRoom.bar + STRIP_GAP }}>
      {todayCard ? (
        <SheetDock.Provider value={null}>{todayCard}</SheetDock.Provider>
      ) : (
        <>
          <div className="flex flex-col items-start gap-2" style={{ paddingRight: frameRoom.float }}>
            {!noticeAtFoot && openingNotice}
          </div>
          {!noticeAtFoot && questDock}
        </>
      )}
    </div>
  );
  const notices = (
    <>
      {noticeAtFoot && openingNotice}
      <SceneFailureNotice />
      <ReopenedNotice />
    </>
  );
  const railSheet =
    surface === "army" && realm && !visit ? (
      <FrontierArmy realm={realm} onClose={close} />
    ) : surface === "army-lost" ? (
      <ArmyLostSheet onClose={close} />
    ) : surface === "shop" && own && desktop ? (
      <ShopSheet realm={own} place="rail" onClose={close} />
    ) : surface === "settings" ? (
      <HudSheet label={words.settingsWord} onClose={close}>
        <SettingsPanel />
      </HudSheet>
    ) : null;
  const sheets = (
    <>
      <FrontierSurfaces realm={realm} rules={rules} />
      {showsCard && card?.sheet}
      {railSheet}
      {surface !== "season" && <SeasonOver />}
      {realm && <DayDone rules={rules} realm={realm} visiting={Boolean(visit)} />}
      <BuildingsInFlight />
      <FrontierOathPick realm={realm} />
      <VictoryBurst />
      <AnnouncementLane banner={<TriumphAnnouncements realm={own} rules={rules} />} />
      <DeepAttackHeadlines />
    </>
  );

  const frame = (
    <FrontierFrame
      rules={rules}
      shown={shown}
      own={own}
      surface={surface}
      openSurface={openFromFrame}
      layers={layers}
      goRealm={goRealm}
      goSurface={goSurface}
      openArmy={visit ? undefined : openArmy}
      pickArmy={pickArmy}
      chatUnread={chat.unread}
      home={realm}
      spectating={spectating}
      viewing={spectating && !isPlayingVisitor}
    />
  );
  const layout = desktop ? (
    <FrontierDesktop
      clock={todayCard ? <div className="frontier-today-under-bar">{todayCard}</div> : undefined}
      chat={<HudChatWindow open={surface === "chat"} onOpenChange={(open) => setSurface(open ? "chat" : null)} />}
      page={page}
      widePage={widePage}
      foot={notices}
    >
      {sheets}
    </FrontierDesktop>
  ) : (
    <HudBands strip={phoneStrip} page={page} notices={notices} nav={<div style={{ height: frameRoom.foot }} />}>
      {sheets}
    </HudBands>
  );
  const hud = (
    <BaneDayProvider realm={shown}>
      <ShopOpener.Provider value={own ? openShop : null}>
        {frame}
        {layout}
      </ShopOpener.Provider>
    </BaneDayProvider>
  );
  return seasonWon ? <SeasonOver unread={hud} /> : hud;
}

export type FrontierOverlaySheetKind = "deploy" | "oath-pick" | "season-over" | "day-done";

const STRIP_GAP = 8;
const RACE_MODELS = ["RaceRules"] as const;
