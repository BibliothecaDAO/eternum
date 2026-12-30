import { ActionType } from "@bibliothecadao/eternum";
import { TroopType } from "@bibliothecadao/types";
import type { FRONTIER_SOUNDS } from "./config/frontier-sounds";
import { AudioManager } from "./core/AudioManager";

type Intent = "select" | "move" | "attack" | "explore";
type Take = keyof typeof FRONTIER_SOUNDS;
interface TroopSounds {
  voice: Record<Intent, Take>;
  move: Take;
  attack: Take;
  cry?: { id: Take; delay: number; gain: number };
}

const COMMANDS: Record<Intent, string> = {
  select: "unit.command.select",
  move: "unit.command.move",
  attack: "unit.command.attack",
  explore: "unit.command.explore",
};

const TROOPS: Record<TroopType, TroopSounds> = {
  [TroopType.Knight]: {
    voice: {
      select: "voice.knight.select",
      move: "voice.knight.move",
      explore: "voice.knight.explore",
      attack: "voice.knight.attack",
    },
    move: "unit.movement.knight.move",
    attack: "unit.movement.knight.attack",
    cry: { id: "unit.movement.knight.battlecry", delay: 0.12, gain: 10 ** (-4 / 20) },
  },
  [TroopType.Archer]: {
    voice: {
      select: "voice.archer.select",
      move: "voice.archer.move",
      explore: "voice.archer.explore",
      attack: "voice.archer.attack",
    },
    move: "unit.movement.archer.move",
    attack: "unit.movement.archer.attack",
  },
  [TroopType.Paladin]: {
    voice: {
      select: "voice.scout.select",
      move: "voice.scout.move",
      explore: "voice.scout.explore",
      attack: "voice.scout.attack",
    },
    move: "unit.movement.scout.move",
    attack: "unit.movement.scout.attack",
    cry: { id: "unit.movement.knight.battlecry", delay: 0.25, gain: 10 ** (-7 / 20) },
  },
};

export function playUnitCommandSound(intent: Intent, troop: TroopType | undefined) {
  const audio = AudioManager.getInstance();
  if (troop === undefined) return audio.play(COMMANDS[intent]);
  const sounds = TROOPS[troop];
  const voice = audio.soundFor({ frontier: sounds.voice[intent], other: null });
  if (!voice) return audio.play(COMMANDS[intent]);
  const layers: { id: Take; delay?: number; gain?: number; endsWith?: Take }[] = [{ id: voice }];
  if (intent === "move" || intent === "attack") layers.push({ id: sounds[intent] });
  if (intent === "attack" && sounds.cry) layers.push({ ...sounds.cry, endsWith: sounds.attack });
  return audio.playCue("army", layers);
}

export function playUnitCommandSoundForWorldmapAction(
  action: ActionType | null | undefined,
  troop: TroopType | undefined,
) {
  switch (action) {
    case ActionType.Move:
      return playUnitCommandSound("move", troop);
    case ActionType.Attack:
      return playUnitCommandSound("attack", troop);
    case ActionType.Explore:
      return playUnitCommandSound("explore", troop);
    default:
      return null;
  }
}
