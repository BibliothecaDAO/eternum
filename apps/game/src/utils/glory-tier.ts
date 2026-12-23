import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { type GloryTier, gloryTierOf } from "@bibliothecadao/types";

export const readGloryTier = (store: NativeFactStore, account: bigint | undefined): GloryTier | undefined =>
  account === undefined ? undefined : gloryTierOf(store.get("AccountGlory", { account })?.won);

export const watchGloryTiers = (store: NativeFactStore, onChange: () => void): (() => void) =>
  store.subscribe((changes) => {
    const moved = changes.some(
      (change) =>
        change.model === "AccountGlory" && gloryTierOf(change.previous?.won) !== gloryTierOf(change.current?.won),
    );
    if (moved) onChange();
  });
