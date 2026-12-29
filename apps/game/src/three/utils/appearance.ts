import { seededRandom } from "./seeded-random";

const complexions = ["#694439", "#8a513a", "#b46a48", "#d28c58", "#e6a478", "#f3bd96"];
const hairColours = ["#281e27", "#643a2b", "#b66237", "#bd874d", "#48302c"];
const coats = ["#206959", "#ac4128", "#406b97", "#34746b", "#b46328", "#883652", "#396486", "#568332"];
const haircuts = ["bun", "bald", "long", "cropped", "beard", "braids", "scarf", "curl"] as const;
const outfits = ["skirt", "apron", "trousers", "tunic", "dress"] as const;
const tools = ["rake", "hammer", "basket", "rod", "sack", "broom", "wave"] as const;

export function appearance(realm: number, index: number) {
  const random = seededRandom(realm + index * 7919);
  const pick = <T>(palette: readonly T[]) => palette[Math.floor(random() * palette.length)]!;
  return {
    tool: pick(tools),
    skin: pick(complexions),
    hair: random() < 0.3 ? "#bcb6af" : pick(hairColours),
    cut: pick(haircuts),
    coat: pick(coats),
    outfit: pick(outfits),
    build: 0.87 + random() * 0.38,
    height: 0.88 + random() * 0.2,
  };
}
