import { iconUrl } from "@/ui/design-system/icon-meaning";

export const realmPicture = (map: string | null) => {
  const crest = iconUrl("realm");
  return map ? { pictureUrl: map, pictureBackdrop: crest } : { pictureUrl: crest };
};
