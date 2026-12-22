import { sharedWords } from "@bibliothecadao/types";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { poseidonOf } from "./hashing";

type RelicKind = NativeRows["ArmyRelicEffect"]["kind"];
type Relic = { kind: RelicKind; rank: number };
export type TransferRelicEffect = Relic & { secondsLeft: number; expiresAt: number };

export type TransferLoadout = {
  oaths: number;
  active: readonly TransferRelicEffect[];
  unused: readonly Relic[];
  staminaLevel?: number;
  oathSlots?: number;
};

export type TransferBody = { kind: "army" | "deep-slot"; count: number; loadout: TransferLoadout };

export const emptyTransferLoadout: TransferLoadout = { oaths: 0, active: [], unused: [] };

export const canGuardWithRelic = ({ kind }: Pick<Relic, "kind">) =>
  kind === "Blade" || kind === "Ward" || kind === "Antidote";

export function hasTransferLoadout(loadout: TransferLoadout): boolean {
  return Boolean(
    loadout.oaths || loadout.active.length || loadout.unused.length || loadout.staminaLevel || loadout.oathSlots,
  );
}

const relicKinds = Object.keys(sharedWords.armyRelicKindNames) as RelicKind[];
const slotRelicKinds = relicKinds.filter((kind) => canGuardWithRelic({ kind }));

function loadoutWords(body: TransferBody): number[] {
  const { oaths, active, unused } = body.loadout;
  const words = [oaths];
  for (const kind of body.kind === "army" ? relicKinds : slotRelicKinds) {
    const effect = active.find((relic) => relic.kind === kind);
    if (body.kind === "army") words.push(unused.find((relic) => relic.kind === kind)?.rank ?? 0);
    words.push(effect?.rank ?? 0, effect?.expiresAt ?? 0);
  }
  return words;
}

function transferLoadoutCommitment(source: TransferBody, target: TransferBody): string {
  const words = loadoutWords(source);
  if (source.kind === "army" && target.kind === "army") {
    for (const body of [source, target]) words.push(body.loadout.staminaLevel ?? 0, body.loadout.oathSlots ?? 0);
  } else if (target.kind === "deep-slot" && target.count > 0) {
    words.push(...loadoutWords(target));
  }
  return poseidonOf(words);
}

export function troopTransferOutcome(source: TransferBody, target: TransferBody, amount: number) {
  const sourceEnds = source.count > 0 && amount === source.count;
  const targetEmpty = target.count === 0;
  const seatsLoadout = sourceEnds && source.kind === "army" && target.kind === "deep-slot" && targetEmpty;
  const sourceLoadout = source.loadout;
  const enters: TransferLoadout = seatsLoadout
    ? {
        oaths: sourceLoadout.oaths,
        active: sourceLoadout.active.filter(canGuardWithRelic),
        unused: [],
      }
    : emptyTransferLoadout;
  const fieldMerge = source.kind === "army" && target.kind === "army";
  const ends: TransferLoadout = sourceEnds
    ? {
        ...sourceLoadout,
        oaths: seatsLoadout ? 0 : sourceLoadout.oaths,
        active: seatsLoadout ? sourceLoadout.active.filter((relic) => !canGuardWithRelic(relic)) : sourceLoadout.active,
        staminaLevel:
          !fieldMerge || (sourceLoadout.staminaLevel ?? 0) > (target.loadout.staminaLevel ?? 0)
            ? sourceLoadout.staminaLevel
            : undefined,
        oathSlots:
          !fieldMerge || (sourceLoadout.oathSlots ?? 0) > (target.loadout.oathSlots ?? 0)
            ? sourceLoadout.oathSlots
            : undefined,
      }
    : emptyTransferLoadout;

  return {
    expectation: {
      expected_source_ends: sourceEnds,
      expected_target_empty: targetEmpty,
      expected_loadout: sourceEnds ? transferLoadoutCommitment(source, target) : "0",
    },
    enters,
    ends,
    stays: {
      source: sourceEnds ? null : sourceLoadout,
      target: targetEmpty ? enters : target.loadout,
    },
  };
}
