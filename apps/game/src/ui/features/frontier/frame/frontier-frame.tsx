import { useIsOwnFightShown } from "@/hooks/use-as-before-the-blow";
import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import { useAlertsReminder } from "@/shell/profile/alerts-ask";
import { useUnreadImportantCount } from "@/ui/features/event-feed/quick-feed";
import { useQuery } from "@/hooks/helpers/use-query";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useSealHolder } from "@/hooks/use-seal-holder";
import { FigureRoll } from "@/three/ui/figure-roll";
import { column, type UiBox } from "@/three/ui/ui-node";
import { afterFrameIsDrawn } from "@/utils/frame-or-timeout";
import { homeIcon } from "@/ui/design-system/home-icons";
import { useIsSheetOpen, useOpenFrames } from "@/ui/design-system/kit/open-frames";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";

import { useArmyRefill } from "../army/army-refill";
import { useWayDownView } from "../army/army-way-down";
import { closeDeployOrder } from "../hud/one-panel";
import { useSeasonRank } from "../board/season-board";
import { useResearchReady } from "../research/research-facts";
import { useFragmentsHeld } from "../value/fragments";
import { newStepsOf, useSeenLines } from "../achievements/new-steps";
import { useGloryStanding } from "../achievements/use-glory-standing";
import { cartChip } from "../cart/cart-screen";
import { useRealmCart } from "../cart/use-realm-cart";
import { useVeilBoss } from "../use-veil-boss";
import { useRealmCardFacts } from "./use-realm-facts";
import { baneOn } from "../day/bane-on";
import { useBoonsToday } from "../day/boon-face";
import { dayElapsedShare } from "../hud/day-clock";
import { useDockArmies } from "../hud/dock-armies";
import type { HudSurface } from "../hud/frontier-nav";
import { useStoreReadings } from "../hud/frontier-strip";
import { pickStores } from "../hud/header-stores";
import type { HudNavForm } from "../hud/hud-places";
import type { MapLayer, MapLayers } from "../hud/map-layers";
import { type CardStore, isCardStore, useStoreCard } from "../production/frontier-store-card";
import { STORE_KINDS, type StoreKind } from "../stores";
import { useVictoryBurstPlaying } from "../sites/victory-burst";
import { armiesAtTheFoot, armyShields, backFromArmies, shieldsRise } from "./army-slots";
import { armiesDoor } from "./armies-door";
import { bossBar, powerBadge } from "./boss-marks";
import type { FrameView } from "./frame-screen";
import { footBar, layerMenu, placeDoors, placePlate, placeShown } from "./places";
import { realmCardView } from "./realm-card-view";
import { realmCard, realmCardInside, realmPlate } from "./realm-card";
import { storeCard } from "./store-card";
import { dayPlate, phoneStock } from "./top-bar";
import { FrameMinimap } from "./frame-minimap";
import { finishedPill } from "./game-finished";
import { useGameFinishedView } from "./use-game-finished-view";
import { stagedArmies, useArmiesBeforeBlow, useArmySlots, useRolledStamina } from "./use-army-views";
import { dayStand } from "./day-stand";
import { useDayView } from "./use-day-view";
import { useFrame, useFrameForm, useFrameLook } from "./use-frame";
import { useMenuView } from "./use-menu-view";
import { usePlaceViews } from "./use-place-views";
import { useQuestView } from "./use-quest-view";
import { storeFigure, useRolledStores } from "./use-store-figures";
import { placeLines, useSwitchView } from "./use-switch-view";
import { useTrayView } from "./use-tray-view";
import { useViewerView, useVisitView } from "./use-watching";
import { useLessonRests } from "./use-lesson-rests";
import { viewerChip, viewerPanel, type ViewerView, visitFoot } from "./watching";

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
  viewing: boolean;
}

const usePlayerRoll = (): FigureRoll => useState(() => new FigureRoll(wantsLessMotion))[0];

const navFormOf = (form: FrameView["form"]): HudNavForm => (form === "sideways" ? "phone" : form);

const isPicked = (explorerId: number): boolean => useUIStore.getState().entityActions.selectedEntityId === explorerId;

const openOncePickIsDrawn = async (explorerId: number, openArmy: (explorerId: number) => void): Promise<void> => {
  await afterFrameIsDrawn();
  if (isPicked(explorerId)) openArmy(explorerId);
};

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
  const realm = useRealmCardFacts(shown, own);
  const fragments = useFragmentsHeld();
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
  const boons = useBoonsToday(own);
  const sealed = useSealHolder(shown?.owner);
  const glory = useGloryStanding(own);
  const seenLines = useSeenLines();
  const newSteps = glory ? newStepsOf(glory, seenLines).length : 0;
  const cart = useRealmCart(own);
  const boss = useVeilBoss(own);
  const bossStands = boss && !boss.beaten && isMapView && layers?.shown === VEIL ? boss : null;
  const power = boss?.beaten && isMapView ? boss : null;
  const shop = own ? () => openSurface("shop") : undefined;

  const [isTipOpen, setTipOpen] = useState(false);
  const stores = useStoreReadings(shown, rules, isTipOpen, STORE_KINDS);
  useRolledStores(stores, roll);
  const shownBoons = useBoonsToday(shown);
  const storeCut = baneOn(shownBoons, "Worker");
  const [openStore, setOpenStore] = useState<CardStore | null>(null);
  const storeFacts = useStoreCard(rules, own, openStore, () => setOpenStore(null));
  const realmFacts = shown &&
    realm &&
    (desktop || surface === "realm") && {
      ...realm,
      sealed,
      stores,
      fragments: own ? fragments : null,
      openStore: storeFacts?.line.kind,
      onStore: own
        ? (kind: StoreKind) => {
            if (isCardStore(kind)) setOpenStore(openStore === kind ? null : kind);
          }
        : undefined,
      onShop: shop,
    };

  const armies = useArmiesBeforeBlow(useDockArmies(shown));
  useRolledStamina(armies, roll);
  const { openArmy, pickArmy } = props;
  const pickThenOpen =
    pickArmy &&
    ((explorerId: number) => {
      const picked = isPicked(explorerId);
      if (!picked || !openArmy) pickArmy(explorerId);
      if (picked) openArmy?.(explorerId);
      else if (desktop && openArmy) void openOncePickIsDrawn(explorerId, openArmy);
    });
  const slots = useArmySlots(shown, armies, pickThenOpen);
  const tray = useTrayView(!desktop && isMapView, armies);

  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const placePicked = useUIStore(
    (state) => state.entityActions.selectedEntityId !== null || state.selectedHex !== null,
  );
  const armyPicked = desktop && armies.some(({ explorerId }) => explorerId === selectedId);
  const foePicked = useFoeBlockStore(({ block }) => block !== null);
  const victoryPlays = useVictoryBurstPlaying();
  const fightRuns = useIsOwnFightShown();
  const lessonRests = useLessonRests(foePicked || fightRuns || victoryPlays, !armyPicked && !placePicked);
  const picked = lessonRests ? "foe" : armyPicked ? "army" : placePicked ? "place" : "nothing";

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
  });
  const places = usePlaceViews({
    desktop,
    surface,
    openSurface,
    researchReady: own ? researchReady : undefined,
    feedUnread,
    chatUnread,
    shop: own !== null,
    newSteps,
    remind,
  });
  const menu = useMenuView({
    form: navFormOf(form),
    openSurface,
    feedUnread,
    researchReady: own ? researchReady : undefined,
    shop: own !== null,
    achievements: glory !== null,
    newSteps,
    remind,
  });

  const [armiesAsked, setArmiesAsked] = useState(false);
  const pickedArmy = armies.find(({ explorerId }) => explorerId === selectedId) ?? null;
  const holdsRefill = useArmyRefill(own && pickedArmy) !== undefined;
  const isCardOpen = useIsSheetOpen() && surface !== "army";
  const wayDown = useWayDownView(own && !desktop && !isCardOpen && pickedArmy ? pickedArmy.explorerId : null);
  const isOwnArmyPicked = own !== null && isMapView && pickedArmy !== null;
  const armiesStand = !desktop && slots !== null && (armiesAsked || isOwnArmyPicked);
  const backToTheBar = () => {
    setArmiesAsked(false);
    close();
    closeDeployOrder();
    useUIStore.getState().selectOnMap(null);
  };

  useFrame(
    look,
    (rolling) => {
      const realmView = realmFacts && realmCardView(realmFacts, look, rolling, storeCut);
      const armySlots = slots && slots.slots(rolling);
      const pickedSlot = armySlots?.find((slot) => slot.kind === "army" && slot.selected && slot.pick);
      const strip =
        pickedSlot?.kind === "army" && openArmy && !tray
          ? { open: surface === "army", holdsRefill, press: surface === "army" ? close : () => openArmy(pickedSlot.id) }
          : null;
      const visitors = [
        cart && cartChip(day.clock.secondsLeft, surface === "cart", toggle("cart"), look),
        viewer && viewerChip(look, viewer),
      ].filter((node): node is UiBox => Boolean(node));
      return {
        form,
        stage: desktop
          ? {
              slots: armySlots ? stagedArmies(armySlots, armies) : [],
              aspect: realm?.aspect ?? null,
              order: shown?.metadata.order,
              dayShare: dayElapsedShare(day.clock) ?? 0,
              finished: finished !== null,
              quest: quest !== null && finished === null,
              onMap: isMapView,
            }
          : undefined,
        coveredByWeb,
        picked,
        shieldsRise: shieldsRise(armySlots || []),
        groups: {
          stock: desktop
            ? realmView
              ? ({ width }) => realmPlate(look, realmView, { open: surface === "realm", press: toggle("realm") }, width)
              : null
            : ({ width }) =>
                phoneStock(
                  look,
                  {
                    realmName: realm?.name ?? null,
                    sealed,
                    realmOpen: surface === "realm",
                    openRealm: shown ? toggle("realm") : undefined,
                    stores: pickStores(stores, BAR_STORES).map((store) => storeFigure(store, rolling, storeCut)),
                  },
                  width,
                ),
          clock: () => {
            if (!desktop) return finished ? finishedPill(look, finished) : dayPlate(look, day, quest);
            return finished
              ? column([finishedPill(look, finished)], { pad: [32, 0, 0, 0] })
              : dayStand(look, { day, boons, quest });
          },
          visitors: visitors.length > 0 ? () => visitors : null,
          switch: desktop ? () => placePlate(look, switchViews.switcher) : null,
          places: desktop
            ? () => placeDoors(look, places)
            : armiesStand
              ? null
              : ({ width, upright }) =>
                  footBar(
                    look,
                    {
                      places: armySlots ? [armiesDoor(look, armySlots, () => setArmiesAsked(true)), ...places] : places,
                      switcher: switchViews.switcher,
                    },
                    { width, upright },
                  ),
          boss: bossStands && (({ width }) => bossBar(bossStands, look, width)),
          watching: viewer?.panel ? () => viewerPanel(look, viewer.panel!) : null,
          armies: !armySlots
            ? null
            : desktop
              ? () => armyShields(look, armySlots)
              : armiesStand
                ? ({ width }) =>
                    armiesAtTheFoot(look, { slots: armySlots, strip, wayDown: tray ? null : wayDown }, width)
                : null,
          back: armiesStand
            ? () =>
                backFromArmies(look, placeShown(switchViews.switcher), {
                  press: backToTheBar,
                  overAFigure: surface === "army",
                })
            : null,
          tray: tray ? ({ width }) => tray(look, width) : null,
          power: power ? () => powerBadge(power, day.clock.secondsLeft, look) : null,
          visit: visit ? () => visitFoot(look, visit, !desktop) : null,
          realmCard:
            realmView && surface === "realm"
              ? ({ width, room }) =>
                  realmCard(
                    look,
                    {
                      ...realmView,
                      close,
                      storeCard: storeFacts
                        ? storeCard(look, { ...storeFacts, cut: storeCut }, realmCardInside(look, width))
                        : undefined,
                    },
                    width,
                    room,
                  )
              : null,
          menu: surface === "menu" ? ({ width, room }) => menu(look, width, room) : null,
        },
        layers: switchViews.layers && {
          middle: switchViews.layers.middle,
          draw: (width) => layerMenu(look, switchViews.layers!.entries, width, switchViews.close),
        },
      };
    },
    roll,
    setTipOpen,
  );
  return desktop && isMapView ? <FrameMinimap layer={layers?.shown ?? 0} rules={rules} /> : null;
};
