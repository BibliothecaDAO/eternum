import "./triumph-hud-pill.css";

import { useGame } from "@/hooks/context/game-context";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { aspectVariables } from "@/tokens";
import { Icon } from "@/ui/design-system/icon";
import { TRIUMPH_WORDS } from "@/ui/design-system/kit/words";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { TRIUMPH_MODELS, type NativeRows } from "@bibliothecadao/eternum/game-client";
import type { CSSProperties } from "react";

import { TRIUMPH_ICONS } from "./aspect-status-model";
import { readTriumphLiveState } from "./triumph-state";

export const TriumphHudPill = ({
  realm,
  rules,
  compact = false,
}: {
  realm: NativeRows["Structure"] | null;
  rules: ExpeditionRules;
  compact?: boolean;
}) => {
  const { setup } = useGame();
  const now = useNowSeconds();
  useNativeRevision(TRIUMPH_MODELS);
  if (!realm) return null;
  const state = readTriumphLiveState(setup.store, realm.game_id, realm, rules, now);
  const current = state.activeOwn[0];
  if (!current) return null;

  const timing = current.timeLeft ? TRIUMPH_WORDS.activeLeft(current.timeLeft) : TRIUMPH_WORDS.activeToday;
  const tip = TRIUMPH_WORDS.hudPillLabel(current.name, current.rule, timing);

  return (
    <button
      type="button"
      className={
        compact
          ? "triumph-pill triumph-pill--compact pointer-events-auto"
          : "ui-popover triumph-pill pointer-events-auto"
      }
      data-triumph-hud-pill=""
      data-tip={tip}
      aria-label={tip}
      style={aspectVariables(current.aspectId) as CSSProperties}
    >
      <Icon name={TRIUMPH_ICONS[current.stage]} size={compact ? 14 : 15} />
      <span className="triumph-pill__name">{current.name}</span>
      {current.timeLeft && <span className="triumph-pill__left">{current.timeLeft}</span>}
    </button>
  );
};
