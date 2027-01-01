import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { TransferBody, troopTransferOutcome } from "@bibliothecadao/eternum";
import type { AspectId, deepSites, Troops } from "@bibliothecadao/types";
import type { Price } from "@/ui/design-system/kit/price-faces";
import type { TroopFigures } from "@/ui/design-system/kit/words";

import type { ArmyStaminaCosts } from "../deploy/troop-figures";
import type { DeepSiteFight } from "../sites/site-card-plan";
import type { TakeGuard } from "../troop-transfer-review";
import type { UnitRelicBoost } from "../troops/unit-details";

export interface DeepRates {
  tickSeconds: number;
  personal: number;
  height: number;
  essence: number;
  labor: number;
  bar: { charge: number; threshold: number } | null;
  baseDrain: number;
}

export type DeepSide = "own" | "ally" | "rival" | "held";

export interface DeepGarrisonSlot {
  slot: number;
  ownerName: string;
  aspectId: AspectId;
  side: DeepSide;
  troops: Pick<Troops, "category" | "tier">;
  art: IconMeaning;
  oaths: number;
  relics: readonly UnitRelicBoost[];
  count: number;
  drain: number;
  cap: number;
  share: number;
  timeLeft: string;
}

export type DeepGuard =
  | { kind: "beast"; troops: number; category: Troops["category"] }
  | { kind: "open" }
  | {
      kind: "taken";
      ownerName: string;
      aspectId: AspectId;
      side: DeepSide;
      slots: readonly DeepGarrisonSlot[];
      mayAdd: boolean;
      alliesMayGuard: boolean;
    };

export type DeepBlock =
  | "pickArmy"
  | "otherDay"
  | "noTroops"
  | "noAdjacent"
  | "alreadyGuarding"
  | "slotsFull"
  | "ownerOnly"
  | "settling"
  | "syncing";

export type DeepTransfer = {
  most: number;
  slot: number;
  read: (slot: number) => {
    source: TransferBody;
    target: TransferBody;
    known: boolean;
    taken: boolean;
    waiting: boolean;
    most: number;
    lastGuard: boolean;
    armyLabel: string;
  };
  onSend: (
    amount: number,
    slot: number,
    expectation: ReturnType<typeof troopTransferOutcome>["expectation"],
  ) => Promise<string | null>;
  onSwear: () => void;
  onRelics?: () => void;
};

export type DeepOrder =
  | {
      kind: "attack";
      verb: "attack" | "take";
      stamina?: number;
      guard?: TakeGuard;
      busy?: string;
      onAct: (guarding: boolean) => void;
    }
  | { kind: "short"; line: string }
  | {
      kind: "guard";
      reinforce: boolean;
      troops: Pick<Troops, "category" | "tier">;
      busy?: string;
      guard?: DeepTransfer;
      withdraw?: DeepTransfer;
    }
  | { kind: "move"; prices: readonly Price[]; onMove: () => void };

export interface DeepSiteProps {
  site: (typeof deepSites)[number]["key"];
  ring: number;
  rates: DeepRates | null;
  guard: DeepGuard;
  fight?: DeepSiteFight;
  figures?: TroopFigures;
  attackerStamina?: ArmyStaminaCosts;
  order: DeepOrder | DeepBlock | undefined;
  watching?: boolean;
  onClose: () => void;
}
