import { compactIconUrl } from "@/ui/design-system/icon-meaning";

export const realmPicture = (map: string | null) => {
  const crest = compactIconUrl("realm");
  return map ? { pictureUrl: map, pictureBackdrop: crest } : { pictureUrl: crest };
};
