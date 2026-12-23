import type { MarkOptions } from "@/three/ui/parts/mark";
import type { PartSamples } from "./gallery";

const SIZES = [20, 24, 32, 36, 40, 46] as const;
const STATES = ["lit", "faint", "locked", "open", "waiting"] as const;
const press = () => {};

const samples = (iconUrl: string): readonly MarkOptions[] => [
  ...SIZES.map((size): MarkOptions => ({ size, iconUrl, label: `Mark ${size}` })),
  ...STATES.map((state): MarkOptions => ({ size: 32, iconUrl, state, tint: "gold", label: `Icon, ${state}` })),
  ...STATES.map((state): MarkOptions => ({ size: 24, sign: "3", state, tint: "gold", label: `Sign, ${state}` })),
  ...(["lit", "faint"] as const).map(
    (state): MarkOptions => ({ size: 24, shape: "gem", sign: "II", state, tint: "good", label: `Gem, ${state}` }),
  ),
  { size: 46, shape: "shield", iconUrl, tint: "good", label: "A crest" },
  ...([1, 2, 3] as const).map(
    (medal): MarkOptions => ({
      size: 24,
      sign: String(medal),
      medal,
      crownUrl: medal === 1 ? iconUrl : undefined,
      label: `Medal ${medal}`,
    }),
  ),
  { size: 32, iconUrl, tint: "gold", ring: { share: 0.4, tint: "good" }, label: "Ring" },
  { size: 46, iconUrl, tint: "gold", ring: { share: 0.7, tint: "gold" }, badge: { word: "2/3" }, label: "Badge" },
  { size: 24, iconUrl, ground: "add", label: "It adds" },
  { size: 20, sign: "i", state: "open", tint: "muted", opensTip: true, tip: "What it says", label: "It opens its tip" },
  { size: 46, iconUrl, tint: "gold", press, expanded: false, label: "It opens" },
  { size: 46, iconUrl, tint: "gold", press, expanded: true, label: "Opened" },
  { size: 62, iconUrl, chosen: false, press, named: { word: "Named", width: 88 }, label: "Named" },
  {
    size: 62,
    iconUrl,
    chosen: true,
    press,
    badge: { iconUrl, size: "large", face: "outlined" },
    named: { word: "Picked", width: 88, count: { iconUrl, word: "24" } },
    label: "Picked",
  },
  { size: 76, iconUrl, chosen: false, named: { word: "Not yet", width: 132 }, label: "Not yet" },
];

export const markSamples: PartSamples = ({ kit, iconUrl }) => samples(iconUrl).map((options) => kit.mark(options));
