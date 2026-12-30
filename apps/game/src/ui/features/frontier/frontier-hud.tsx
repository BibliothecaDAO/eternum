import { useLanguage } from "@/language";
import { FrontierFrame } from "./frame/frontier-frame";
import { identityUsername, useIdentitySession } from "@/hooks/context/identity-session";
import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { LeftView } from "@/types";
import { isWatching } from "@/utils/can-issue-orders";
import { isExplicitSpectateSession } from "@/utils/spectator-session";
import { useRealmVisit } from "@/sync/active-game-client";
import { offerNewPasture } from "@/sync/waiting-pet";
import { MatchChat } from "@/launcher/match-chat/match-chat";
import { useRealtimeChatSelector } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { chatUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";
import { MatchSettingsWindow } from "@/launcher/windows/match-settings-window";
import { type ComponentType, memo, type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useRealmVisitNavigation, useVisitedRealm } from "./board/realm-visit";
import { FrontierAspectPage } from "./aspect/aspect-page";
import { useSpectatorWatch } from "./board/spectator-watch";
import { useExpeditionRules, useFrontierRealm, useGoToFrontierPlace } from "./frontier-home";
import { FrameNotices } from "./hud/frame-notices";
import { useArmyPanelOpens, usePickArmy } from "./army/army-opens";
import { FrontierArmy } from "./army/frontier-army";
import { FrontierOathPick } from "./army/oath-pick";
import { preloadTroopPortraits } from "./sites/fight-side";
import { VictoryBurst } from "./sites/victory-burst";
import { useSelectionCard } from "./frontier-selection-sheet";
import { FrontierSurfaces } from "./frontier-surfaces";
import { BaneDayProvider } from "./day/bane-mark";
import { closeQuestDock, QuestDock, useQuestDockOpen } from "./day/quest-dock";
import { useUnreadImportantCount } from "@/ui/features/event-feed/quick-feed";
import { type HudSurface } from "./hud/frontier-nav";
import { useHudNavForm } from "./hud/hud-places";
import { selectLayer, useMapLayers } from "./hud/map-layers";
import { useSeasonProgress } from "./achievements/use-season-progress";
import { CartSheet } from "./cart/cart-sheet";
import {
  useNewPastureOpensItsCard,
  useOnePanel,
  useOrderSettledReturnsToTheArmy,
  usePlaceChangeClosesSurface,
} from "./hud/one-panel";
import { RealmCalls } from "./build/realm-calls";
import { MatchShop } from "./shop/match-shop";
import { ShopOpener } from "./shop/shop-opener";
import { DeepAttackHeadlines } from "@/ui/features/news-headlines";
import { OpeningProvider } from "./opening/opening-context";
import { useMarkMapLesson } from "./opening/map-lesson";
import { OpeningNotice } from "./opening/opening-notice";
import { canWin } from "./opening/opening";
import type { TutorialDisplay } from "./opening/opening-state";
import { useOpening } from "./opening/use-opening";
import { openOnMap } from "@/play/navigation/open-place";
import { Position } from "@bibliothecadao/eternum";
import { useSiteAlertOffer } from "./opening/use-site-alert-offer";
import { FrontierToday } from "./log/frontier-today";
import { FrontierResearch } from "./research/frontier-research";

import { BuildingsInFlight } from "./build/build-sheet";
import { DayDone } from "./rollover/day-done";

import { useDocumentClass } from "@/hooks/use-document-class";

type ExpeditionRules = NonNullable<ReturnType<typeof useExpeditionRules>>;

type FrontierHudProps = {
  rules: ExpeditionRules;
  seasonOver: ComponentType<{ children: ReactNode }>;
};

/**
 * Frontier's HUD, one set of parts in two compositions (the desktop's shared regions, a phone's bands): the realm and
 * its stores, a nav page or the map, the action bar while an army is selected, the armies and the places.
 * Everything else opens from these as a sheet. Its parts wait on their moment, and a moment's line shows once.
 */
export const FrontierHud = (props: FrontierHudProps) => {
  const realm = useFrontierRealm();
  const visit = useRealmVisit();
  const watching = useUIStore(isWatching);
  const [openedSurface, setOpenedSurface] = useState<HudSurface | null>(null);
  const { opened, line, dismiss, skipAll, start, resume, offerDue, lessonOwed } = useOpening(
    props.rules,
    visit || watching ? null : realm,
    openedSurface,
  );
  useMarkMapLesson(line);
  const offer = useSiteAlertOffer(offerDue);
  const opening = useMemo(
    () => ({ line, offer, dismiss, skipAll, start, resume, lessonOwed }),
    [line, offer, dismiss, skipAll, start, resume, lessonOwed],
  );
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
  opening: Pick<ReturnType<typeof useOpening>, "line" | "dismiss" | "skipAll" | "start" | "resume" | "lessonOwed"> & {
    offer: ReturnType<typeof useSiteAlertOffer>;
  };
  onSurfaceChange: (surface: HudSurface | null) => void;
}) {
  // Parts shared with the Blitz and Eternum HUD read upright, untracked and in sentence case here (index.css).
  useLanguage();
  useDocumentClass("frontier-hud");
  useEffect(() => {
    preloadTroopPortraits();
  }, []);
  const showBlankOverlay = useUIStore((state) => state.showBlankOverlay);
  const { isMapView, isRealmView } = useQuery();
  const spectating = useUIStore(isWatching);
  const isPlacing = useUIStore((state) => state.previewBuilding !== null);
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
  const card = useSelectionCard({
    realm: shown,
    onResearch: (node) => {
      setResearchPick(node);
      setSurface("research");
    },
  });
  const navForm = useHudNavForm();
  const desktop = navForm === "desktop";
  const { surface, openSurface: setSurface, showsCard } = useOnePanel(card?.key ?? null, !desktop);
  const deploying = useUIStore((state) => state.leftNavigationView === LeftView.MilitaryView);
  const [chatBeside, setChatBeside] = useState<"chat" | "feed" | null>(null);
  const channel = desktop ? chatBeside : surface === "chat" || surface === "feed" ? surface : null;
  const chooseChannel = desktop ? setChatBeside : setSurface;
  const feedUnread = useUnreadImportantCount(channel === "feed");
  const setDetailsOpen = useUIStore((state) => state.setDetailsOpen);
  const detailsOpen = (desktop || isRealmView) && (surface !== null || showsCard);
  useEffect(() => {
    setDetailsOpen(detailsOpen);
    return () => setDetailsOpen(false);
  }, [detailsOpen, setDetailsOpen]);
  useEffect(() => {
    onSurfaceChange(surface);
  }, [surface, onSurfaceChange]);
  const openShop = useCallback(() => setSurface("shop"), [setSurface]);
  const armyPanel = useArmyPanelOpens(visit ? null : realm, () => setSurface("army"));
  useOrderSettledReturnsToTheArmy(card?.key ?? null, armyPanel.returnTo);
  const pickArmy = usePickArmy();
  const layers = useMapLayers(rules, shown, visit ? null : realm);
  usePlaceChangeClosesSurface(isMapView, setSurface, isMapView && surface === "army");
  const unreadChat = useRealtimeChatSelector(chatUnread);
  const own = realm && !visit ? realm : null;
  const progress = useSeasonProgress(own);
  const goToPlace = useGoToFrontierPlace(shown);
  const questOpen = useQuestDockOpen();
  const nothingOpen = !card && surface === null && !deploying && !questOpen;
  useNewPastureOpensItsCard(isRealmView && nothingOpen, (plot) => own && offerNewPasture(own, plot));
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
  const widePage = surface === "research" || surface === "season";
  const showOpening = !(desktop && widePage);
  const questDock = own && questOpen && showOpening && <QuestDock realm={own} />;
  const { line: lesson } = opening;
  const openingNotice = showOpening &&
    !isPlacing &&
    !(navForm === "phone" && (surface === "today" || surface === "realm")) && (
      <OpeningNotice
        resume={opening.resume}
        lesson={
          lesson
            ? {
                moment: lesson.moment,
                rules: lesson.rules,
                status: lesson.status,
                phone: !desktop,
                onMap: isMapView,
                dismiss: opening.dismiss,
                skipAll: opening.skipAll,
                start: opening.start,
                show: showFight(lesson),
                goRealm,
                goSurface,
                pickArmy,
              }
            : null
        }
        offer={opening.offer}
      />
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
  const railSheet =
    surface === "army" && realm && !visit ? (
      <FrontierArmy realm={realm} onClose={close} />
    ) : surface === "season" ? (
      <FrontierAspectPage onClose={close} progress={progress} />
    ) : surface === "cart" && own ? (
      <CartSheet realm={own} onClose={close} />
    ) : surface === "shop" && own ? (
      <MatchShop onClose={close} />
    ) : surface === "research" && realm ? (
      <FrontierResearch key={researchPick} realm={realm} pick={researchPick} onClose={close} />
    ) : surface === "settings" ? (
      <MatchSettingsWindow onClose={close} />
    ) : null;
  const sheets = (
    <>
      <FrontierSurfaces realm={realm} rules={rules} />
      {showsCard && card?.sheet}
      {railSheet}
      {realm && <DayDone rules={rules} realm={realm} visiting={Boolean(visit)} lessonOwed={opening.lessonOwed} />}
      <BuildingsInFlight />
      <RealmCalls realm={own} />
      <FrontierOathPick realm={realm} />
      <VictoryBurst />
      <DeepAttackHeadlines />
    </>
  );

  const frame = (
    <FrontierFrame
      newSteps={progress?.fresh.length ?? 0}
      rules={rules}
      shown={shown}
      own={own}
      surface={surface}
      openSurface={openFromFrame}
      layers={layers}
      goRealm={goRealm}
      goSurface={goSurface}
      openArmy={visit ? undefined : armyPanel.open}
      pickArmy={pickArmy}
      chatUnread={unreadChat}
      feedUnread={feedUnread}
      home={realm}
      viewing={spectating && !isPlayingVisitor}
    />
  );
  const hud = (
    <BaneDayProvider realm={shown}>
      <ShopOpener.Provider value={own ? openShop : null}>
        {frame}
        <FrameNotices />
        {questDock}
        {todayCard}
        {openingNotice}
        {sheets}
        <MatchChat
          open={channel !== null}
          onOpenChange={(open) => chooseChannel(open ? "chat" : null)}
          feed={{ showing: channel === "feed", unread: feedUnread, chatUnread: unreadChat, choose: chooseChannel }}
        />
      </ShopOpener.Provider>
    </BaneDayProvider>
  );
  return <SeasonOver>{hud}</SeasonOver>;
}

const showFight = ({ moment, status, rules }: TutorialDisplay): (() => void) | undefined => {
  const fight = rules.firstFight;
  if (moment !== "attack" || status !== "showing" || !fight || !canWin(fight)) return undefined;
  const camp = Position.fromContract({ x: fight.tile.col, y: fight.tile.row });
  return () => openOnMap(camp, { kind: "army", entityId: fight.army, tile: null });
};

export type FrontierOverlaySheetKind = "deploy" | "oath-pick" | "day-done";
