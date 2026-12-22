import type { PartSamples } from "./gallery";

const press = () => {};
const DISC = { size: 62, width: 88 };

export const medallionSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.medallion({ ...DISC, key: "rest", iconUrl, name: "At rest", chosen: false, press }),
  kit.medallion({ ...DISC, key: "chosen", iconUrl, name: "Chosen", chosen: true, badgeUrl: iconUrl, press }),
  kit.medallion({
    ...DISC,
    key: "count",
    iconUrl,
    name: "Counted",
    chosen: false,
    count: { iconUrl, word: "24" },
    press,
  }),
  kit.medallion({ ...DISC, key: "shut", iconUrl, name: "Not yet", chosen: false }),
];
