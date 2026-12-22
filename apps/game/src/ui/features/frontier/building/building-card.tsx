import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { Icon, type IconMeaning } from "@/ui/design-system/icon";
import { HudButton, HudPrice, HudSheet, HudWindowFoot } from "@/ui/design-system/kit/hud-elements";
import { type Price } from "@/ui/design-system/kit/price-faces";
import { realmShortfall } from "@/ui/design-system/kit/reasons";
import type { Fix, Refusal } from "@/ui/design-system/kit/refusal";
import { words, type TroopFigures } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { DestroyBuildingButton } from "@/ui/features/world/components/bottom-right-panel/destroy-building-button";
import { requireActiveGameClient } from "@/sync/active-game-client";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { outputResearchOf } from "@bibliothecadao/eternum";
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
import { firstMissing, type Need, needLine, type TreeNode } from "../research/research-tree";
import type { TappedBuilding } from "../research/selected-building";
import { TroopTraitCard, troopForBuilding } from "../troops/troop-traits-card";
import { CompareRows } from "./compare-rows";
import { realmPerHour } from "../hud/army-order";
import { playSound } from "@/audio/sound-cues";

/** What a building's card shows it makes: all of its type together; its research shows as the card's gems. */
export type CardMakes = { icon: IconMeaning; rate: string };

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
  useNativeRevision(["Building", "RealmResearch"]);
  const ordersAllowed = useUIStore(canIssueOrders);
  const tree = useResearchTree(realm);
  const actions = useResearchActions(realm, onResearchPage);
  const demolish = useDemolish(realm, building);
  const row = outputResearchOf(building.category);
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
          <Icon name={icon} size={56} className="shrink-0" />
          <span className="min-w-0 flex-1 text-hud-strong text-hud-ink">
            {words.buildingFigures.standing(standing)}
          </span>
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
            now={words.researchTree.level(node.level)}
            next={next?.nextLevel === undefined ? undefined : words.researchTree.level(next.nextLevel)}
            rows={[
              {
                icon: node.icon,
                word: node.name,
                line: node.gives.line,
                now: node.figure.now,
                next: next && node.figure.next,
                grows: orders !== undefined,
              },
            ]}
          />
        )}
        {next && orders && (
          <ResearchFoot
            node={next}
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

const ResearchFoot = ({
  node,
  sending,
  fix,
  perHour,
  onResearch,
}: {
  node: TreeNode;
  sending: boolean;
  fix: (need: Need) => Fix | undefined;
  perHour: BuildingOrders["perHour"];
  onResearch: () => void;
}) => {
  const missing = firstMissing(node);
  if (missing)
    return <RefusedVerb word={words.researchTree.upgrade} refusal={refusalOf(missing, fix(missing), perHour)} />;
  const prices: Price[] = node.needs.filter(isPrice).map((need) => ({ of: need.kind, amount: need.need }));
  return (
    <HudWindowFoot note={<HudPrice prices={prices} />}>
      <HudButton kind="primary" busy={sending ? words.researching : undefined} onClick={onResearch}>
        {words.researchTree.upgrade}
      </HudButton>
    </HudWindowFoot>
  );
};

type PriceNeed = Extract<Need, { kind: "essence" }>;

const isPrice = (need: Need): need is PriceNeed => need.kind === "essence";

const refusalOf = (need: Need, fix: Fix | undefined, perHour: BuildingOrders["perHour"]): Refusal => ({
  reason: isPrice(need)
    ? realmShortfall(
        need.kind,
        { held: Math.floor(need.have), perHour: perHour(need.kind), limit: undefined },
        need.need,
      )
    : { kind: "failed", line: needLine(need) },
  fix,
});
