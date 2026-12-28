import { seededRandom } from "./seeded-random";

const complexions = ["#694439", "#8a513a", "#b46a48", "#d28c58", "#e6a478", "#f3bd96"];
const hairColours = ["#281e27", "#643a2b", "#b66237", "#bd874d", "#48302c"];

export function appearance(seed: number) {
  const random = seededRandom(seed);
  const pick = (palette: string[]) => palette[Math.floor(random() * palette.length)]!;
  const skin = pick(complexions);
  const hair = random() < 0.3 ? "#bcb6af" : pick(hairColours);
  const cut = random();
  const build = 0.88 + random() * 0.24;
  const height = 0.94 + random() * 0.12;
  return { skin, hair, cut, build, height };
}
