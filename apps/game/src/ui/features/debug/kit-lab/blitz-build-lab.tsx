import { useDocumentClass } from "@/hooks/use-document-class";
import { useHudMode } from "@/hooks/use-hud-mode";
import { BaseSheet } from "@/ui/features/settlement/base/base-sheet";
import { ResourcesIds } from "@bibliothecadao/types";
import { useSearchParams } from "react-router-dom";

import { BASE_REALM_ID, installBlitzBase } from "../../../../testing/frontier/blitz-base-fixture";
import { LabGame } from "../../../../testing/frontier/lab-game";

const STOCKED_LABOR = 20_000;

export const BlitzBuildLab = () => {
  const [params] = useSearchParams();
  const labor = params.get("case") === "start" ? 0 : STOCKED_LABOR;
  useDocumentClass("classic-hud");
  useHudMode("blitz");
  return (
    <LabGame
      key={labor}
      mode="blitz"
      facts={(store) => {
        installBlitzBase(store, { [ResourcesIds.Labor]: labor });
        return [];
      }}
    >
      {(store) => (
        <main className="min-h-screen bg-[#0b1418]">
          <BaseSheet realm={store.require("Structure", { game_id: 1, entity_id: BASE_REALM_ID })} onClose={() => {}} />
        </main>
      )}
    </LabGame>
  );
};
