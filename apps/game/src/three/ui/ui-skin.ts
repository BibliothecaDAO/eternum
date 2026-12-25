import launcher from "../constants/kit/launcher/look.json";
import match from "../constants/kit/match/look.json";

export type SkinName = "launcher" | "match";
export type SkinState = "rest" | "hover" | "pressed" | "chosen" | "off";
export type SurfaceName = keyof (typeof launcher)["surface"];
export type DiscName = keyof (typeof launcher)["disc"];

interface Worn {
  piece?: string;
  shown?: SkinState;
  letters?: string;
  fill?: string;
  fillTo?: string;
  line?: string;
  lineWidth?: number;
}
export interface SkinFace extends Worn {
  edge?: number;
  ends?: number;
  light?: string;
  sinks?: number;
  tall?: { over: number; piece: string };
  small?: { under: number; piece: string };
  states?: Partial<Record<SkinState, Worn>>;
}
interface SkinLetters {
  ink: string;
  muted: string;
  edges: readonly { color: string; radius: number; y: number }[];
}
export interface UiSkin {
  tone: (typeof launcher)["tone"];
  letters: Readonly<Record<string, SkinLetters>>;
  window: { rim: number; corner: number; inside: number };
  surface: Readonly<Record<SurfaceName, SkinFace>>;
  disc: Readonly<Record<DiscName, SkinFace>>;
  bar: { track: string; edge: string; ringTrack: string; fill: (typeof launcher)["bar"]["fill"] };
  switch: (typeof launcher)["switch"];
  count: { fill: readonly string[]; rim: string; ink: string };
  focus: string;
  title: (typeof launcher)["title"];
  shade: (typeof launcher)["shade"];
}

export const UI_SKINS: Readonly<Record<SkinName, UiSkin>> = {
  launcher: launcher as UiSkin,
  match: match as UiSkin,
};
