import type { UiLook } from "../ui-look";
import { image, type UiImage } from "../ui-node";

export interface ArtOptions extends Pick<UiImage, "focus"> {
  width: number;
  height: number;
}

const FADES_FROM = 0.35;

export const artOf =
  ({ radius }: UiLook) =>
  (url: string, { width, height, focus }: ArtOptions): UiImage =>
    image(url, width, { height, focus, fill: true, radius: radius.panel, fadesFrom: FADES_FROM });
