import { SeasonOver } from "@/shell/season-tab/season-over";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { BlitzHud } from "../features/blitz/blitz-hud";
import { FrontierHud } from "../features/frontier/frontier-hud";
import { LeftViewSurfaces } from "../features/world/containers/left-view-surfaces";
import { ArenaHud } from "../features/world/hud/arena-hud";
import type { HudKind } from "./hud-for";

export const GameHud = ({ hud, rules }: { hud: HudKind; rules: ExpeditionRules | null }) => {
  if (hud === "frontier") return rules && <FrontierHud seasonOver={SeasonOver} rules={rules} />;
  if (hud === "none") return null;
  return (
    <>
      {hud === "blitz" ? <BlitzHud /> : <ArenaHud />}
      <LeftViewSurfaces />
    </>
  );
};
