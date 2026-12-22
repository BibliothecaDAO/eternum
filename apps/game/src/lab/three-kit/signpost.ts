import type { PartSamples } from "./gallery";

const press = () => {};

export const signpostSamples: PartSamples = ({ kit, iconUrl }) => [
  kit.signpost({ key: "open", crestUrl: iconUrl, name: "Open", line: "Under way", chosen: false, press }),
  kit.signpost({ key: "chosen", crestUrl: iconUrl, name: "Chosen", line: "Under way", chosen: true, press }),
  kit.signpost({ key: "shut", crestUrl: iconUrl, name: "Shut", line: "Nothing to open", chosen: false }),
];
