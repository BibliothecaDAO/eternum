import type { ConfigPatch } from "../common/merge-config";
import { blitzMap } from "./map";

export const madaraBlitzConfig: ConfigPatch = {
  blitz: {
    registration: {
      registration_count_max: blitzMap.realms.length,
      collectible_timelock_address: "0x0",
      collectibles_lootchest_address: "0x0",
      collectibles_elitenft_address: "0x0",
    },
  },
};
