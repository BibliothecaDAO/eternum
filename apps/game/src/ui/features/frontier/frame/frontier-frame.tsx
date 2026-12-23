import { useAlertsReminder } from "@/shell/profile/alerts-ask";
import { useUnreadImportantCount } from "@/ui/features/event-feed/quick-feed";
import { useQuery } from "@/hooks/helpers/use-query";
import { useGloryTier } from "@/hooks/use-glory-tier";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useSealHolder } from "@/hooks/use-seal-holder";
import { FigureRoll } from "@/three/ui/figure-roll";
import type { UiBox } from "@/three/ui/ui-node";
import { kitOf } from "@/three/ui/ui-kit";
import { homeIcon } from "@/ui/design-system/home-icons";
import { useOpenFrames } from "@/ui/design-system/kit/open-frames";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";

import { useSeasonRank } from "../board/season-board";
import { useResearchReady } from "../research/research-facts";
import { useFrontierRealm } from "../frontier-home";
import { useFragmentsHeld } from "../value/fragments";
import { useGloryStanding } from "../achievements/use-glory-standing";
import { cartChip } from "../cart/cart-screen";
import { useRealmCart } from "../cart/use-realm-cart";
import { useVeilBoss } from "../use-veil-boss";
import { useRealmCardFacts } from "./use-realm-facts";
import { baneOn } from "../day/bane-on";
import { useBoonsToday } from "../day/boon-face";
import { useDockArmies } from "../hud/dock-armies";
import { type HudSurface, usePhoneMenuProps } from "../hud/frontier-nav";
import { useStoreReadings } from "../hud/frontier-strip";
import { pickStores } from "../hud/header-stores";
import { useGloryHeld } from "../log/day-gains";
import type { HudNavForm } from "../hud/hud-places";
import type { MapLayer, MapLayers } from "../hud/map-layers";
import { type CardStore, isCardStore, useStoreCard } from "../production/frontier-store-card";
import { STORE_KINDS, type StoreKind } from "../stores";
import { tokenRow } from "./army-slots";
import { bossBar, powerBadge } from "./boss-marks";
import type { FrameView } from "./frame-screen";
import { useLandings } from "./landings";
import { layerMenu, placeButtons, placeSwitch, tabBar } from "./places";
import { realmCardView } from "./realm-card-view";
import { realmCard, realmCardInside, realmStrip, stockBlock, stockCells } from "./realm-card";
import { storeCard } from "./store-card";
import { dayMedallion, dayPill, fragmentsChip, menuButton, phoneStock, questOrb, questPill } from "./top-bar";
import { FrameMinimap } from "./frame-minimap";
import { finishedPill } from "./game-finished";
import { useGameFinishedView } from "./use-game-finished-view";
import { useArmySlots, useRolledStamina } from "./use-army-views";
import { useBoonMarks } from "./use-boon-marks";
import { useDayView } from "./use-day-view";
import { useFrame, useFrameForm, useFrameLook } from "./use-frame";
import { useMenuView } from "./use-menu-view";
import { gloryView, usePlaceViews } from "./use-place-views";
import { useQuestView } from "./use-quest-view";
import { storeFigure, useRolledStores } from "./use-store-figures";
import { placeLines, useSwitchView } from "./use-switch-view";
import { useTrayView } from "./use-tray-view";
import { useViewerView, useVisitView } from "./use-watching";
import { viewerChip, viewerPanel, type ViewerView, visitFoot, watchedChip } from "./watching";

const BAR_STORES = ["essence", "labor", "wheat"] as const satisfies readonly StoreKind[];

const VEIL: MapLayer = 1;

interface FrontierFrameProps {
  rules: ExpeditionRules;
  shown: NativeRows["Structure"] | null;
  own: NativeRows["Structure"] | null;
  surface: HudSurface | null;
  openSurface: (surface: HudSurface | null) => void;
  layers: MapLayers | null;
  goRealm: () => void;
  goSurface: () => void;
  openArmy: ((explorerId: number) => void) | undefined;
  pickArmy: ((explorerId: number) => void) | undefined;
  chatUnread: number;
  home: NativeRows["Structure"] | null;
  spectating: boolean;
  viewing: boolean;
}

const usePlayerRoll = (): FigureRoll => useState(() => new FigureRoll(wantsLessMotion))[0];

const navFormOf = (form: FrameView["form"]): HudNavForm => (form === "sideways" ? "phone" : form);

export const FrontierFrame = (props: FrontierFrameProps) =>
  props.viewing ? <WatchedFrame {...props} /> : <DrawnFrame {...props} viewer={null} />;

const WatchedFrame = (props: FrontierFrameProps) => {
  const desktop = useFrameForm() === "desktop";
  const rank = useSeasonRank();
  const viewer = useViewerView(desktop ? { rank, open: () => props.openSurface("season") } : null);
  return <DrawnFrame {...props} viewer={viewer} />;
};

const DrawnFrame = (props: FrontierFrameProps & { viewer: ViewerView | null }) => {
  const { rules, shown, own, surface, openSurface, layers, chatUnread, viewer } = props;
  const { isMapView } = useQuery();
  const realm = useRealmCardFacts(shown, own, isMapView);
  const fragments = useFragmentsHeld();
  const glory = useGloryHeld(useFrontierRealm());
  const researchReady = useResearchReady(own);
  const feedUnread = useUnreadImportantCount(surface === "feed");
  const remind = useAlertsReminder();
  const coveredByWeb = useOpenFrames().length > 0;
  const form = useFrameForm();
  const desktop = form === "desktop";
  const look = useFrameLook("frontier", form);
  const roll = usePlayerRoll();
  const close = () => openSurface(null);
  const toggle = (target: HudSurface) => () => openSurface(surface === target ? null : target);

  const day = useDayView(rules, surface === "today", toggle("today"));
  const finished = useGameFinishedView();
  const quest = useQuestView(own, look);
  const boons = useBoonMarks(useBoonsToday(own), rules, look, desktop ? 32 : 46);
  const sealed = useSealHolder(shown?.owner);
  const gloryTier = useGloryTier(shown?.owner);
  const achievements = useGloryStanding(own) !== null;
  const cart = useRealmCart(own);
  const boss = useVeilBoss(own);
  const bossStands = boss && !boss.beaten && isMapView && layers?.shown === VEIL ? boss : null;
  const power = boss?.beaten && isMapView ? boss : null;
  const shop = own ? () => openSurface("shop") : undefined;

  const stores = useStoreReadings(shown, rules, STORE_KINDS);
  useRolledStores(stores, roll);
  const shownBoons = useBoonsToday(shown);
  const landingOn = useLandings(roll);
  const storeMarks = { cut: baneOn(shownBoons, "Worker"), landingOn };
  const staminaCut = baneOn(shownBoons, "Traveller");
  const [openStore, setOpenStore] = useState<CardStore | null>(null);
  const storeFacts = useStoreCard(rules, own, openStore, () => setOpenStore(null));
  const realmFacts = shown &&
    realm &&
    (desktop || surface === "realm") && {
      ...realm,
      ownCard: desktop ? { open: surface === "realm", press: toggle("realm") } : undefined,
      sealed,
      gloryTier,
      stores,
      fragments: own ? fragments : null,
      openStore: openStore ?? undefined,
      onStore: own
        ? (kind: StoreKind) => {
            if (isCardStore(kind)) setOpenStore(openStore === kind ? null : kind);
          }
        : undefined,
      onShop: shop,
    };

  const armies = useDockArmies(shown);
  useRolledStamina(armies, roll);
  const slots = useArmySlots(shown, armies, desktop ? props.openArmy : props.pickArmy, staminaCut);
  const tray = useTrayView(!desktop && isMapView, armies, props.openArmy, staminaCut);

  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const placePicked = useUIStore(
    (state) => state.entityActions.selectedEntityId !== null || state.selectedHex !== null,
  );
  const armyPicked = desktop ? armies.some(({ explorerId }) => explorerId === selectedId) : tray !== null;
  const picked = armyPicked ? "army" : placePicked ? "place" : "nothing";

  const openSeason = () => openSurface("season");
  const visit = useVisitView(props.home, shown);
  const switchViews = useSwitchView({
    isMapView,
    canOpenRealm: shown !== null,
    layers,
    onGoRealm: props.goRealm,
    onGoSurface: props.goSurface,
    onSwitch: close,
    realmIcon: realm ? homeIcon(realm.painting ?? realm.kind, realm.level) : "realm",
    lines: own ? placeLines(armies) : undefined,
    surfaceOpen: surface !== null,
  });
  const places = usePlaceViews({
    form: navFormOf(form),
    surface,
    openSurface,
    researchReady: own ? researchReady : undefined,
    feedUnread,
    chatUnread,
    shop: own !== null,
    achievements,
    remind,
  });
  const menu = useMenuView({
    form: navFormOf(form),
    openSurface,
    feedUnread,
    shop: own !== null,
    achievements,
    remind,
  });
  const menuPress = usePhoneMenuProps({ surface, onSurface: openSurface, feedUnread, remind });

  useFrame(
    look,
    (rolling) => {
      const kit = kitOf(look);
      const boonMarks = boons.map((boon) => kit.mark(boon));
      const realmView = realmFacts && realmCardView(realmFacts, look, rolling, storeMarks);
      const visitors = [
        cart && cartChip(day.clock.secondsLeft, surface === "cart", toggle("cart"), look),
        visit && props.spectating && watchedChip(look, visit.player, openSeason),
        viewer && viewerChip(look, viewer),
      ].filter((node): node is UiBox => Boolean(node));
      return {
        form,
        coveredByWeb,
        picked,
        groups: {
          stock: desktop
            ? realmView
              ? () => stockBlock(look, stockCells(realmView), realmView.ownCard!)
              : null
            : ({ width }) =>
                phoneStock(
                  look,
                  {
                    realmName: realm?.name ?? null,
                    sealed,
                    realmOpen: surface === "realm",
                    openRealm: shown ? toggle("realm") : undefined,
                    stores: pickStores(stores, BAR_STORES).map((store) => storeFigure(store, rolling, storeMarks)),
                  },
                  width,
                ),
          fragments: shop
            ? ({ width }) => fragmentsChip(look, { held: fragments, open: surface === "shop", press: shop }, width)
            : null,
          clock: ({ brief }) => {
            if (finished && !desktop) return finishedPill(look, finished);
            if (!desktop) return dayMedallion(look, day);
            return [
              placeSwitch(look, switchViews.switcher, brief.named),
              finished ? finishedPill(look, finished) : dayPill(look, day, brief.dayRing),
            ];
          },
          menu: () => menuButton(look, { open: menuPress.open, dot: menuPress.dot, press: menuPress.onOpen }),
          realm: realmView ? () => realmStrip(look, realmView) : null,
          boons: boonMarks.length > 0 ? () => boonMarks : null,
          quest: quest ? ({ brief }) => (desktop ? questPill(look, quest, brief.quest) : questOrb(look, quest)) : null,
          visitors: visitors.length > 0 ? () => visitors : null,
          places: desktop
            ? () => placeButtons(look, places, gloryView(glory))
            : ({ width, upright }) => tabBar(look, { places, switcher: switchViews.switcher }, { width, upright }),
          boss: bossStands && (({ width }) => bossBar(bossStands, look, width)),
          watching: viewer?.panel ? () => viewerPanel(look, viewer.panel!) : null,
          armies: slots ? ({ width }) => tokenRow(look, slots.slots(rolling), width) : null,
          tray: tray ? ({ width, room }) => tray(look, rolling, width, room) : null,
          power: power ? () => powerBadge(power, day.clock, look) : null,
          visit: visit ? () => visitFoot(look, visit, !desktop) : null,
          realmCard:
            realmView && surface === "realm"
              ? ({ width }) =>
                  realmCard(
                    look,
                    {
                      ...realmView,
                      ownCard: undefined,
                      close,
                      storeCard: storeFacts
                        ? storeCard(look, { ...storeFacts, cut: storeMarks.cut }, realmCardInside(look, width))
                        : undefined,
                    },
                    width,
                  )
              : null,
        },
        menuPage: surface === "menu" ? (width, height) => menu(look, width, height) : null,
        layers: switchViews.layers && {
          middle: switchViews.layers.middle,
          draw: (width) => layerMenu(look, switchViews.layers!.entries, width, switchViews.close),
        },
      };
    },
    roll,
  );
  return desktop && isMapView ? <FrameMinimap /> : null;
};
