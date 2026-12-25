import both from "../constants/kit/look.json";
import launcher from "../constants/kit/launcher/look.json";
import match from "../constants/kit/match/look.json";

export type SkinName = "launcher" | "match";
export const SKIN_STATES = ["rest", "hover", "pressed", "chosen", "off"] as const;
export type SkinState = (typeof SKIN_STATES)[number];
type LauncherSurface = keyof (typeof launcher)["surface"];
type MatchSurface = keyof (typeof match)["surface"];
type SharedSurface = keyof (typeof both)["surface"];
export type SurfaceName = SharedSurface | LauncherSurface | MatchSurface;
export type SurfacesOf<Given> = Readonly<Record<SharedSurface, Given>> &
  Readonly<Partial<Record<LauncherSurface | MatchSurface, Given>>>;
export type DiscName = keyof (typeof both)["disc"] | keyof (typeof launcher)["disc"];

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
  tone: (typeof both)["tone"] & (typeof launcher)["tone"];
  letters: Readonly<Record<string, SkinLetters>>;
  window: { rim: number; corner: number; inside: number };
  surface: SurfacesOf<SkinFace>;
  disc: Readonly<Record<DiscName, SkinFace>>;
  bar: { track: string; edge: string; ringTrack: string; fill: (typeof both)["bar"]["fill"] };
  switch: (typeof both)["switch"];
  count: { fill: readonly string[]; rim: string; ink: string };
  focus: string;
  title: (typeof both)["title"];
  shade: (typeof both)["shade"];
}

const skinWith = (own: typeof launcher | typeof match): UiSkin => ({
  ...both,
  tone: { ...both.tone, ...own.tone },
  letters: { ...both.letters, ...own.letters },
  window: own.window,
  surface: { ...both.surface, ...own.surface } as UiSkin["surface"],
  disc: { ...both.disc, ...own.disc } as UiSkin["disc"],
});

export const UI_SKINS: Readonly<Record<SkinName, UiSkin>> = {
  launcher: skinWith(launcher),
  match: skinWith(match),
};
