import { Suspense } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import type { PlaceFill, StandingPlot } from "@bibliothecadao/eternum";
import type { BuildingOrders } from "./building-screen";

export interface PetVisitProps {
  realm: NativeRows["Structure"];
  leave: () => void;
  from:
    | "castle"
    | "map"
    | { plot: StandingPlot; fill: PlaceFill; strength: number; housing: BuildingOrders["housing"] };
}
const Visit = lazyComponent(() => import("./meadow"), "Meadow");

export const PetVisit = (props: PetVisitProps) => (
  <Suspense fallback={null}>
    <Visit {...props} />
  </Suspense>
);
