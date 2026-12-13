import { useGame } from "@/hooks/context/game-context";
import { ACCOUNT_ITEM_MODELS, readRealmBag, type RealmBag } from "./value/shop-items";
import { identityUsername, useIdentitySession } from "@/hooks/context/identity-session";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts, useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { useQuery } from "@/hooks/helpers/use-query";
import { reasonLine } from "@/ui/design-system/kit/reasons";
import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders, isWatching } from "@/utils/can-issue-orders";
import { isExplicitSpectateSession } from "@/utils/spectator-session";
import { useRealmVisit } from "@/sync/active-game-client";
import { dropNextOrder } from "@/three/scenes/worldmap-next-order";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { words } from "@/ui/design-system/kit/words";
import { HudChatWindow, useGameChat } from "@/ui/features/world/containers/hud-chat-window";
import { IdentityChip } from "@/ui/features/world/containers/top-header/identity-chip";
import { HudSheet } from "@/ui/design-system/kit/hud-elements";
import { useUnreadImportantCount } from "@/ui/features/event-feed/quick-feed";
import { SettingsPanel } from "@/ui/modules/settings/settings";
import { configManager, realmAspect, REALM_SKIN_MODELS } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { rankName } from "@bibliothecadao/types";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import {
  type ComponentProps,
  type ComponentType,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "react-router-dom";
import { RealmVisitFoot, SpectatedPlayerChip, useRealmVisitNavigation, useVisitedRealm } from "./board/realm-visit";
import { FrontierSeason, useSeasonRank } from "./board/season-board";
import { useSpectatorWatch } from "./board/spectator-watch";
import { useExpeditionRules, useFrontierRealm, useGoToFrontierPlace } from "./frontier-home";
import { ArmyLostSheet } from "./army/army-lost";
import { useArmyPanelOpens, usePickArmy } from "./army/army-opens";
import { FrontierArmy } from "./army/frontier-army";
import { FrontierOathPick } from "./army/oath-pick";
import { preloadTroopPortraits } from "./sites/fight-side";
import { VictoryBurst } from "./sites/victory-burst";
import { TriumphAnnouncements } from "./aspect/triumph-announcements";
import { TriumphMedallion } from "./aspect/triumph-medallion";
import { useSelectionCard } from "./frontier-selection-sheet";
import { FrontierSurfaces } from "./frontier-surfaces";
import { type ArmyOrder, useArmyOrder } from "./hud/army-order";
import { ArmyDock } from "./hud/army-dock";
import { closeHudPopover } from "./hud/hud-popover";
import { useChatKey } from "./hud/chat-key";
import { DailyQuestChip } from "./hud/daily-quest-chip";
import { BaneDayProvider } from "./day/bane-mark";
import { closeQuestDock, QuestDock, useQuestDockOpen } from "./day/quest-dock";
import { FrontierDesktop, FrontierPlaces } from "./hud/frontier-desktop";
import { FrontierFeed } from "./hud/frontier-feed";
import { useHudGlory } from "./hud/hud-glory";
import { RealmCard } from "./hud/realm-card";
import { useResearchReady } from "./research/research-facts";
import { ChatPage } from "./hud/chat-page";
import { type DockArmy, useDockArmies } from "./hud/dock-armies";
import { PhoneTabBar, usePhoneMenuProps, type HudSurface } from "./hud/frontier-nav";
import { useHudNavForm } from "./hud/hud-places";
import { selectLayer, useMapLayers } from "./hud/map-layers";
import { FrontierTopBar } from "./hud/phone-top-bar";
import { PhonePlaceTabs, PlaceSwitch, placeLines } from "./hud/surface-deep-switch";
import { useOnePanel, useOrderSettledReturnsToTheArmy } from "./hud/one-panel";
import { FrontierDayClock } from "./hud/day-pill";
import { useFirstBuild, useMarkFirstBuild } from "./build/first-build";
import { useStoreReadings } from "./hud/frontier-strip";
import type { RealmRankUp } from "./hud/realm-card";
import { castleUpgradeRefusal } from "./upgrade/castle-upgrade";
import { HudBands } from "./hud/hud-bands";
import { MenuPage } from "./hud/menu-page";
import { useHowToPlay } from "@/ui/modules/leave-game-links";
import { useFragmentsHeld } from "./value/fragments";
import { ShopOpener, ShopSheet, useReturnToShop } from "./shop/shop-sheet";
import { homeIcon, isWonderPainting, realmSkinPainting, type HomeKind } from "@/ui/design-system/home-icons";
import { AnnouncementLane } from "./hud/announcement-lane";
import { useAlertsReminder } from "@/shell/profile/alerts-ask";
import { DeepAttackHeadlines } from "@/ui/features/news-headlines";
import { ReopenedNotice } from "./hud/reopened-notice";
import { SceneFailureNotice } from "./hud/scene-failure-notice";
import { NextOrderBar, OrderBar } from "./hud/order-bar";
import { PickedArmy } from "./hud/picked-army";
import { ArmyOathSockets } from "./army/oath-slots";
import { ArmyRefill, useArmyShowsRefill } from "./army/army-refill";
import { useArmySpireStatus } from "./spire-card";
import { OpeningProvider } from "./opening/opening-context";
import { OpeningOffer } from "./opening/opening-offer";
import { useOpening } from "./opening/use-opening";
import { useSiteAlertOffer } from "./opening/use-site-alert-offer";
import { AspectEmissaryDock } from "./tutorial/aspect-emissary-dock";
import { FrontierToday } from "./log/frontier-today";
import { type CardStore, FrontierStoreCard, isCardStore } from "./production/frontier-store-card";
import { FrontierResearch } from "./research/frontier-research";

import { BuildingsInFlight } from "./build/build-sheet";
import { STORE_KINDS } from "./stores";
import { type LordsReading, useLordsBalance } from "@/shell/value/use-lords-balance";
import { usePayer } from "@/shell/value/use-payer";
import { useRealmLevelUp } from "@/ui/modules/entity-details/hooks/use-realm-level-up";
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
  const researchReady = useResearchReady(realm);
  useEffect(() => {
    if (surface !== "research") setResearchPick(undefined);
  }, [surface]);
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
  const seasonRank = useSeasonRank();
  const hudGlory = useHudGlory();
  const fragmentsHeld = useFragmentsHeld();
  const layers = useMapLayers(rules, shown, visit ? null : realm);
  const [openStore, setOpenStore] = useState<CardStore | null>(null);
  const previousMapView = useRef(isMapView);
  useEffect(() => {
    if (previousMapView.current === isMapView) return;
    previousMapView.current = isMapView;
    setSurface(null);
    closeHudPopover();
  }, [isMapView, setSurface]);
  const chat = useGameChat(surface === "chat");
  const chatPane = useChatKey(() => setSurface("chat"), { enabled: !desktop });
  const headerFacts = useNativeFacts(REALM_HEADER_MODELS);
  const own = realm && !visit ? realm : null;
  const modeConfig = useGameModeConfig();
  const goToPlace = useGoToFrontierPlace(shown);
  const feedUnread = useUnreadImportantCount(surface === "feed");
  const shownName = shown ? modeConfig.structure.getName(shown).name : null;
  const questOpen = useQuestDockOpen();
  const remind = useAlertsReminder();
  const phoneMenu = usePhoneMenuProps({ surface, onSurface: setSurface, feedUnread, remind });
  useEffect(() => {
    return closeQuestDock;
  }, []);
  if (showBlankOverlay) return null;
  const close = () => setSurface(null);
  const switchView = (toRealm: boolean) => {
    close();
    goToPlace(!toRealm);
  };
  const storeCards = own
    ? {
        open: openStore ?? undefined,
        onToggle: (kind: string) => {
          if (isCardStore(kind)) setOpenStore((open) => (open === kind ? null : kind));
        },
        card: openStore && (
          <FrontierStoreCard rules={rules} realm={own} store={openStore} onDone={() => setOpenStore(null)} />
        ),
      }
    : undefined;

  const placeChoices = {
    isMapView,
    canOpenRealm: Boolean(shown),
    layers,
    onGoRealm: () => {
      if (isMapView) switchView(true);
      else close();
    },
    onGoSurface: () => {
      if (!isMapView) switchView(false);
      else if (layers) selectLayer(layers, 0, close);
      else close();
    },
    onSwitch: close,
  };
  const realmMark = shown
    ? { mark: homeIcon(realmSkinPainting(headerFacts.store, shown), shown.base.level) }
    : undefined;
  const placeSwitch = <OwnPlaceSwitch {...placeChoices} own={own} realm={realmMark} />;
  const phonePlaceTabs = (
    <OwnPhonePlaceTabs {...placeChoices} own={own} realm={realmMark} surfaceOpen={surface !== null} />
  );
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
    ) : surface === "menu" ? (
      <HudMenu onOpen={setSurface} onClose={close} events={feedUnread} shop={Boolean(own)} remind={remind} />
    ) : undefined;
  const realmVisible = Boolean(shown) && surface === "realm";
  const placesState = {
    surface,
    onSurface: setSurface,
    researchReady: own ? researchReady : undefined,
    feedUnread,
    chatUnread: chat.unread,
  };
  const realmCard = shown && (
    <FrontierRealmCard
      rules={rules}
      realm={shown}
      own={own}
      isMapView={isMapView}
      fragments={own ? fragmentsHeld : null}
      storeCards={storeCards}
      onShop={own ? openShop : undefined}
      onClose={desktop ? undefined : close}
    />
  );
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
  const spectatorVisit =
    spectating && visit ? <SpectatedPlayerChip player={visit.player} onOpen={() => setSurface("season")} /> : undefined;
  const spectatorChip =
    spectating && !isPlayingVisitor ? (
      <IdentityChip compact season={desktop ? { rank: seasonRank, onOpen: () => setSurface("season") } : undefined} />
    ) : undefined;
  const spectatorLead =
    spectatorVisit || spectatorChip ? (
      <>
        {spectatorVisit}
        {spectatorChip}
      </>
    ) : undefined;
  const phoneSpectatorChip =
    spectatorVisit && spectatorChip ? (
      <div className="flex flex-wrap items-center gap-1.5">
        {spectatorVisit}
        {spectatorChip}
      </div>
    ) : (
      (spectatorVisit ?? spectatorChip)
    );
  const topBar = (
    <FrontierTopBar
      rules={rules}
      realm={shown}
      stocks={{
        realmName: shownName,
        realmOwner: shown?.owner,
        realmOpen: realmVisible,
        onOpenRealm: () => setSurface(surface === "realm" ? null : "realm"),
      }}
      fragments={own ? { held: fragmentsHeld, open: surface === "shop", onShop: openShop } : undefined}
      menu={phoneMenu}
      quest={
        own ? (
          <>
            <TriumphMedallion realm={own} rules={rules} size="lg" />
            <DailyQuestChip realm={own} />
          </>
        ) : undefined
      }
      questCard={noticeAtFoot ? undefined : questDock || undefined}
      notice={noticeAtFoot ? undefined : openingNotice}
      spectatorChip={phoneSpectatorChip}
      realmCard={realmVisible ? realmCard : undefined}
      todayCard={todayCard || undefined}
      onOpenToday={() => setSurface(surface === "today" ? null : "today")}
    />
  );
  const notices = (
    <>
      {noticeAtFoot && openingNotice}
      <SceneFailureNotice />
      <ReopenedNotice />
    </>
  );
  const action = (
    <>
      {shown && !desktop && isMapView && (
        <div data-army-action className="contents">
          <ArmyAction realm={shown} onOpenArmy={visit ? undefined : openArmy} />
        </div>
      )}
      <RealmVisitFoot home={realm} />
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
  const armyDock = shown ? <DockFor realm={shown} onOpenArmy={desktop ? openArmy : pickArmy} /> : null;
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

  const layout = desktop ? (
    <FrontierDesktop
      clock={
        <FrontierDayClock
          rules={rules}
          card={todayCard || undefined}
          onOpenToday={() => setSurface(surface === "today" ? null : "today")}
        />
      }
      quest={
        own ? (
          <>
            <DailyQuestChip realm={own} />
            <TriumphMedallion realm={own} rules={rules} size="sm" />
          </>
        ) : undefined
      }
      placeSwitch={placeSwitch}
      chat={<HudChatWindow open={surface === "chat"} onOpenChange={(open) => setSurface(open ? "chat" : null)} />}
      realm={realmCard}
      armies={armyDock}
      page={page}
      widePage={widePage}
      foot={
        <>
          {notices}
          {action}
        </>
      }
      places={
        <FrontierPlaces
          surface={surface}
          onSurface={setSurface}
          research={own ? researchReady : undefined}
          shop={Boolean(own)}
          glory={hudGlory}
          lead={spectatorLead}
          remind={remind}
        />
      }
    >
      {sheets}
    </FrontierDesktop>
  ) : (
    <HudBands
      strip={topBar}
      page={page}
      notices={notices}
      action={action}
      dock={
        <div className="frontier-phone-foot">
          <div className="min-w-0 flex-1">{armyDock}</div>
        </div>
      }
      nav={<PhoneTabBar {...placesState} placeTabs={phonePlaceTabs} />}
    >
      {sheets}
    </HudBands>
  );
  const hud = (
    <BaneDayProvider realm={shown}>
      <ShopOpener.Provider value={own ? openShop : null}>{layout}</ShopOpener.Provider>
    </BaneDayProvider>
  );
  return seasonWon ? <SeasonOver unread={hud} /> : hud;
}

export type FrontierOverlaySheetKind = "deploy" | "oath-pick" | "season-over" | "day-done";

const REALM_HEADER_MODELS = ["RaceRules", ...REALM_SKIN_MODELS] as const;

/**
 * A phone's action row, the one row over the place bar that says what the pick lets the player do now (owner, 22 October
 * 2026: mobile direction A): with an order pending, its costs and verb; with the next order queued, its bar; with an
 * army picked, the army (a tap opens its card), its four sides, its stamina reading, and Level up; otherwise
 * nothing. A desktop has none: its orders go from the map, and the army's state is its panel's.
 */
const ArmyAction = ({
  realm,
  onOpenArmy,
}: {
  realm: NativeRows["Structure"];
  /** Opens an army's panel (useArmyPanelOpens), on its level-up choices when `choosing`; none on a visit. */
  onOpenArmy?: (explorerId: number) => void;
}) => {
  const armies = useDockArmies(realm);
  const order = useArmyOrder();
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const nextOrder = useUIStore((state) => state.entityActions.nextOrder);
  const ordersAllowed = useUIStore(canIssueOrders);
  const selected = armies.find((army) => army.explorerId === selectedId);
  const acting = selected && ordersAllowed && onOpenArmy ? selected : undefined;
  if (order && selected) return <PendingOrder order={order} army={selected} />;
  if (selected && nextOrder?.entityId === selected.explorerId)
    return <NextOrderBar onCancel={() => dropNextOrder("cancelled", selected.explorerId)} />;
  if (acting && onOpenArmy) return <ActingArmy army={acting} onOpenArmy={onOpenArmy} />;
  return null;
};

/** The picked army in a phone's action row, with Spire while it stands at its spire. */
const ActingArmy = ({ army, onOpenArmy }: { army: DockArmy; onOpenArmy: (explorerId: number) => void }) => {
  const spire = useArmySpireStatus(army.explorerId);
  const canRefill = useArmyShowsRefill(army);
  return (
    <PickedArmy
      army={army}
      oaths={<ArmyOathSockets explorerId={army.explorerId} />}
      refill={canRefill ? <ArmyRefill army={army} /> : undefined}
      spire={spire}
      onDetails={() => onOpenArmy(army.explorerId)}
      onClose={() => useUIStore.getState().deselectEntity()}
    />
  );
};

/** The dock over the realm's armies today; on a phone the action row takes its place while an army is picked. */
const DockFor = ({
  realm,
  onOpenArmy,
}: {
  realm: NativeRows["Structure"];
  onOpenArmy?: (explorerId: number) => void;
}) => {
  const armies = useDockArmies(realm);
  return <ArmyDock realm={realm} armies={armies} onOpenArmy={onOpenArmy} />;
};

const PendingOrder = ({ order, army }: { order: ArmyOrder; army: DockArmy }) => {
  const canRefill = useArmyShowsRefill(army);
  return (
    <OrderBar
      kind={order.kind}
      stamina={order.stamina}
      wheat={order.wheat}
      refill={canRefill ? <ArmyRefill army={army} /> : undefined}
      onCancel={() => useUIStore.getState().updateEntityActionHoveredHex(null)}
      onGo={() => requestOrderAt(order.target)}
    />
  );
};

/** The Menu page over the game: each row opens its way and closes the menu; Exit leaves for the app. */
const HudMenu = ({
  onOpen,
  onClose,
  events,
  shop,
  remind,
}: {
  onOpen: (surface: HudSurface | null) => void;
  onClose: () => void;
  events: number;
  shop: boolean;
  remind: boolean;
}) => {
  const navigate = useNavigate();
  const guide = useHowToPlay();
  return (
    <MenuPage
      onFeed={() => onOpen("feed")}
      onShop={shop ? () => onOpen("shop") : undefined}
      events={events}
      onToday={() => onOpen("today")}
      onSettings={() => onOpen("settings")}
      guide={guide}
      onExit={() => navigate("/")}
      onClose={onClose}
      remind={remind}
    />
  );
};

const useRealmFace = (realm: NativeRows["Structure"]) => {
  const facts = useNativeFacts(REALM_SKIN_MODELS);
  const painting = realmSkinPainting(facts.store, realm);
  const kind: HomeKind = isWonderPainting(painting) ? painting : "realm";
  return {
    name: useGameModeConfig().structure.getName(realm).name,
    kind,
    painting,
    aspect: realmAspect(facts.store, realm) ?? undefined,
  };
};

type StoreCards = {
  open: CardStore | undefined;
  onToggle: (kind: string) => void;
  card: ReactNode;
};

const FrontierRealmCard = ({
  realm,
  rules,
  own,
  isMapView,
  fragments,
  storeCards,
  onShop,
  onClose,
}: {
  rules: ExpeditionRules;
  realm: NativeRows["Structure"];
  own: NativeRows["Structure"] | null;
  isMapView: boolean;
  fragments: number | null;
  storeCards: StoreCards | undefined;
  onShop?: () => void;
  onClose?: () => void;
}) => {
  const { name, kind, painting, aspect } = useRealmFace(realm);
  const stores = useStoreReadings(realm, rules, STORE_KINDS);
  const goToPlace = useGoToFrontierPlace(realm);
  const lords = useWalletLords();
  const rankUp = useRankUp(own);
  const bag = useRealmBag(own);
  return (
    <RealmCard
      name={name}
      owner={realm.owner}
      kind={kind}
      painting={painting}
      level={realm.base.level}
      rankUp={rankUp}
      aspect={aspect}
      orderId={realm.metadata.order}
      stores={stores}
      fragments={fragments}
      lords={own ? lords : null}
      bag={bag}
      openStore={storeCards?.open}
      storeCard={storeCards?.card}
      onStore={storeCards?.onToggle}
      onShop={onShop}
      onHome={isMapView ? () => goToPlace(false) : undefined}
      onClose={onClose}
    />
  );
};

const useArmyLines = (own: NativeRows["Structure"] | null) => {
  const armies = useDockArmies(own);
  return own ? placeLines(armies) : undefined;
};

const OwnPlaceSwitch = ({
  own,
  ...props
}: Omit<ComponentProps<typeof PlaceSwitch>, "lines"> & { own: NativeRows["Structure"] | null }) => (
  <PlaceSwitch {...props} lines={useArmyLines(own)} />
);

const OwnPhonePlaceTabs = ({
  own,
  ...props
}: Omit<ComponentProps<typeof PhonePlaceTabs>, "lines"> & { own: NativeRows["Structure"] | null }) => (
  <PhonePlaceTabs {...props} lines={useArmyLines(own)} />
);

const useRankUp = (own: NativeRows["Structure"] | null): RealmRankUp | undefined => {
  const { setup } = useGame();
  const tick = useCurrentDefaultTick();
  const levelUp = useRealmLevelUp(own ? safeInteger(own.entity_id) : null);
  if (!own || !levelUp || levelUp.mode === "max") return undefined;
  const refusal = castleUpgradeRefusal(setup.store, own, levelUp, tick);
  return {
    name: rankName(levelUp.nextLevel),
    need: refusal?.reason.kind === "short" ? { of: refusal.reason.of, amount: refusal.reason.need } : undefined,
    refusal: refusal && reasonLine(refusal.reason),
    sending: levelUp.loading,
    onUpgrade: levelUp.ready || levelUp.loading ? levelUp.run : undefined,
  };
};

const REALM_BAG_MODELS = [...ACCOUNT_ITEM_MODELS, "Seal"] as const;

const useRealmBag = (own: NativeRows["Structure"] | null): RealmBag | undefined => {
  const { setup } = useGame();
  useNativeRevision(REALM_BAG_MODELS);
  return own ? readRealmBag(setup.store, configManager.getActiveGameId(), own.owner) : undefined;
};

const useWalletLords = (): LordsReading | null => {
  const { payer, failed } = usePayer();
  const { reading } = useLordsBalance(payer ?? null);
  if (failed) return "failed";
  if (payer === undefined) return "reading";
  return reading;
};
