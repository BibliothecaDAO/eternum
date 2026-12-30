import type { UiColor } from "../ui-node";

export { drawnUrl } from "../../../utils/svg";

export const cssOf = ([red, green, blue, alpha]: UiColor): string =>
  `rgb(${[red, green, blue].map((channel) => Math.round(channel * 255)).join(" ")} / ${alpha})`;
