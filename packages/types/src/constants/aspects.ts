import type { AspectId } from "../types";

export const aspects = [
  { id: 1, name: "Prowess" },
  { id: 2, name: "Luminary" },
  { id: 3, name: "Havoc" },
  { id: 4, name: "Insight" },
] as const satisfies readonly { id: AspectId; name: string }[];

export const leastJoinedAspect = (membersOf: (aspect: AspectId) => number): AspectId =>
  aspects.reduce<AspectId>((least, { id }) => (membersOf(id) < membersOf(least) ? id : least), aspects[0].id);
