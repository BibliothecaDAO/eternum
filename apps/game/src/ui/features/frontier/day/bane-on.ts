import type { BoonKind, BoonToday } from "./boon-face";

export const baneOn = (today: readonly BoonToday[], figure: BoonKind): BoonToday | undefined =>
  today.find(({ kind, effect }) => kind === figure && effect === "bane");
