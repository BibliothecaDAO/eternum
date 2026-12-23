import look from "../constants/kit-look.json";

export type SkinState = "rest" | "hover" | "pressed" | "chosen" | "off";
export type SurfaceName = keyof (typeof look)["surface"];
export type DiscName = keyof (typeof look)["disc"];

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
interface UiSkin {
  tone: (typeof look)["tone"];
  letters: Readonly<Record<string, SkinLetters>>;
  window: { rim: number; corner: number; inside: number };
  surface: Readonly<Record<SurfaceName, SkinFace>>;
  disc: Readonly<Record<DiscName, SkinFace>>;
  bar: { track: string; edge: string; ringTrack: string; fill: (typeof look)["bar"]["fill"] };
  switch: (typeof look)["switch"];
  count: { fill: readonly string[]; rim: string; ink: string };
  focus: string;
  title: (typeof look)["title"];
  shade: (typeof look)["shade"];
}

export const UI_SKIN = look as UiSkin;
