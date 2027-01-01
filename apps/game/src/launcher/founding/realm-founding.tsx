import { canonicalRealm } from "@bibliothecadao/eternum";
import { type GameRef, settledRealmBonus } from "@bibliothecadao/eternum/game-client";
import { useCosmeticStanding } from "@/shell/cosmetics/cosmetic-facts";
import { wornWardrobeFamily } from "@/three/cosmetics/realm-skins";
import { useBuiltPlace } from "../standing";
import { useSoldiers } from "../skins/use-own-look";
import { castlePicture, soldierSkins } from "../skins/use-skins-view";
import { RealmLevels, aspectName, type AspectId, catalogOrder } from "@bibliothecadao/types";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { changesKeptAspect, pickedAspectIn } from "@/play/navigation/play-route";
import { isRealmNumber } from "@/services/realm-entry";
import type { DirectoryGame } from "@/shell/herald";
import { useOrderIntent } from "@/shell/play/order-intent";
import { linkWalletHref } from "@/shell/profile/settings-route";
import { returnPathOf } from "@/shell/return-path";
import { questBonusOf } from "@/shell/season";
import { useJoinedShare } from "@/shell/share/own-shares";
import { words } from "@/ui/design-system/kit/words";
import { aspectOffer, aspectOfOrder, preselectedAspect } from "@/ui/features/game-entry/aspect-offer";
import { isRealmElsewhere, seasonSide, sideAspect } from "@/ui/features/game-entry/season-side";

import { OrderWindow } from "../aspects/order-window";
import { useGateAsks } from "../gate/match-gate";
import { PlacePage } from "../place-page";
import type { PlaceFailure } from "../place-failure";
import { usePurse } from "../use-purse";
import { usePlaceDoors } from "../use-place-doors";
import type { FoundingFacts, FoundingMode } from "./founding-screen";
import { FoundingContext } from "./founding-view";
import { heldHome, type HeldHome, useHeldHomes } from "./held-homes";
import { HomesWindow } from "./homes-window";
import { SideWindow } from "./side-window";

export interface FoundingChoice {
  realmId: number | null;
  order: number | null;
  devRealm: number | null;
}

const FOUNDING_PLACE = "founding";

interface RealmFoundingProps {
  game: GameRef;
  entry: Pick<DirectoryGame, "mode" | "aspect_members" | "dev_mode_on" | "quest_bonus_percent">;
  asking: boolean;
  founding: boolean;
  takenRealmIds: readonly number[];
  registeredRealmId: number | null;
  refusal: string | null;
  onPick: () => void;
  onFound: (choice: FoundingChoice) => void;
}

const devRealmLine = (value: string): string => {
  if (!isRealmNumber(value)) return words.invalidRealmNumber;
  const { name, order, resources } = canonicalRealm(Number(value));
  return `${name} · ${catalogOrder(order).fullOrderName} · ${resources.join(", ")}`;
};

const useSeasonSide = (game: GameRef, choosesAspect: boolean, search: string) => {
  const joined = useJoinedShare();
  const { intent } = useOrderIntent();
  const offered = choosesAspect && joined.status === "ready" ? aspectOffer(joined.joined, game) : null;
  const keptOrder = choosesAspect ? (intent.data?.order ?? null) : null;
  const picked = choosesAspect && (keptOrder === null || changesKeptAspect(search)) ? pickedAspectIn(search) : null;
  const failures: (PlaceFailure | null)[] = [
    joined.status === "failed" ? { line: words.aspectStep.inviteUnread, retry: joined.retry } : null,
    intent.isError ? { line: words.aspectStep.keptUnread, retry: () => void intent.refetch() } : null,
  ];
  return {
    offered,
    keptOrder,
    picked,
    side: seasonSide(picked, keptOrder, offered),
    inviteRead: !choosesAspect || joined.status === "ready",
    known: !choosesAspect || (joined.status !== "loading" && intent.isSuccess),
    failure: choosesAspect ? (failures.find((failure) => failure !== null) ?? null) : null,
  };
};

export const RealmFounding = (props: RealmFoundingProps) => {
  const { game, entry, asking, founding, takenRealmIds, registeredRealmId, refusal, onPick, onFound } = props;
  const navigate = useNavigate();
  const ways = usePlaceDoors();
  const location = useLocation();
  const here = returnPathOf(location);
  const purse = usePurse();
  const cosmetics = useCosmeticStanding()?.facts;
  const stands = useGateAsks(asking);
  const [picked, setPicked] = useState<number | null>(null);
  const [answer, setAnswer] = useState<FoundingMode | null>(null);
  const [aspect, setAspect] = useState<AspectId | null>(null);
  const [order, setOrder] = useState<number | null>(null);
  const [ordersOf, setOrdersOf] = useState<{ aspect: AspectId; picked: number | null } | null>(null);
  const [listing, setListing] = useState(false);
  const [devRealm, setDevRealm] = useState("1");

  const isFrontier = entry.mode === "frontier";
  const choosesAspect = isFrontier && entry.aspect_members != null;
  const { homes, chosen, linked, ready, failedOnce, reread } = useHeldHomes(takenRealmIds, picked);
  const {
    offered,
    keptOrder,
    picked: pickedAspect,
    side,
    inviteRead,
    known,
    failure,
  } = useSeasonSide(game, choosesAspect, location.search);

  const place = useBuiltPlace(FOUNDING_PLACE);
  useSoldiers(place, cosmetics && soldierSkins(cosmetics, null));
  if (!stands) return null;

  const registered =
    registeredRealmId === null
      ? null
      : (homes.find(({ realmId }) => realmId === registeredRealmId) ??
        heldHome({ realmId: registeredRealmId, map: null }));
  const home: HeldHome | null = !isFrontier || answer === "free" ? registered : (registered ?? chosen);
  const homesKnown = !isFrontier || registered !== null || answer === "free" || ready;
  const asksAspect = choosesAspect && homesKnown && home === null;
  const members = entry.aspect_members;
  const keptAspect = keptOrder === null ? null : aspectOfOrder(keptOrder);
  const chosenAspect =
    aspect ??
    (known ? preselectedAspect(pickedAspect ?? keptAspect, offered, members ? (id) => members[id] ?? 0 : null) : null);
  const chosenOrder = order ?? (keptAspect !== null && chosenAspect === keptAspect ? keptOrder : null);
  const asksSide =
    choosesAspect && registered === null && answer === null && isRealmElsewhere(side, home?.order ?? null);
  const bonuses = questBonusOf(entry);
  const hasTabs = choosesAspect && registered === null && (chosen !== null || failedOnce) && !founding;
  const preview = hasTabs ? chosen : home;
  const offersFree = asksAspect || hasTabs;
  const homeBonus = preview && bonuses ? settledRealmBonus(bonuses, preview.realmId) : 0;
  const devNumber = entry.mode === "eternum" && entry.dev_mode_on ? devRealm : null;

  const choose = (mode: FoundingMode, joins: AspectId | null = null) => {
    onPick();
    setAnswer(mode);
    setAspect(joins);
    setOrder(null);
  };
  const askOrder = (asked: AspectId) =>
    setOrdersOf({ aspect: asked, picked: asked === chosenAspect ? chosenOrder : null });
  const found = (founded: number | null) =>
    onFound({
      realmId: registered ? null : (home?.realmId ?? null),
      order: founded,
      devRealm: devNumber === null ? null : Number(devNumber),
    });
  const playAsOrder = () => {
    if (ordersOf?.picked == null) return;
    onPick();
    setAspect(ordersOf.aspect);
    setOrder(ordersOf.picked);
    setOrdersOf(null);
    found(ordersOf.picked);
  };
  const create = () => {
    if (!asksAspect) return found(null);
    if (chosenOrder !== null) return found(chosenOrder);
    if (chosenAspect !== null) askOrder(chosenAspect);
  };
  const sideUnread = !inviteRead && registered === null && home !== null;
  const isRefusedNumber = devNumber !== null && !isRealmNumber(devNumber);
  const homesFailure = !homesKnown && reread ? { line: words.heldRealmsUnreadable, retry: reread } : null;
  const canCreate = !founding && homesKnown && known && !sideUnread && !isRefusedNumber;
  const waitsForThePlayer = !founding && !canCreate && (isRefusedNumber || failure !== null);

  const noteOf = (): string => {
    if (founding) return words.homeStep.founding;
    if (!homesKnown) return words.homeStep.loading;
    if (home) return home.name;
    if (!asksAspect) return words.launcherFounding.freeRealm;
    return chosenOrder === null ? words.preseason.orderTitle : catalogOrder(chosenOrder).fullOrderName;
  };
  const lineOf = (): string | null => {
    if (!offersFree) return null;
    if (!hasTabs && answer !== "free") return words.aspectStep.line;
    if (failedOnce) return words.homeStep.freeIsFinal.unread;
    if (!chosen) return bonuses?.full ? words.homeStep.playFreeNote(bonuses.full) : words.aspectStep.line;
    return chosen.wonder ? words.homeStep.freeIsFinal.wonder : words.homeStep.freeIsFinal.realm;
  };

  const previewAspect = preview && choosesAspect ? aspectOfOrder(preview.order) : chosenAspect;
  const castle = cosmetics && wornWardrobeFamily({ ...cosmetics, aspect: previewAspect, hasWonder: !!preview?.wonder });
  const facts: FoundingFacts = {
    purse,
    ways,
    mode: hasTabs ? { chosen: answer === "free" ? "free" : "realm", choose } : null,
    home: preview && {
      name: preview.name,
      line: choosesAspect
        ? `${catalogOrder(preview.order).orderName} · ${aspectName(aspectOfOrder(preview.order))}`
        : registered
          ? words.homeStep.registered
          : words.homeStep.realm(preview.realmId),
      wonder: preview.wonder,
      bonus: homeBonus > 0 ? words.homeStep.questBonus(homeBonus) : null,
      map: preview.map ?? (castle && isFrontier ? castlePicture(castle, previewAspect, RealmLevels.Settlement) : null),
      change: registered === null && homes.length > 1 && !founding ? () => setListing(true) : null,
    },
    aspects: offersFree ? { chosen: chosenAspect, offered, choose: founding || !known ? null : askOrder } : null,
    line: lineOf(),
    linkWallet: isFrontier && ready && !linked && registered === null ? () => navigate(linkWalletHref(here)) : null,
    failure: homesFailure ?? failure,
    refusal,
    realmNumber: devNumber === null ? null : { value: devNumber, type: setDevRealm, line: devRealmLine(devNumber) },
    create: homesFailure ? null : { note: noteOf(), press: canCreate ? create : null, disabled: waitsForThePlayer },
  };

  return (
    <FoundingContext.Provider value={facts}>
      <PlacePage name={FOUNDING_PLACE} />
      {asksSide && home && (
        <SideWindow
          side={side}
          realmId={home.realmId}
          onPlayRealm={() => setAnswer("realm")}
          onJoinFree={() => choose("free", sideAspect(side))}
        />
      )}
      {listing && (
        <HomesWindow
          homes={homes}
          chosen={home?.realmId ?? null}
          onPick={(realmId) => {
            onPick();
            setPicked(realmId);
            setListing(false);
          }}
          onClose={() => setListing(false)}
        />
      )}
      {ordersOf && (
        <OrderWindow
          {...ordersOf}
          pick={(next) => setOrdersOf({ ...ordersOf, picked: next })}
          confirm={playAsOrder}
          close={() => setOrdersOf(null)}
        />
      )}
    </FoundingContext.Provider>
  );
};
