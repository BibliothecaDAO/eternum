import type { PlayerNameReading } from "@/services/identity/player-profiles";
import type { NameOptions } from "@/three/ui/parts/name";

import { words } from "./words";

type WrittenName = Pick<NameOptions, "name"> &
  ({ state?: "known" } | { state: "waiting" | "unavailable"; stateLabel: string });

export const writtenPlayerName = ({ state, text }: Pick<PlayerNameReading, "state" | "text">): WrittenName =>
  state === "named"
    ? { name: text }
    : { name: text, state, stateLabel: state === "waiting" ? words.nameWaiting : words.nameUnavailable };
