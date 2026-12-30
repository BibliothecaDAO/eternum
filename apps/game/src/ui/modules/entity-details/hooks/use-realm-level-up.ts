import { message } from "@bibliothecadao/types";
import { useGame } from "@/hooks/context/game-context";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { useActNowRefusal } from "@/utils/can-issue-orders";
import type { ID } from "@bibliothecadao/types";
import { sendRealmLevelUp, sendRealmProvision } from "../realm-castle-sends";
import { useBlitzRealmProvision } from "./use-blitz-realm-provision";
import { useStructureUpgrade } from "./use-structure-upgrade";

type Upgrade = NonNullable<ReturnType<typeof useStructureUpgrade>>;
type Provision = ReturnType<typeof useBlitzRealmProvision>;

/** A realm's level-up step: what it is, what its button says, and whether it can be taken now. */
type LevelUpStep = {
  /** Provision first (a fresh Blitz realm, in one transaction with the first level when affordable), then level up. */
  mode: "provision" | "level-up" | "max";
  /** The verb a button shows: "Provision", "Level up to City", "Fully upgraded". */
  word: string;
  /** It can be taken now. */
  ready: boolean;
  /** A step for this realm is in flight, from this surface or another. */
  loading: boolean;
  /** Why it cannot be taken, when it cannot and nothing is in flight. */
  refusal: string | null;
};

export type RealmLevelUp = LevelUpStep & {
  currentLevel: number;
  nextLevel: number;
  nextLevelName: string | null;
  requirements: Upgrade["requirements"];
  /** Sends the step when it is ready, and nothing otherwise. */
  run: () => void;
};

/**
 * The step from the game's own readiness: provision while a Blitz realm still needs it, then the plain level-up,
 * until the last level. Before play opens it waits, saying when play opens (the one act-now gate). Its in-flight lock
 * is the castle's, which every level-up and provision send holds (realm-castle-sends), the automatic provisioning's
 * included.
 */
const resolveLevelUpStep = (upgrade: Upgrade, provision: Provision, closed: string | null): LevelUpStep => {
  if (upgrade.isMaxLevel)
    return { mode: "max", word: message("notice.maxLevel"), ready: false, loading: false, refusal: null };
  const loading = upgrade.isUpgradeLocked;
  if (provision?.needsBootstrap) {
    const ready = !closed && !loading;
    return { mode: "provision", word: words.castleUpgrade.create, ready, loading, refusal: loading ? null : closed };
  }
  const word = upgrade.nextLevelName
    ? words.castleUpgrade.upgradeTo(upgrade.nextLevelName)
    : words.castleUpgrade.levelUp;
  const ready = upgrade.isOwner && upgrade.canUpgrade && !closed && !loading;
  const refusal = ready || loading ? null : (closed ?? levelUpRefusal(upgrade));
  return { mode: "level-up", word, ready, loading, refusal };
};

const levelUpRefusal = (upgrade: Upgrade): string => {
  if (!upgrade.isOwner) return message("notice.wrongOwner");
  if (!upgrade.hasRecipe) return message("notice.noRecipe");
  return message("notice.needResources");
};

/** The realm's one level-up step. Every surface that offers it reads and sends it here. */
export const useRealmLevelUp = (structureEntityId: ID | null): RealmLevelUp | null => {
  const { setup, account } = useGame();
  const entityId = typeof structureEntityId === "number" ? structureEntityId : null;
  const upgrade = useStructureUpgrade(entityId);
  const provision = useBlitzRealmProvision(entityId);
  const closed = useActNowRefusal();
  if (!upgrade || entityId === null) return null;

  const step = resolveLevelUpStep(upgrade, provision, closed);
  const signer = account.account;
  const provisionRealm = () =>
    sendRealmProvision(setup.systemCalls, signer, entityId, upgrade.canUpgrade).catch((error) =>
      toast.failed(error, words.realmLevel.setupFailed),
    );
  const levelUp = () =>
    sendRealmLevelUp(setup.systemCalls, signer, entityId).catch((error) =>
      toast.failed(error, words.castleUpgrade.upgradeFailed),
    );

  return {
    ...step,
    currentLevel: upgrade.currentLevel,
    nextLevel: upgrade.nextLevel ?? 0,
    nextLevelName: upgrade.nextLevelName,
    requirements: upgrade.requirements,
    run: () => {
      if (step.ready) void (step.mode === "provision" ? provisionRealm() : levelUp());
    },
  };
};
