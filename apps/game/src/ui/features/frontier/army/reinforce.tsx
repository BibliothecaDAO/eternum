import "./reinforce.css";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { type ChainTick, useNativeRevision, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import {
  HudButton,
  HudChip,
  HudLine,
  HudNotice,
  HudPortrait,
  HudPrice,
  HudSheet,
  HudWindowFoot,
} from "@/ui/design-system/kit/hud-elements";
import { realmShortfall, shortfallLine } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { canIssueOrders } from "@/utils/can-issue-orders";
import {
  configManager,
  isSupplyPost,
  multiplyByPrecision,
  readExpeditionRules,
  siteDisplayName,
} from "@bibliothecadao/eternum";
import { type NativeFactStore, type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { formatExact, formatShort, frontierTroopName, ResourcesIds } from "@bibliothecadao/types";
import { useCallback } from "react";

import { type March, marchOn, wheatStopLine, wheatStopsAt } from "../deploy/deploy-plan";
import { useTroopCount } from "../deploy/troop-count";
import { realmFood } from "../hud/army-order";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import { TARGET_MARKS } from "../sites/site-marks";
import { SizeRow } from "../size-row";
import { dayClock } from "../hud/day-clock";
import { reinforcementSource, readReinforcePlan, type ReinforcePlan, reinforceRange } from "./reinforce-plan";
import { playOnApplied } from "@/audio/sound-cues";

const REINFORCE_MODELS = [
  "ExplorerTroops",
  "TileOccupancy",
  "Structure",
  "ResourceBalance",
  "ResourceProduction",
  "RealmKnowledge",
  "ExpeditionSite",
] as const;

export const useSelectedReinforcement = (
  realm: NativeRows["Structure"] | null,
): { army: DockArmy; post?: SupplyPostName } | null => {
  const armies = useDockArmies(realm);
  const selection = useUIStore((state) => state.mapSelection);
  const ordersAllowed = useUIStore(canIssueOrders);
  const target = ordersAllowed && selection?.kind === "structure" && selection.tile ? selection : null;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      realm && target?.tile
        ? readSelectedReinforcement(store, realm, armies, Number(target.entityId), target.tile, defaultTick)
        : null,
    [realm, armies, target],
  );
  return useTickSelection(REINFORCE_MODELS, select);
};

const readSelectedReinforcement = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  armies: DockArmy[],
  selectedId: number,
  tile: { col: number; row: number },
  timestamp: number,
): { army: DockArmy; post?: SupplyPostName } | null => {
  const post = selectedId === Number(realm.entity_id) ? undefined : selectedId;
  if (post !== undefined && !ownSupplyPost(store, realm, post, timestamp)) return null;
  const standsThere = (army: DockArmy) => {
    const at = store.entityOccupancy(realm.game_id, army.explorerId);
    return at !== undefined && !at.alt && at.col === tile.col && at.row === tile.row;
  };
  const army = armies.find(
    (entry) => standsThere(entry) && reinforcementSource(store, realm, entry.explorerId, timestamp, post) !== null,
  );
  if (!army) return null;
  return post === undefined ? { army } : { army, post: { id: post, name: siteDisplayName(post) } };
};

type SupplyPostName = { id: number; name: string };

const ownSupplyPost = (store: NativeFactStore, realm: NativeRows["Structure"], post: number, timestamp: number) => {
  const site = store.get("ExpeditionSite", { game_id: realm.game_id, entity_id: post });
  return site !== undefined && isSupplyPost(store, site, realm.entity_id, timestamp);
};

export const useReinforceRange = (realm: NativeRows["Structure"], army: DockArmy) => {
  const { setup } = useGame();
  const defaultTick = useCurrentDefaultTick();
  useNativeRevision(REINFORCE_MODELS);
  const plan = readReinforcePlan(setup.store, realm, army.explorerId, defaultTick);
  const march = plan && army.stamina && marchOn(army.stamina, plan.current);
  const range = plan && march ? reinforceRange(plan, march) : { troopsMax: 0, wheatMax: 0, max: 0 };
  return { plan, march, range };
};

export const ReinforceSheet = ({
  realm,
  army,
  post,
  onClose,
}: {
  realm: NativeRows["Structure"];
  army: DockArmy;
  post?: SupplyPostName;
  onClose: () => void;
}) => {
  const { setup, account } = useGame();
  const defaultTick = useCurrentDefaultTick();
  const { plan, march, range } = useReinforceRange(realm, army);
  const { count: shown, choose } = useTroopCount(range);
  const wheatStop = wheatStopsAt(range, shown);
  const wheatPerHour = realmFood(setup.store, safeInteger(realm.entity_id), ResourcesIds.Wheat, defaultTick).perHour;
  const sending = useInFlight("army", army.explorerId) !== undefined;

  /**
   * The sheet stays until the order settles, its button carrying the wait; a refusal says why. The HUD then hands the
   * panel to the army while this pick still stands (useOrderSettledReturnsToTheArmy), and leaves a newer pick alone.
   */
  const reinforce = async () => {
    const signer = account.account;
    // Where the army stands is read again as it is sent: one that has moved off the realm's side sends nothing.
    const source = reinforcementSource(setup.store, realm, army.explorerId, defaultTick, post?.id);
    if (!signer || source === null || shown <= 0) return;
    try {
      await sendOnce("army", army.explorerId, { order: "use" }, () =>
        setup.systemCalls.explorer_add({
          signer,
          to_explorer_id: army.explorerId,
          amount: multiplyByPrecision(shown),
          supply_post: source.supplyPost,
        }),
      ).then(playOnApplied("unit.drum"));
    } catch (error) {
      toast.failed(error, words.reinforce.failed);
    }
  };

  return (
    <HudSheet
      label={words.reinforce.title(army.label)}
      cue={post && <HudChip icons={[TARGET_MARKS.Camp.icon]}>{post.name}</HudChip>}
      onClose={onClose}
    >
      {plan && (
        <>
          <ArmyGain army={army} before={plan.current} gain={shown} />
          <div className="reinforce-size">
            <SizeRow
              label={words.deploy.howMany(words.troops)}
              value={shown}
              most={range.wheatMax}
              max={range.max}
              disabled={range.wheatMax === 0 || sending}
              onChange={choose}
            />
          </div>
        </>
      )}
      {plan && march && <ReinforceLimit plan={plan} march={march} wheatStop={wheatStop} wheatPerHour={wheatPerHour} />}
      {plan && <ReinforceSource icon={army.art} stock={plan.stock} post={post !== undefined} />}
      {plan && range.wheatMax > 0 && (
        <HudWindowFoot note={<HudPrice prices={[{ of: "wheat", amount: plan.raise.wheatFor(shown) }]} />}>
          <HudButton
            kind="primary"
            icon="military"
            disabled={shown === 0}
            busy={sending ? words.reinforce.sending : undefined}
            onClick={reinforce}
          >
            {words.reinforce.verbAmount(formatExact(shown))}
          </HudButton>
        </HudWindowFoot>
      )}
    </HudSheet>
  );
};

const ReinforceSource = ({ icon, stock, post }: { icon: DockArmy["art"]; stock: number; post: boolean }) => (
  <div className="reinforce-source">
    <HudLine icon={icon} line={words.reinforce.stockReady(formatExact(stock))} />
    {post && <SupplyPostEnds />}
  </div>
);

export const SupplyPostEnds = () => {
  const { setup } = useGame();
  const rules = readExpeditionRules(setup.store, configManager.getActiveGameId());
  const now = useCurrentDefaultTick();
  return (
    <HudLine icon="hourglass" line={words.supplyPost.endsIn(rules ? dayClock(rules, now).secondsLeft : undefined)} />
  );
};

const ArmyGain = ({ army, before, gain }: { army: DockArmy; before: number; gain: number }) => (
  <div data-supply-army className="reinforce-army">
    <HudPortrait icon={army.art} label={words.troops} />
    <span className="reinforce-army__words">
      <b>{frontierTroopName(army.troopsFact.category) ?? words.troops}</b>
      <span className="reinforce-army__troops">
        {formatExact(before)} <span className="reinforce-army__arrow">→</span>{" "}
        <span className="reinforce-army__after">{formatExact(before + gain)}</span>
      </span>
    </span>
    <HudChip icons={[army.art]} label={words.troops} tone="good">
      {formatShort(gain, { signed: true })}
    </HudChip>
  </div>
);

/** Why the count stops where it does: no such troops at home, the army at its cap, or the wheat at the most. */
const ReinforceLimit = ({
  plan,
  march,
  wheatStop,
  wheatPerHour,
}: {
  plan: ReinforcePlan;
  march: March;
  wheatStop: ReturnType<typeof wheatStopsAt>;
  wheatPerHour: number | undefined;
}) => {
  if (plan.current >= plan.cap) return <HudNotice tone="warn" line={words.transferTroops.cap(plan.cap)} />;
  if (plan.stock === 0) return <HudNotice tone="bad" line={words.noTroopsAtHome} />;
  if (!wheatStop) return null;
  if (wheatStop.troops > 0) return <HudLine icon="wheat" line={wheatStopLine(wheatStop)} />;
  const line = shortfallLine(realmShortfall("wheat", plan.raise.wheat, plan.raise.wheatToGo(1, march), wheatPerHour));
  return <HudNotice tone="bad" icon="wheat" line={line} />;
};
