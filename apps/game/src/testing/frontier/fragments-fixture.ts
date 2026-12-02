import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { FRAGMENT_SPEND_COMMANDS } from "@bibliothecadao/types";
import { fragmentSpendsClosed, fragmentSpendsOpen } from "@/testing/frontier/shop-scenario";
import { nativeReleaseConstants } from "../../../../../contracts/l3/world-native/schema/client.gen";

export const sellingFragments = (
  store: NativeFactStore,
  commands: boolean | readonly FragmentSpendCommand[] = FRAGMENT_SPEND_COMMANDS,
) => {
  const release = store.get("GameRelease", { game_id: 1 });
  return [
    {
      model: "GameRelease",
      key: release ? store.wireKeyOf("GameRelease", release) : "0x1ab0",
      value: {
        game_id: 1,
        ...release,
        release_id: nativeReleaseConstants.SEAL_RELEASE,
        created_release_id: nativeReleaseConstants.SEAL_RELEASE,
      },
    },
    commands === false
      ? fragmentSpendsClosed(store)
      : fragmentSpendsOpen(store, commands === true ? FRAGMENT_SPEND_COMMANDS : commands),
  ];
};
