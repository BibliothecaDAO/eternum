import type { GameModeName } from "@bibliothecadao/types";

import type { FacetedPiece } from "./faceted-piece";
import blitz from "./blitz.json";
import blitzTitle from "./blitz-title.json";
import eternum from "./eternum.json";
import eternumTitle from "./eternum-title.json";
import frontier from "./frontier.json";
import frontierTitle from "./frontier-title.json";

type DrawnPieces = Readonly<Record<GameModeName, { pieces: readonly FacetedPiece[] }>>;

export const GAME_MARKS: DrawnPieces = { frontier: { pieces: [frontier.ring] }, blitz, eternum };
export const GAME_TITLES: DrawnPieces = { frontier: frontierTitle, blitz: blitzTitle, eternum: eternumTitle };

export const FRONTIER_STAR: FacetedPiece = frontier.star;
export const FRONTIER_FOG: readonly (readonly (readonly number[])[])[] = frontier.fog;
