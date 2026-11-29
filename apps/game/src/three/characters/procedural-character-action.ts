import type { ProceduralArcherUpperBodyPose } from "./archer/procedural-archer-pose";
import type { ProceduralArbalestUpperBodyPose } from "./arbalest/procedural-arbalest-pose";
import type { ProceduralMeleeUpperBodyPose } from "./melee/procedural-melee-pose";

export type ProceduralCharacterUpperBodyAction =
  | ProceduralArcherUpperBodyPose
  | ProceduralArbalestUpperBodyPose
  | ProceduralMeleeUpperBodyPose;
