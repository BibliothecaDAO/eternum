import { useDocumentClass } from "@/hooks/use-document-class";
import { useHudMode } from "@/hooks/use-hud-mode";
import { BaseSheet } from "@/ui/features/settlement/base/base-sheet";
import { ResourcesIds } from "@bibliothecadao/types";
import { useSearchParams } from "react-router-dom";

import {
  BASE_REALM_ID,
  installBlitzBase,
  RAISED_MINES,
  TWO_FARMS_AND_A_MINE,
} from "../../../../testing/frontier/blitz-base-fixture";
import { LabGame } from "../../../../testing/frontier/lab-game";

const CASES = {
  stocked: { labor: 20_000, essence: 0, level: 0, buildings: TWO_FARMS_AND_A_MINE },
  start: { labor: 0, essence: 0, level: 0, buildings: TWO_FARMS_AND_A_MINE },
  raised: { labor: 2_600, essence: 3_300, level: 2, buildings: RAISED_MINES },
};

export const BlitzBuildLab = () => {
  const [params] = useSearchParams();
  const shown = CASES[params.get("case") as keyof typeof CASES] ?? CASES.stocked;
  useDocumentClass("classic-hud");
  useHudMode("blitz");
  return (
    <LabGame
      key={JSON.stringify(shown)}
      mode="blitz"
      facts={(store) => {
        installBlitzBase(store, { [ResourcesIds.Labor]: shown.labor, [ResourcesIds.Essence]: shown.essence }, shown);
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
