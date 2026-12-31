import { courtIcon } from "@/ui/features/frontier/frame/court-icons";

export const realmPicture = (map: string | null) => {
  const crest = courtIcon("realm");
  return map ? { pictureUrl: map, pictureBackdrop: crest } : { pictureUrl: crest };
};
