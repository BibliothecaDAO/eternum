import { useEffect, useState } from "react";
import { beastOfPetKind, sharedWords } from "@bibliothecadao/types";
import { useFramePart } from "@/hooks/use-frame-part";
import { useQuery } from "@/hooks/helpers/use-query";
import { useLatest } from "@/hooks/use-latest";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { petPortrait } from "@/ui/design-system/domain-icon-meaning";
import { PetVisit } from "../building/pet-visit";
import { useFrontierRealm, useGoToFrontierPlace } from "../frontier-home";
import type { SiteClear } from "./site-outcome";

const NOTICE_MS = 10000;

export function PetNotice({ pet, dismiss }: { pet: NonNullable<SiteClear["freedPet"]>; dismiss: () => void }) {
  const realm = useFrontierRealm();
  const go = useGoToFrontierPlace(realm);
  const { isRealmView, isMapView } = useQuery();
  const [opened, open] = useState(false);
  const close = useLatest(dismiss);
  const beast = beastOfPetKind(pet.kind);
  const portrait = petPortrait(beast.model);
  const own = realm && realm.entity_id === BigInt(pet.home);
  useEffect(() => {
    if (opened) return;
    const timeout = setTimeout(() => close.current(), NOTICE_MS);
    return () => clearTimeout(timeout);
  }, [opened, close]);
  useEffect(() => {
    if (!opened || !isRealmView) return;
    return close.current;
  }, [opened, isRealmView, close]);
  useFramePart(
    "notice",
    own && isMapView && !opened
      ? {
          build: ({ look, width }) => {
            const { button, panel } = kitOf(look);
            return column(
              [
                panel({
                  face: "strip",
                  body: [
                    row(
                      [
                        image(portrait, 64),
                        text(sharedWords.petFreedLine(beast.name), look.type.strong, look.tone.ink, {
                          lines: 2,
                          grow: 1,
                        }),
                        button(
                          words.clearing.name,
                          () => {
                            open(true);
                            go(false);
                          },
                          { size: "small" },
                        ),
                      ],
                      { align: "center", gap: 10 },
                    ),
                  ],
                  pad: [6, 10, 6, 10],
                }),
              ],
              { width, comesWhole: portrait },
            );
          },
        }
      : null,
  );
  if (!own || !opened || !isRealmView) return null;
  return (
    <PetVisit
      realm={realm}
      from={words.hud.map}
      leave={() => {
        dismiss();
        go(true);
      }}
    />
  );
}
