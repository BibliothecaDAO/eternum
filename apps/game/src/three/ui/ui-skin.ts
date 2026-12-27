import design from "../constants/kit/look.json";
import type { TileFace } from "./ui-tile-pen";

export type SkinState = "rest" | "hover" | "pressed" | "chosen" | "off";
export type SurfaceName = keyof typeof design.surface;
export type SurfacesOf<Given> = Readonly<Record<SurfaceName, Given>>;
export type DiscName = keyof typeof design.disc;

interface Worn {
  tile?: TileFace;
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
  states?: Partial<Record<SkinState, Worn>>;
}
interface SkinLetters {
  ink: string;
  muted: string;
  edges: readonly { color: string; radius: number; y: number }[];
}
export interface UiSkin {
  tone: (typeof design)["tone"];
  letters: Readonly<Record<string, SkinLetters>>;
  window: { rim: number; corner: number; inside: number };
  surface: SurfacesOf<SkinFace>;
  disc: Readonly<Record<DiscName, SkinFace>>;
  bar: { track: string; edge: string; ringTrack: string; fill: (typeof design)["bar"]["fill"] };
  switch: (typeof design)["switch"];
  count: { fill: readonly string[]; rim: string; ink: string };
  focus: string;
  title: (typeof design)["title"];
  shade: (typeof design)["shade"];
}

export const UI_SKIN = design as UiSkin;
