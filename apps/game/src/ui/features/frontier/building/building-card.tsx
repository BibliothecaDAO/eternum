import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudButton, HudPrice, HudRanked, HudSheet, HudTier, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { type Price } from "@/ui/design-system/kit/price-faces";
import { realmShortfall } from "@/ui/design-system/kit/reasons";
import type { Fix, Refusal } from "@/ui/design-system/kit/refusal";
import { words, type Rank, type RankedWords, type TroopFigures } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { DestroyBuildingButton } from "@/ui/features/world/components/bottom-right-panel/destroy-building-button";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { isOathResearch, researchRowOf } from "@bibliothecadao/eternum";
import { safeInteger, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { type ReactNode, useState } from "react";

import { buildingIcon, buildingName } from "../build/building-names";
import { buildingsMake, standingBuildings } from "../production/store-makers";
import { FRONTIER_STORES, madeStore } from "../stores";
import { BaneFigure, BaneLine } from "../day/bane-mark";
import { RefusedVerb } from "../refused-verb";
import { formatRate, type TroopType } from "@bibliothecadao/types";
import { troopFigures } from "../deploy/troop-figures";
import { useResearchActions } from "../research/research-actions";
import { useResearchTree } from "../research/research-facts";
import { firstMissing, type Need, needLine, researchVerb, type TreeNode } from "../research/research-tree";
import type { TappedBuilding } from "../research/selected-building";
import { TroopTraitCard, troopForBuilding } from "../troops/troop-traits-card";
import { CompareRows } from "./compare-rows";
import { realmPerHour } from "../hud/army-order";
import { playSound } from "@/audio/sound-cues";

/** What a building's card shows it makes: all of its type together; its research shows as the card's gems. */
export type CardMakes = { icon: IconMeaning; rate: string };

/**
 * A building tapped on the realm's board, as its own card (owner, 26 October: "when i click a building I should have the
 * same view as the castle"): what all of its type make now and its research's tier. A player's own building adds its
 * next tier, Research with its price, and Delete; its research opens on the Research page from a need on another node
 * (the Barracks' gate). A viewer reads what the building is and does, and nothing the viewer would pay or order.
 */
export const BuildingCard = ({
  realm,
  building,
  onResearchPage,
  onClose,
}: {
  realm: NativeRows["Structure"];
  building: TappedBuilding;
  onResearchPage: (node: string) => void;
  onClose: () => void;
}) => {
  const { setup } = useGame();
  const tick = useCurrentDefaultTick();
  useNativeRevision(["Building", "RealmKnowledge"]);
  const ordersAllowed = useUIStore(canIssueOrders);
  const tree = useResearchTree(realm);
  const actions = useResearchActions(realm, onResearchPage);
  const demolish = useDemolish(realm, building);
  const row = researchRowOf(building.category);
  const node = tree?.nodes.find((each) => each.row === row);
  const orders: BuildingOrders = {
    sending: node !== undefined && actions.sending(node),
    fix: (need) => (node && tree ? actions.fixFor(need, node, tree.nodes) : undefined),
    perHour: (kind) => realmPerHour(setup.store, safeInteger(realm.entity_id), FRONTIER_STORES[kind].resource, tick),
    onResearch: () => node && actions.research(node),
    demolish: (
      <DestroyBuildingButton
        key={`${building.innerCol}:${building.innerRow}`}
        busy={demolish.busy}
        onDestroy={demolish.run}
      />
    ),
  };
  const troopCategory = troopForBuilding(building.category);
  const troop = troopCategory
    ? { category: troopCategory, figures: troopFigures(setup.store, realm.game_id) }
    : undefined;
  return (
    <BuildingCardView
      name={buildingName(building.category)}
      icon={buildingIcon(building.category)}
      standing={standingBuildings(setup.store, safeInteger(realm.entity_id), building.category)}
      makes={cardMakes(buildingsMake(setup.store, realm, building.category, tick))}
      troop={troop}
      node={node}
      orders={ordersAllowed ? orders : undefined}
      onClose={onClose}
    />
  );
};

/** Delete for the tapped building: the game refunds part of its cost; a refusal becomes a toast. */
const useDemolish = (realm: NativeRows["Structure"], building: TappedBuilding) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await requireActiveGameClient().actions.destroyBuilding({
        structureId: safeInteger(realm.entity_id),
        hex: { col: building.innerCol, row: building.innerRow },
      });
      playSound("building.destroy.wooden");
    } catch (error) {
      toast.failed(error, words.buildingFigures.deleteFailed);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
};

/** What all of the type make, as the card says it: one rate. */
const cardMakes = (makes: ReturnType<typeof buildingsMake>): CardMakes | undefined =>
  makes && { icon: FRONTIER_STORES[madeStore(makes.resource)].icon, rate: formatRate(makes.perSecond) };

/** What a player's own building's card orders: its next tier's Research (or what it needs, with the fix) and Delete. */
type BuildingOrders = {
  sending: boolean;
  fix: (need: Need) => Fix | undefined;
  perHour: (kind: PriceNeed["kind"]) => number | undefined;
  onResearch: () => unknown;
  demolish: ReactNode;
};

export const BuildingCardView = ({
  name,
  icon,
  standing,
  makes,
  troop,
  node,
  orders,
  onClose,
}: {
  name: string;
  icon: IconMeaning;
  standing: number;
  makes: CardMakes | undefined;
  troop?: { category: TroopType; figures: TroopFigures };
  /** The building's research row; undefined while the realm's research is unknown. */
  node: TreeNode | undefined;
  /** Undefined for a viewer: the card then reads the building as it stands. */
  orders?: BuildingOrders;
  onClose: () => void;
}) => {
  const next = orders && node && node.state !== "done" ? node : undefined;
  return (
    <HudSheet label={name} onClose={onClose}>
      <div data-building-card className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          {/* The type's tier as a badge on its painting's corner (owner, 27 October: "the III as a badge to the barracks
              icon would work better"). */}
          <span data-badged className="relative shrink-0">
            <Icon name={icon} size={56} />
            {node && !isOathResearch(node.row) && (
              <span className="absolute -bottom-1 -right-1">
                <HudTier tier={tierOf(node.tier)} />
              </span>
            )}
          </span>
          {node?.job ? (
            <span className="min-w-0 flex-1 text-hud-strong text-hud-gold">{node.job}</span>
          ) : (
            <span className="min-w-0 flex-1 text-hud-strong text-hud-ink">
              {words.buildingFigures.standing(standing)}
            </span>
          )}
          {makes && (
            <span className="flex items-center gap-1.5 text-hud-title tabular-nums text-hud-ink">
              <Icon name={makes.icon} size={28} />
              <BaneFigure figure="production" pill>
                {makes.rate}
              </BaneFigure>
            </span>
          )}
          {orders?.demolish}
        </div>
        {makes && <BaneLine figure="production" />}
        {troop && <TroopTraitCard category={troop.category} figures={troop.figures} />}
        {node && (
          <CompareRows
            now={isOathResearch(node.row) ? <HudRanked words={node.gives.now} /> : <HudTier tier={tierOf(node.tier)} />}
            next={
              next?.nextTier ? (
                isOathResearch(node.row) ? (
                  <HudRanked words={next.gives.next!} />
                ) : (
                  <HudTier tier={next.nextTier} />
                )
              ) : undefined
            }
            rows={node.figures.map((figure) => ({
              icon: figure.icon,
              word: figure.name,
              line: figure.line,
              now: figure.now,
              next: orders && figure.next,
              grows: orders !== undefined,
            }))}
          />
        )}
        {next && orders && (
          <ResearchFoot
            node={next}
            verb={researchVerb(next.row)}
            sending={orders.sending}
            fix={orders.fix}
            perHour={orders.perHour}
            onResearch={() => orders.onResearch()}
          />
        )}
      </div>
    </HudSheet>
  );
};

/** A row's research rank, from untrained 0 through Legendary V. */
const tierOf = (tier: number) => Math.min(5, tier) as Rank;

/** The next tier's Research in the card's foot, with its price; or, while it cannot run, why, with the fix. */
const ResearchFoot = ({
  node,
  verb,
  sending,
  fix,
  perHour,
  onResearch,
}: {
  node: TreeNode;
  verb: RankedWords | string;
  sending: boolean;
  fix: (need: Need) => Fix | undefined;
  perHour: BuildingOrders["perHour"];
  onResearch: () => void;
}) => {
  const missing = firstMissing(node);
  if (missing) return <RefusedVerb word={verb} refusal={refusalOf(missing, fix(missing), perHour)} />;
  const prices: Price[] = node.needs.filter(isPrice).map((need) => ({ of: need.kind, amount: need.need }));
  return (
    <HudWindowFoot note={<HudPrice prices={prices} />}>
      <HudButton kind="primary" busy={sending ? words.researching : undefined} onClick={onResearch}>
        <HudRanked words={verb} />
      </HudButton>
    </HudWindowFoot>
  );
};

type PriceNeed = Extract<Need, { kind: "essence" | "labor" }>;

/** A need that is the next tier's price: the Essence or the labor it costs. */
const isPrice = (need: Need): need is PriceNeed => need.kind === "essence" || need.kind === "labor";

const refusalOf = (need: Need, fix: Fix | undefined, perHour: BuildingOrders["perHour"]): Refusal => ({
  reason: isPrice(need)
    ? realmShortfall(need.kind, Math.floor(need.have), need.need, perHour(need.kind))
    : { kind: "failed", line: needLine(need) },
  fix,
});
