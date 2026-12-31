import { courtIcon } from "@/three/ui/parts/court-icons";

export const realmPicture = (map: string | null) => {
  const crest = courtIcon("realm");
  return map ? { pictureUrl: map, pictureBackdrop: crest } : { pictureUrl: crest };
};
