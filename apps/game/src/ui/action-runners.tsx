import { requireActiveGameClient } from "@/sync/active-game-client";
import {
  createAutomationTask,
  AutomationPending,
} from "@/ui/features/infrastructure/automation/model/automation-runner";

import { useResolvedWorldGameMode } from "@/config/game-modes/use-game-mode-config";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { useConnectionStore } from "@/hooks/store/use-connection-store";
import { playerStructuresView, readFactView, seasonClockView } from "@/sync/fact-views";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import {
  startRealmProvisionRunner,
  type RealmProvisionCandidate,
  type RealmProvisionRetry,
} from "@/ui/realm-provision-runner";
import { inFlight } from "@/hooks/store/use-actions-in-flight";
import { sendAutomaticProvision } from "@/ui/modules/entity-details/realm-castle-sends";
import { canIssueOrders } from "@/utils/can-issue-orders";

import { configManager, getBuildingCount, getStructureName } from "@bibliothecadao/eternum";
import { useGame } from "@/hooks/context/game-context";
import { BuildingType, StructureType } from "@bibliothecadao/types";
import { useEffect } from "react";
import { accountAddress } from "@/hooks/store/use-account-store";
import { safeInteger } from "@bibliothecadao/eternum/game-client";

const runRealmProvision = createAutomationTask<RealmProvisionCandidate>();

const AutoProvisionRealms = () => {
  const client = requireActiveGameClient();
  const {
    account: { account },
    setup: { store, systemCalls },
  } = useGame();
  const isBlitzWorld = useResolvedWorldGameMode() === "blitz";

  useEffect(() => {
    if (!isBlitzWorld || !account || accountAddress() === null) return;

    const readRealms = (): RealmProvisionCandidate[] =>
      readFactView(store, playerStructuresView)
        .filter((structure) => structure.category === StructureType.Realm)
        .flatMap((structure) => {
          const buildings = store.get("StructureBuildings", {
            game_id: configManager.getActiveGameId(),
            entity_id: structure.entityId,
          });
          if (!buildings) return [];
          const packedCounts = [buildings.packed_counts_1, buildings.packed_counts_2, buildings.packed_counts_3].map(
            (count) => BigInt(count),
          );
          return [
            {
              entityId: safeInteger(structure.entityId),
              name: getStructureName(structure.structure, store).name,
              provisioned: getBuildingCount(BuildingType.ResourceLabor, packedCounts) > 0,
            },
          ];
        });

    return startRealmProvisionRunner({
      readRealms,
      readPhase: () => {
        const { gameStartMainAt, devModeOn } = readFactView(store, seasonClockView);
        return { mainStartsAt: gameStartMainAt ?? null, over: configManager.isGameOver(), devModeOn };
      },
      nowSeconds: () => useChainTimeStore.getState().getNowSeconds(),
      hasSigner: () => Boolean(useAccountStore.getState().account) && canIssueOrders(),
      subscribeHeads: (head) =>
        useConnectionStore.subscribe((state, previous) => {
          if (state.lastConfirmedBlock !== previous.lastConfirmedBlock) head();
        }),
      isHeld: (realmId) => inFlight("castle", realmId) !== undefined,
      submit: (realm, onConfirmed, signal) =>
        runRealmProvision({ client, signer: account.address, signal, onConfirmed }, async (submit) =>
          submit(realm, (submitted) => sendAutomaticProvision(systemCalls, account, submitted.entityId)),
        ),
      report: {
        provisioned: (realms) => {
          toast.dismiss(provisionBatchNoticeId(realms));
        },
        failed: (realms, error, retry) =>
          realms.forEach((realm) =>
            toast.error(describeProvisionFailure([realm], error, retry), {
              id: provisionBatchNoticeId([realm]),
            }),
          ),
      },
    });
  }, [client, account, store, systemCalls, isBlitzWorld]);

  return null;
};

const provisionBatchNoticeId = (realms: RealmProvisionCandidate[]): string =>
  `provision:${realms.map((realm) => realm.entityId).join(",")}`;

const describeProvisionFailure = (
  realms: RealmProvisionCandidate[],
  error: unknown,
  retry: RealmProvisionRetry,
): string => {
  const names = realms.map((realm) => realm.name).join(", ");
  const reason = error instanceof Error ? error.message : words.provision.rejected;
  if (error instanceof AutomationPending) return words.provision.paused(names, reason);
  const next =
    retry.nextAttemptInHeads === null ? words.provision.givingUp : words.provision.retryIn(retry.nextAttemptInHeads);
  return words.provision.failed(names, retry.attempt, reason, next);
};

/** The background actors that submit transactions on their own; every other former store manager is the bridge. */
export const ActionRunners = () => <AutoProvisionRealms />;
