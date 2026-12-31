import design from "../../three/constants/kit/look.json";
import type { RealmLevels } from "@bibliothecadao/types";
import { HUD_SHEET, MIST_HEX, STOCK_HEX, VEIL_GOLD } from "../../tokens";
import { markUrl } from "../../utils/svg";
import homes from "./home-icons.json";
import type { IconMeaning } from "./icon-meaning";

const courtMark = (path: string, fill = design.tone.gold) => markUrl(path, fill);
const sun = courtMark(
  "M16 0l3 7 8-2-2 8 7 3-7 3 2 8-8-2-3 7-3-7-8 2 2-8-7-3 7-3-2-8 8 2zM16 8a8 8 0 1 0 .01 0M16 10a6 6 0 1 1-.01 0",
);
const attack = courtMark(
  "M2 2l7 2 15 15 3-3 3 3-4 4 5 5-3 3-5-5-4 4-3-3 3-3L4 9zM30 2l-2 7-7 7-5-5 7-7zM2 19l3-3 3 3 3-3 5 5-3 3 3 3-3 3-4-4-5 5-3-3 5-5z",
);
const defend = courtMark("M3 6l13-5 13 5-2 15-11 10L5 21zm4 3 2 10 7 7 7-7 2-10-9-4z");
const flag = courtMark("M4 2h3v28H4zM9 4h20l-6 7 6 7H9z");
const location = courtMark("M16 1a11 11 0 0 0-11 11q0 7 11 19 11-12 11-19A11 11 0 0 0 16 1M16 7a5 5 0 1 0 .01 0");
const navigation = courtMark("M16 1l14 29-14-7-14 7z");
const research = courtMark(
  "M2 5Q9 2 15 7V29Q9 24 2 26ZM30 5Q23 2 17 7V29Q23 24 30 26ZM5 9V11L12 13V11ZM5 15V17L12 19V17ZM20 11V13L27 11V9ZM20 17V19L27 17V15Z",
);
const swap = courtMark("M3 8h17V2l10 8-10 8v-6H3zm26 12H12v-6L2 22l10 8v-6h17z");

const keeps = [
  courtMark("M3 25 16 4l13 21H19l-3-10-3 10z"),
  courtMark("M3 13 16 3l13 10zM6 16h20v10h-7v-7h-6v7H6z"),
  courtMark("M4 8h5v5h4V8h6v5h4V8h5v9l-3 2v8h-6v-6a3 3 0 0 0-6 0v6H7v-8l-3-2z"),
  courtMark("M3 14l4-7 4 7v3h2V8l3-6 4 6v9h2v-3l4-7 3 7-2 12h-8v-6h-6v6H5z"),
] as const satisfies Record<RealmLevels, string>;

const labor = courtMark("M4 8l7-6 17 10-4 8-8-5-8 15-5-3 10-14z", STOCK_HEX.labor);
const wheat = courtMark(
  "M16 0q7 8 0 12-7-4 0-12M5 6q10 3 10 11Q6 16 5 6m22 0q-10 3-10 11Q26 16 27 6M5 15q10 3 10 10Q6 24 5 15m22 0q-10 3-10 10Q26 24 27 15M15 26h2v6h-2z",
  STOCK_HEX.wheat,
);
const pickaxe = courtMark("M6 6Q24 3 29 24l-10-9L8 28l-5-5 12-12z");
const realm = courtMark("M2 26V9l3 2 3-2v6h3V8l5-7 5 7v7h3V9l3 2 3-2v17l-11 4V20a3 3 0 0 0-6 0v10zM15 10v5h2v-5z");
const helmet = courtMark("M4 20V13a12 11 0 0 1 24 0v7l-8 7 2-10 5-4-9 2-2 14-2-14-9-2 5 4 2 10z");
const village = courtMark("M2 16l8-8 4 4 6-8 10 12h-3v9h-5v-6h-4v6H6v-9z");
const mine = courtMark("M2 23l8-16 5 5 5-9 10 20H21v-4a5 5 0 0 0-10 0v4z");

const ingot = (fill: string) => courtMark("M1 20l5-10h20l5 10-5 6H6zm7-7-2 5h20l-2-5z", fill);
const crystal = (fill: string) =>
  courtMark("M1 11l7-8h16l7 8-15 19zm5 2 8 11-3-11zm12 11 8-11h-5zM12 10h8l-4-5z", fill);
const strength = courtMark("M30 2l-2 8-12 12 4 4-3 3-5-5-6 6-4-4 6-6-5-5 3-3 4 4L22 4z");
const move = courtMark("M16 1l7 7h-5v6h6V9l7 7-7 7v-5h-6v6h5l-7 7-7-7h5v-6H8v5l-7-7 7-7v5h6V8H9z");
const beasts = courtMark("M3 6l9 5h8l9-5-3 15-10 8L6 21zm4 7 6 6v-4zm18 0-6 2v4z");
const map = courtMark("M1 22l10-15 4 6 6-10 10 19-9-6-4 3-6-6zM3 24l13 3 13-3-13 7z");
const explore = courtMark("M16 1a15 15 0 1 0 .01 0M16 4a12 12 0 1 0 .01 0M24 8l-5 11-11 5 5-11zm-8 5-3 3 3 3 3-3z");
const moon = courtMark("M19 2a14 14 0 1 0 11 19A13 13 0 0 1 19 2");
const skull = courtMark(
  "M3 17V9l7-7h12l7 7v11l-6 3v7h-4v-5h-2v5h-3v-5h-2v5H9v-7l-6-3zm4-6v6h6v-3zm18 0-6 3v3h6zm-9 6-3 5h6z",
);
const eye = courtMark("M1 16Q16-8 31 16 16 40 1 16M16 8a8 8 0 1 0 .01 0M16 12a4 4 0 1 0 .01 0");
const bow = courtMark("M2 25Q3 3 18 7L27 3l-2 9-2-3-14 15 4 3-11 3 2-10 3 2 13-14Q8 7 2 25M27 6q7 22-20 23Q28 24 27 6");
const architecture = courtMark("M1 11l15-10 15 10zM4 13h5v12H4zm10 0h4v12h-4zm9 0h5v12h-5zM2 27h28v3H2z");
const crown = courtMark("M2 7l8 6 6-11 6 11 8-6-4 15H6zm4 18h20v4H6zm10-13-3 5 3 3 3-3z");
export const marks: Partial<Record<IconMeaning, string>> = {
  veil: courtMark("M16 1Q36 14 19 31Q25 16 16 8Q7 16 13 31Q-4 14 16 1M16 14l3 8-3 8-3-8z"),
  paw: courtMark(
    "M16 14C11 14 4 22 5 26C6 31 12 28 16 28C20 28 26 31 27 26C28 22 21 14 16 14ZM1 13a3 4 0 1 0 6 0a3 4 0 1 0-6 0M8 7a3 5 0 1 0 6 0a3 5 0 1 0-6 0M18 7a3 5 0 1 0 6 0a3 5 0 1 0-6 0M25 13a3 4 0 1 0 6 0a3 4 0 1 0-6 0",
  ),
  "deploy-rim": courtMark("M16 3 29 16 16 29 3 16ZM16 5 27 16 16 27 5 16Z"),
  armory: courtMark(
    "M2 1l5 2 6 6-4 1-7-5zm28 0v4l-7 5-4-1 6-6zM5 12l11-3 11 3-2 9-9 8-9-8zm5 3 2 5 4 4 4-4 2-5-6 2zM2 22l3 2 3 3-2 2-1-1-3 3-2-2 3-3-2-2zm28 0 1 2-2 2 3 3-2 2-3-3-1 1-3-2 3-3z",
    STOCK_HEX.labor,
  ),
  "donkey-stable": courtMark(
    "M1 12 16 1l15 11-2 3-13-9-13 9zM3 16l4-3v14h18V13l4 3v15H3zM12 17Q9 15 10 10q5 2 5 6h2q0-4 5-6 1 5-2 7l1 6-2 2h-6l-2-2zm1 1v2h2v-2zm4 0v2h2v-2z",
    HUD_SHEET.warn,
  ),

  "pack-load": courtMark("M10 8V5q0-3 3-3h6q3 0 3 3v3h5l3 9h-11v-3h-6v3H2l3-9zm3 0h6V5h-6zM3 19h10v3h6v-3h10v10H3z"),
  architecture,
  "troop-capacity": courtMark("M2 5h5v5h5V5h8v5h5V5h5v11l-3 3v10h-8v-7a3 3 0 0 0-6 0v7H5V19l-3-3z"),
  "item-stamina-refill": courtMark(
    "M10 1h12v4H10zM12 7h8v3a11 11 0 1 1-8 0zM16 12l-6 10h5l-1 7 9-12h-6l3-5z",
    VEIL_GOLD,
  ),
  "item-oath-reroll": courtMark(
    "M12 0l9 5-9 5V7Q2 12 7 23Q-4 12 12 3zM20 32l-9-5 9-5v3q10-5 5-16 11 11-5 20zM16 9l6 6-6 8-6-8z",
    STOCK_HEX.fragments,
  ),
  "item-fill-relics": courtMark(
    "M16 0l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM3 8h4l4 4H5v5h22v-5h-6l4-4h4l2 4v5h-2v13H3V17H1v-5zM3 18h26v2H3zM12 20h8v5h-8z",
    HUD_SHEET.good,
  ),
  "map-army": helmet,
  "map-village": village,
  "hyperstructure-sign": courtMark("M5 18Q-2 27 14 22T27 8Q39 18 17 26T5 18M16 5a7 7 0 1 0 .01 0"),
  donkey: courtMark(
    "M3 30Q3 18 10 12Q3 9 2 1Q10 1 14 10L16 10Q14 4 19 0Q24 4 21 11L24 15L31 23L29 29L24 30L15 24L13 30ZM17 14L18 18L22 17L21 14ZM25 23V26H28V23Z",
  ),

  mine,
  "combat-blade": strength,
  "combat-bow": bow,
  "bane-world": courtMark(
    "M16 1a15 15 0 1 0 .01 0M5 13h5l3-7Q7 7 5 13m0 5q2 7 8 8l-3-8zm10-5h3l-2-6zm0 5 1 7 2-7zm5-12 3 7h4q-1-5-7-7m0 20q6-2 7-8h-4z",
  ),
  "bane-blood-moon": attack,
  "bane-mist-tide": move,
  "bane-ash-fall": wheat,
  "bane-altar-curse": beasts,
  "bane-stand": defend,
  "bane-lights": sun,
  "bane-cull": skull,
  "quest-pathfinders": explore,
  "quest-cartographers": map,
  "triumph-clear-mist": eye,
  "triumph-second-wind": move,
  "triumph-pale-moon": moon,
  "triumph-spoils": beasts,
  fields: wheat,
  tools: labor,
  drill: attack,
  rations: courtMark("M1 14h30l-5 12H6zM9 28h14v3H9zM8 11Q4 7 9 1q-1 6 3 10zm9 0Q13 7 18 1q-1 6 3 10z"),
  picks: pickaxe,
  "map-mine": mine,
  "map-realm": realm,
  "map-realm-0": keeps[0],
  "map-realm-1": keeps[1],
  "map-realm-2": keeps[2],
  "map-realm-3": keeps[3],
  village,
  army: helmet,
  troops: courtMark("M4 5l12-4 12 4-2 15-10 11L6 20zM16 5v21l7-8 1-10z"),

  stone: courtMark("M1 23l7-15 13-5 10 18-7 7H7zm6-3 9-9 5-4-10 4z"),
  wood: courtMark("M2 12L19 2l9 5-18 10zm0 3 7 5v10l-7-5zm10 5 18-11v10L12 30z"),
  fish: courtMark("M1 16Q12 1 24 13l7-6v18l-7-6Q12 31 1 16M10 12a2 2 0 1 0 .01 0"),
  build: labor,
  produce: wheat,
  lords: courtMark("M16 1l14 8v14l-14 8-14-8V9zm0 4L6 11v10l10 6 10-6V11zm-5 4h4v10h7v4H11z"),
  "s-a-t": courtMark("M16 1l14 27H2zm0 9-7 14h14z"),
  "final-seal": courtMark("M16 1l5 4 7 1-1 7 3 5-6 4-2 7-6-3-6 3-2-7-6-4 3-5-1-7 7-1zm0 6-7 8 7 8 7-8z"),
  dragonhide: courtMark("M3 3l8 3 5-5 5 5 8-3-4 11 4 11-9-1-4 7-4-7-9 1 4-11z"),
  hartwood: courtMark("M3 2l9 7 2-7 2 11 2-11 2 7 9-7-4 12-7 5v11h-4V19l-7-5z"),
  ironwood: courtMark("M16 1L4 16h6L1 25h13v6h4v-6h13l-9-9h6z"),
  ignium: courtMark("M16 1l6 13 5-6q10 18-11 23Q-5 26 5 8l5 6zm0 14-5 9 5 4 5-4z"),

  coal: ingot(HUD_SHEET.neutral),
  obsidian: ingot(MIST_HEX.light),
  copper: ingot(STOCK_HEX.labor),
  gold: ingot(STOCK_HEX.wheat),
  silver: ingot(HUD_SHEET.selected),
  mithral: ingot(STOCK_HEX.essence),
  "alchemical-silver": ingot(HUD_SHEET.good),
  "cold-iron": ingot(HUD_SHEET.ally),
  "deep-crystal": crystal(STOCK_HEX.fragments),
  ruby: crystal(HUD_SHEET.lethalLoss),
  diamonds: crystal(HUD_SHEET.selected),
  "twilight-quartz": crystal(MIST_HEX.light),
  "true-ice": crystal(STOCK_HEX.essence),
  adamantine: crystal(HUD_SHEET.good),
  sapphire: crystal(HUD_SHEET.ally),
  "ethereal-silica": crystal(HUD_SHEET.neutral),
  activity: courtMark("M1 14h7L14 1l5 19 3-6h9v4h-6l-7 13-5-19-3 6H1z"),
  anchor: courtMark(
    "M16 1a6 6 0 0 1 2 12v10l7-3-3-3h9l-3 9-2-3-10 8-10-8-2 3-3-9h9l-3 3 7 3V13a6 6 0 0 1 2-12M16 5a2 2 0 1 0 .01 0",
  ),
  "army-capacity": defend,
  "arrow-down": courtMark("M14 2v19l-8-7-3 3 13 14 13-14-3-3-8 7V2z"),
  "arrow-left": courtMark("M30 14H11l7-8-3-3L1 16l14 13 3-3-7-8h19z"),
  "arrow-right": courtMark("M2 14h19l-7-8 3-3 14 13-14 13-3-3 7-8H2z"),
  "arrow-up": courtMark("M14 30V11l-8 7-3-3L16 1l13 14-3 3-8-7v19z"),
  attack,
  automation: courtMark("M16 1l4 4-4 4-4-4zM4 13h24v14H4zm5 4v5h4v-5zm10 0v5h4v-5z"),
  backpack: courtMark("M4 29V13l4-6h3V2h10v5h3l4 6v16zm10-22h4V5h-4zm-5 9v9h14v-9zm2 3h10v2H11z"),
  book: research,
  bug: courtMark(
    "M7 2l3-1 3 4h6l3-4 3 1-4 6 3 4 6-2v4l-5 2v3l5 2v4l-6-2-5 7h-6l-5-7-6 2v-4l5-2v-3l-5-2v-4l6 2 3-4zm8 11v13h2V13z",
  ),
  calendar: courtMark("M3 6h5V2h4v4h8V2h4v4h5v23H3zm4 7v12h18V13zm3 3h5v5h-5z"),
  camera: courtMark("M2 8h7l3-5h8l3 5h7v19H2zm14 2a7 7 0 1 0 .01 0M16 13a4 4 0 1 0 .01 0"),
  chat: courtMark("M2 5h28v17h-9l-10 7v-7H2zM7 12v3h3v-3zm7 0v3h3v-3zm7 0v3h3v-3z"),
  check: courtMark("M2 16l4-4 7 7L27 5l3 3-17 19z"),
  "chevron-down": courtMark("M5 9l-3 3 14 14 14-14-3-3-11 10z"),
  "chevron-left": courtMark("M23 5l-3-3L6 16l14 14 3-3-10-11z"),
  "chevron-right": courtMark("M9 5l3-3 14 14-14 14-3-3 10-11z"),
  "chevron-up": courtMark("M5 23l-3-3L16 6l14 14-3 3-11-10z"),
  chronicles: research,
  claim: courtMark("M2 21h7l8-5 6 1-7 5 14-4-1 5-14 7-13-3zM16 1l6 7-6 7-6-7z"),
  clock: courtMark("M16 1a15 15 0 1 0 .01 0M16 5a11 11 0 1 0 .01 0M14 7h4v8l6 4-2 3-8-5z"),
  close: courtMark("M6 8l2-2 8 8 8-8 2 2-8 8 8 8-2 2-8-8-8 8-2-2 8-8z"),
  "cloud-lightning": courtMark(
    "M7 20a7 7 0 0 1 0-14q9-11 17 0a7 7 0 0 1 0 14h-2l4-7h-6l4-6h-9zm9-11h5l-4 6h6L9 31l4-11H8z",
  ),
  collapse: courtMark("M9 3h4v10H3V9h6zm10 0h4v6h6v4H19zM3 19h10v10H9v-6H3zm16 0h10v4h-6v6h-4z"),
  copy: courtMark("M10 2h19v21H10zm4 4v13h11V6zM3 9h4v17h14v4H3z"),
  crown,
  season: crown,
  defend,
  deploy: flag,
  "depth-1": courtMark("M16 2a14 14 0 1 0 14 17A12 12 0 0 1 16 2M23 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"),
  "depth-2": courtMark("M1 27l4-16 9-9 12 6 5 19h-9l-2-10-4-4-5 6-1 8zM9 10l3 5 3-8z"),
  "depth-3": courtMark("M1 4l15 7 15-7-5 9-10 5-10-5zM4 16l12 6 12-6-12 15z"),
  dice: courtMark("M3 3h26v26H3zm4 4v4h4V7zm7 7v4h4v-4zm7 7v4h4v-4z"),
  download: courtMark("M14 2h4v12h7l-9 10-9-10h7zM3 26h26v4H3z"),
  edit: courtMark("M4 21 21 4l7 7-17 17-9 2zm19-19 2-2 7 7-2 2z"),
  essence: courtMark("M16 1l4 10 8 4-2 9-10 7-10-7-2-9 8-4zm0 9-6 9 6 7 6-7z", STOCK_HEX.essence),
  exit: courtMark("M3 3h14v4H7v18h10v4H3zm17 4 11 9-11 9v-7H10v-4h10z"),
  expand: courtMark("M3 3h10v4H7v6H3zm16 0h10v10h-4V7h-6zM3 19h4v6h6v4H3zm22 0h4v10H19v-4h6z"),
  explore,
  "external-link": courtMark("M15 2h15v15l-6-6-10 10-3-3 10-10zM3 6h9v4H7v15h15v-5h4v9H3z"),
  eye,
  flag,
  flame: courtMark("M13 29Q0 22 8 11l2 6Q17 10 13 1q10 5 9 14l4-5q7 13-7 19l-3-12z"),
  fragment: courtMark("M16 0l6 9-6 22-6-22zM2 11l7 3 4 15-9-7zm28 0-7 3-4 15 9-7z", STOCK_HEX.fragments),
  gauge: courtMark("M2 25a15 15 0 1 1 28 0h-5a11 11 0 1 0-18 0zm10-2 12-11-7 14z"),
  guide: research,
  guild: courtMark("M1 4h30v4H1zM5 10h22v13l-11 8-11-8zm11 1-5 6 5 7 5-7z"),
  hash: courtMark("M10 2h4L9 30H5zm12 0h4l-5 28h-4zM3 9h26v4H3zm-1 11h26v4H2z"),
  health: courtMark("M16 30 3 16Q-4 1 10 3l6 5 6-5q14-2 7 13z"),
  help: courtMark("M6 10a10 9 0 1 1 16 7l-4 3v2h-5v-4l6-5a5 4 0 1 0-8-3zm10 14 3 3-3 4-4-4z"),
  hexagon: courtMark("M16 1l13 7v16l-13 7-13-7V8zm0 5-9 5v10l9 5 9-5V11z"),
  home: courtMark("M1 15 16 2l15 13h-5v14h-7V18h-6v11H6V15z"),
  hourglass: courtMark("M5 2h22v4h-2v5l-6 5 6 5v5h2v4H5v-4h2v-5l6-5-6-5V6H5zm5 4v4l6 5 6-5V6zm0 20h12l-6-6z"),
  info: courtMark("M16 1a15 15 0 1 0 .01 0M16 4a12 12 0 1 0 .01 0M14 8h4v4h-4zm0 6h4v10h-4z"),
  keeper: courtMark("M4 3h24v8l-9 5v14h-6V16l-9-5zm5 3v3l7 4 7-4V6z"),
  labor,
  layers: courtMark("M1 9l15-8 15 8-15 8zm0 5 15 7 15-7-3 6-12 5-12-5zm2 9 13 5 13-5-13 9z"),
  leaderboard: courtMark("M2 14h8v14H2zm10-11h8v25h-8zm10 16h8v9h-8z"),
  location,
  lock: courtMark(
    "M7 13V10a9 9 0 0 1 18 0v3h3v16H4V13zm4 0h10v-3a5 5 0 0 0-10 0zm5 3a3 3 0 0 0-2 5v4h4v-4a3 3 0 0 0-2-5z",
  ),
  mail: courtMark("M2 5h28v2L16 17 2 7zm0 6 14 10 14-10v16H2z"),
  map,
  menu: courtMark("M2 9l8 5 6-10 6 10 8-5-4 14H6zM6 25h20v3H6zM13 18l3 3 3-3-3-3z"),
  "merge-troops": courtMark("M3 29V19l11-8V8H8l8-8 8 8h-6v3l11 8v10h-5v-8l-8-6-8 6v8z"),
  military: attack,
  minus: courtMark("M5 14h22v4H5z"),
  monitor: courtMark("M1 3h30v20H18v3h6v3H8v-3h6v-3H1zm4 4v12h22V7z"),
  moon,
  mountain: courtMark("M1 28 15 2l6 11 4-6 6 21zM15 10l-5 9 5-2 5 2z"),
  move,
  music: courtMark("M10 6l18-5v20a6 5 0 1 1-4-5V9l-10 3v13a6 5 0 1 1-4-5z"),
  mute: courtMark("M2 11h6l9-8v26l-9-8H2zm18 2 2-2 3 3 3-3 2 2-3 3 3 3-2 2-3-3-3 3-2-2 3-3z"),
  navigation,
  "network-off": courtMark(
    "M2 4l3-3 26 26-3 3zM11 5Q22 2 31 10l-3 3Q23 8 16 9zM1 10l4-2 3 3-4 2zm5 6 5-2 4 4-6 2zm6 7q4-4 8 0l-4 6z",
  ),
  news: courtMark("M3 3h22v22h2V8h3v19l-2 2H5l-2-2zm4 5v6h6V8zm9 0v2h6V8zm0 4v2h6v-2zm-9 5v2h15v-2zm0 5v2h15v-2z"),
  notifications: courtMark("M2 24l4-6v-7q0-7 8-8V1h4v2q8 1 8 8v7l4 6zm9 2h10a5 5 0 0 1-10 0"),
  pause: courtMark("M6 4h7v24H6zm13 0h7v24h-7z"),
  people: courtMark(
    "M16 2a6 6 0 1 0 .01 0M7 29q0-13 9-13t9 13zM2 8h6v7H2zm28 0h-6v7h6zM1 25v-6l7-2-4 8zm30 0v-6l-7-2 4 8z",
  ),
  person: courtMark("M16 2a7 7 0 1 0 .01 0M3 29q0-11 13-11t13 11z"),
  pickaxe,
  pin: location,
  play: courtMark("M7 2l23 14L7 30z"),
  plus: courtMark("M14 5h4v9h9v4h-9v9h-4v-9H5v-4h9z"),
  poison: courtMark("M9 2h14v4h-3v4l9 13-3 6H6l-3-6 9-13V6H9zm6 4v5l-5 8h12l-5-8V6zm-4 15v4h4v-4z"),
  production: courtMark("M3 28V12l10 5V9l9 6V3h6v25zm4-8v4h4v-4zm8 0v4h4v-4z"),
  raid: courtMark("M1 5l10 4 5-7 5 7 10-4-4 13-5-5-6 16-6-16-5 5z"),
  refresh: courtMark("M28 2v12H16l5-5A9 9 0 1 0 25 18h5A14 14 0 1 1 24 6z"),
  relics: courtMark("M16 1l11 12-11 18L5 13zm0 7-5 6 5 10 5-10z"),
  research,
  reward: courtMark("M2 10h28v6H2zm2 8h10v12H4zm14 0h10v12H18zM16 6Q6-5 5 7l10 1h2l10-1Q26-5 16 6"),
  rocket: courtMark("M30 2Q29 19 18 21l-1 7-6 2 1-9-2-2-8 1 2-6 7-1Q15 3 30 2M21 8a3 3 0 1 0 .01 0M9 23l-2 6-6 2 3-6z"),
  route: courtMark(
    "M6 2a5 5 0 0 1 5 4h12a6 6 0 0 1 0 12H9a2 2 0 0 0 0 4h12a5 5 0 1 1 0 4H9a6 6 0 0 1 0-12h14a2 2 0 0 0 0-4H10A5 5 0 1 1 6 2",
  ),
  search: courtMark("M13 2a11 11 0 1 0 6 20l9 9 3-3-9-9A11 11 0 0 0 13 2M13 6a7 7 0 1 0 .01 0"),
  settings: courtMark(
    "M13 1h6l1 5 3 1 4-2 3 5-4 4v4l4 4-3 5-5-2-2 1-1 5h-6l-1-5-3-1-4 2-3-5 4-4v-4l-4-4 3-5 4 2 3-1zM16 10a6 6 0 1 0 .01 0",
  ),
  share: courtMark("M12 14l9-6a5 5 0 1 1 2 3l-10 6 9 5a5 5 0 1 1-2 3l-10-5a6 6 0 1 1 2-6z"),
  shepherd: courtMark("M8 10a9 9 0 1 1 12 9v11h-5V15a5 5 0 1 0-3-5z"),
  ship: courtMark("M14 1v18H2zm3 4 12 14H17zM1 22h30l-7 7H8z"),
  shop: courtMark("M4 3h24l3 10q-3 6-7 1-4 5-8 0-4 5-8 0-4 5-7-1zM4 18h4v7h6v-7h14v11H4zm14 2v5h6v-5z"),
  skins: courtMark("M3 3h26v3H3zM6 8h20v15l-10 7-10-7zm10 1-2 6-5 2 5 2 2 6 2-6 5-2-5-2z"),
  skip: courtMark("M3 4l18 12L3 28zm20 0h5v24h-5z"),
  skull,
  stamina: courtMark("M15 2h13L18 13h10L7 31l6-12H3z"),
  star: courtMark("M16 1l4 10 11 1-8 7 2 11-9-6-9 6 2-11-8-7 11-1z"),
  step: courtMark("M2 6l12 10L2 26zm14 0 13 10-13 10z"),
  strength,
  sun,
  swap,
  target: courtMark(
    "M14 1h4v3a12 12 0 0 1 10 10h3v4h-3a12 12 0 0 1-10 10v3h-4v-3A12 12 0 0 1 4 18H1v-4h3A12 12 0 0 1 14 4zM16 8a8 8 0 1 0 .01 0M16 12l4 4-4 4-4-4z",
  ),
  timer: courtMark("M10 1h12v3H10zm6 5a13 13 0 1 0 .01 0M16 10a9 9 0 1 0 .01 0M14 12h4v8h-4z"),
  trade: courtMark(
    "M14 2h4v4h12v3H18v17h7v4H7v-4h7V9H2V6h12zM1 21l6-11 6 11q-6 7-12 0m4-1h4l-2-5zm14 1 6-11 6 11q-6 7-12 0m4-1h4l-2-5z",
  ),
  transfer: swap,
  trash: courtMark("M11 2h10v3h8v4H3V5h8zM6 11h20l-2 19H8zm5 3 1 12h2V14zm7 0v12h2l1-12z"),
  travel: navigation,
  trees: courtMark("M11 1 1 18h6l-6 8h8v5h4v-5h7l-6-8h6zm12 4-4 7 5 9h-5l6 7h6l-5-9h5z"),
  unlock: courtMark("M7 13v-3a9 9 0 0 1 18 0h-4a5 5 0 0 0-10 0v3h17v16H4V13zm7 4v8h4v-8z"),
  upgrade: courtMark("M2 14 16 2l14 12-3 3-11-9-11 9zm0 12 14-12 14 12-3 3-11-9-11 9z"),
  victory: courtMark("M8 2h16v3h7q0 12-10 13l-3 3v4h6v4H8v-4h6v-4l-3-3Q1 17 1 5h7zm0 6H5q0 4 4 6zm16 0-1 6q4-2 4-6z"),
  video: courtMark("M2 6h18v20H2zm20 6 8-5v18l-8-5z"),
  volume: courtMark("M2 11h6l9-8v26l-9-8H2zm18-2q8 7 0 14v-5q2-2 0-4zm3-6q16 13 0 26v-4q10-9 0-18z"),
  warning: courtMark("M16 1 31 29H1zm-2 10 1 9h2l1-9zm0 12v4h4v-4z"),
  watch: courtMark(
    "M10 1h12l1 6a11 11 0 0 1 0 18l-1 6H10l-1-6A11 11 0 0 1 9 7zM16 8a8 8 0 1 0 .01 0M15 10h2v5l4 3-2 2-4-3z",
  ),
  waves: courtMark(
    "M1 8l8-4 14 4 8-4v5l-8 4-14-4-8 4zm0 9 8-4 14 4 8-4v5l-8 4-14-4-8 4zm0 9 8-4 14 4 8-4v5l-8 4-14-4-8 4z",
  ),
  wheat,
  wrench: courtMark("M29 3l-7 7-3-1-1-3 6-6Q11-1 12 12L1 24l7 7 12-12Q32 19 29 3"),

  archers: bow,
  scouts: courtMark("M3 20l5-6 2-7 8-2 3-4 1 6q10 6 6 22H9l8-12-10 7zM12 11l4 1v-3z"),
};

const emblems = {
  spire: courtMark("M16 1l7 14-4 9 10-6-4 7-9 5-9-5-4-7 10 6-4-9z"),

  well: courtMark(
    "M2 4h3V2h4v2h14V2h4v2h3v4h-3v10h-4V8h-6v4h3l-1 6h-6l-1-6h3V8H9v10H5V8H2zM2 20h28v4H2zM4 26h11v4H4zM17 26h11v4H17z",
  ),

  shrine: courtMark(
    "M4 23V13a12 12 0 0 1 24 0v10h-4V13a8 8 0 0 0-16 0v10zM16 7l4 5-4 6-4-6zM10 20h12v5H10zM2 27h28v3H2z",
  ),

  beasts,

  realm,

  portal: courtMark("M16 2a12 14 0 1 0 .01 0M16 7a7 9 0 1 0 .01 0M16 10l3 6-3 6-3-6z"),
  rift: courtMark("M5 10 18 2l-7 15h5L9 28l-6-8zm19-5 5 8-2 10-13 7 8-16h-5z"),
  bank: architecture,
  ruin: courtMark("M5 24V10l7-4v18zm10 0V13l4-3v14zm7 0V8l5 4v12zM4 26h24v3H4z"),
  camp: courtMark("M10 5l4-2 2 4 2-4 4 2-4 6 12 14H19l-3-9-3 9H2l12-14z"),

  "beast-troll": courtMark("M2 9l8 1 6-6 6 6 8-1-5 8v7l-9 4-9-4v-7zm6 4 5 5v-4zm16 0-5 1v4zM11 23h10l-5-3z"),
  "beast-wyvern": courtMark("M2 7l12 5 5-9 9 6-7 1-2 5 11-5-4 13-6-4-5 10-4-11-7 4z"),
  "beast-hydra": courtMark("M3 10l8-4-2 8-3-1 8 8V11l-3-3 5-6 5 6-3 3v10l8-8-3 1-2-8 8 4-2 10-11 10L5 20z"),
  "beast-wraith": courtMark("M4 26Q3 7 16 2q13 5 12 24l-7-4-5 8-5-8zM9 12l7 10 7-10z"),
  "beast-cyclops": courtMark("M4 19V9l9-4 3-4 3 4 9 4v10l-12 10zM6 14q10 10 20 0-10-11-20 0M16 11a3 3 0 1 0 .01 0"),
  "beast-ammit": courtMark("M3 15l11-3 4-7 3 4 7-2-2 15-9 6-3-5-9-3 13-2-14 1zm13-3 3 4 3-4z"),
  "beast-basilisk": courtMark("M6 11l3-8 5 5 7-5-1 5 8 7-12 1q-9 4 9 4-9 15-19 3l10 2Q2 19 13 13z"),
  "beast-dark-fey": courtMark("M2 6l11 6 3-8 3 8 11-6-3 11-7 1 7 4-6 5-5-7-5 7-6-5 7-4-7-1z"),
  "beast-balrog": courtMark("M4 4l8 8 4-11 4 11 8-8-2 16-10 10L6 20zm4 10 6 7v-5zm16 0-6 2v5z"),
  "beast-colossus": courtMark("M4 11l12-9 12 9-5 15-7 3-7-3zm4 1 3 5h10l3-5z"),
  "beast-warlock": courtMark("M2 18l6-5 4-9 12-1-6 5 5 6 7 4zm6 3h16l-8 9z"),
  "beast-banshee": courtMark("M2 21Q4 4 16 3q12 1 14 18l-7-4-7 13-7-13zm6-11 6 6v-5zm16 0-6 1v5zm-8 6-3 6h6z"),
  "beast-golem": courtMark("M3 20V10l8-6h10l8 6v10l-6 6H9zm4-9 4 6h3v-4zm18 0-7 2v4h3zM11 23h10l-5-3z"),
  "beast-kappa": courtMark("M3 9l7-5 6 4 6-4 7 5-4 13-9 6-9-6zm4 3 5 5v-5zm18 0h-5v5zm-9 4-6 5h12z"),
  "beast-tarrasque": courtMark("M2 18l5-9 4 3 5-10 4 9 6-4 4 13-9-4-2 11-5 2-3-13z"),
  "beast-lich": courtMark("M5 6l7 4 4-9 4 9 7-4v14l-6 2-1 6h-8l-1-6-6-2zm3 7v5h6v-3zm16 0-6 2v3h6z"),
  "beast-ettin": courtMark("M2 11l6-6 6 4v10l-7 2zm16-2 6-4 6 6-5 10-7-2zM7 24l9-3 9 3-9 5z"),
  "beast-kitsune": courtMark("M4 5l9 7h6l9-7-3 12 4 1-13 11-13-11 4-1zm4 9 6 8v-6zm16 0-6 2v6z"),
  "beast-minotaur": courtMark("M3 5q0 11 9 5h8q9 6 9-5 3 12-7 13l-2 10h-8l-2-10Q0 17 3 5M13 22h6v3h-6z"),
} satisfies Partial<Record<IconMeaning, string>> & Record<Extract<IconMeaning, `beast-${string}`>, string>;

export const compactMarks = new Map<string, string>(Object.entries(emblems));
for (const family of Object.values(homes)) {
  for (const [level, name] of Object.entries(family)) {
    if (family !== homes.realm) compactMarks.set(name, keeps[Number(level) as RealmLevels]);
  }
}
