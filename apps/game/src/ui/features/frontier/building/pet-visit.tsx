import { Suspense } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import type { StandingPlot } from "@bibliothecadao/eternum";

export interface PetVisitProps {
  realm: NativeRows["Structure"];
  leave: () => void;
  from: string | StandingPlot;
}
const Visit = lazyComponent(() => import("./meadow"), "Meadow");

export const PetVisit = (props: PetVisitProps) => (
  <Suspense fallback={null}>
    <Visit {...props} />
  </Suspense>
);
