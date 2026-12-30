import { message } from "../words/language";
import type { AspectId } from "../types";

export const aspects = [
  {
    id: 1,
    get name() {
      return message("aspects.aspects.0.name");
    },
  },
  {
    id: 2,
    get name() {
      return message("aspects.aspects.1.name");
    },
  },
  {
    id: 3,
    get name() {
      return message("aspects.aspects.2.name");
    },
  },
  {
    id: 4,
    get name() {
      return message("aspects.aspects.3.name");
    },
  },
] as const satisfies readonly { id: AspectId; name: string }[];

export const leastJoinedAspect = (membersOf: (aspect: AspectId) => number): AspectId =>
  aspects.reduce<AspectId>((least, { id }) => (membersOf(id) < membersOf(least) ? id : least), aspects[0].id);
