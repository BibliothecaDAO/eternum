import design from "../../constants/kit/look.json";
import { TOOL_PENNANT_SIZE } from "@/tokens";
import { markUrl, drawnUrl } from "../../../utils/svg";
const { glass, hairline, metal, silk, glow } = design.court;
export const courtMark = (path: string, fill = "#ffdb8d") => markUrl(path, fill);

const banner = (top: string, edge: string, rim: number) =>
  drawnUrl(
    100,
    100,
    `
<defs><linearGradient id="cloth" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="#081622"/></linearGradient></defs>
<path d="M2 24L50 7L98 24V89L90 98H10L2 89Z" fill="url(#cloth)" stroke="${edge}" stroke-width="${rim}"/>`,
  );
const CLOTH = banner("#287774", "#779292", 2);
const CHOSEN = banner("#e59b3e", "#ffcd72", 4);
const SHADE = drawnUrl(
  100,
  100,
  `<defs><linearGradient id="veil" x2="0" y2="1"><stop offset=".14" stop-color="#061320" stop-opacity="0"/><stop offset=".48" stop-color="#061320"/></linearGradient></defs><path d="M4 20H96V88L89 96H11L4 88Z" fill="url(#veil)"/>`,
);
const POINTER = drawnUrl(20, 12, '<path d="M0 12H20L10 0Z" fill="#ffda8b"/>');
const PICKED = drawnUrl(20, 12, '<path d="M0 0H20L10 12Z" fill="#ffda8b"/>');
const DEPLOY = drawnUrl(
  80,
  80,
  '<path d="M40 2L78 40L40 78L2 40Z" fill="#061320" fill-opacity=".85" stroke="#d6b274"/><path d="M29 40H51M40 29V51" stroke="#ffdc8a" stroke-width="4"/>',
);

const SUN = courtMark(
  "M16 0l3 7 8-2-2 8 7 3-7 3 2 8-8-2-3 7-3-7-8 2 2-8-7-3 7-3-2-8 8 2zM16 8a8 8 0 1 0 .01 0M16 10a6 6 0 1 1-.01 0",
);
const hangShadow = (width: number) =>
  `<defs><linearGradient id="hang" x2="0" y2="1"><stop stop-color="#020911" stop-opacity=".55"/><stop offset="1" stop-color="#020911" stop-opacity="0"/></linearGradient></defs><rect width="${width}" height="10" fill="url(#hang)"/>`;
const pennant = (width: number, height: number) =>
  drawnUrl(
    width,
    height,
    `<defs>
<linearGradient id="gold" x2="1" y2=".35"><stop stop-color="${metal.start}"/><stop offset=".5" stop-color="${metal.light}"/><stop offset="1" stop-color="${metal.end}"/></linearGradient>
<radialGradient id="silk" cx=".5" cy="0" r=".72"><stop stop-color="${silk.top}"/><stop offset="1" stop-color="${silk.foot}"/></radialGradient>
<radialGradient id="sun"><stop stop-color="${glow.color}" stop-opacity="${glow.alpha}"/><stop offset="1" stop-color="${glow.color}" stop-opacity="0"/></radialGradient>
</defs>
<g transform="scale(${width / 114} ${height / 117})">
<path d="M0 0H114V98L57 117L0 98Z" fill="url(#gold)"/>
<path d="M2 0H112V96L57 114L2 96Z" fill="url(#silk)"/>
<circle cx="57" cy="27" r="29" fill="url(#sun)"/></g>${height === toolHeight ? hangShadow(width) : ""}`,
  );

const supply = (path: string, line: string, width = 398, height = 64) =>
  drawnUrl(
    width,
    height,
    `<defs><linearGradient id="ink" x2="0" y2="1"><stop stop-color="${glass.top}" stop-opacity="${glass.topAlpha}"/><stop offset="1" stop-color="${glass.foot}" stop-opacity="${glass.footAlpha}"/></linearGradient></defs>
<path d="${path}" fill="url(#ink)"/><path d="${line}" fill="none" stroke="${hairline.color}" stroke-opacity="${hairline.alpha}"/>${height === toolHeight ? hangShadow(width) : ""}`,
  );

const { height: toolHeight } = TOOL_PENNANT_SIZE;

export const courtArt = {
  CLOTH,
  CHOSEN,
  PICKED,
  POINTER,
  DEPLOY,
  SHADE,
  SUN,
  PENNANT: pennant(114, 117),
  PHONE_PENNANT: pennant(80, 98),
  tool: (toolWidth: number, active: boolean) =>
    active
      ? pennant(toolWidth, toolHeight)
      : supply(
          `M0 0H${toolWidth}V70L${toolWidth / 2} ${toolHeight}L0 70Z`,
          `M${toolWidth - 0.5} 0V70L${toolWidth / 2} ${toolHeight - 0.5}L.5 70V0`,
          toolWidth,
          toolHeight,
        ),
  FOOT_GLOW: drawnUrl(
    100,
    64,
    `<defs><radialGradient id="warm" cx=".5" cy="1" r=".65"><stop stop-color="#efab3f" stop-opacity=".28"/><stop offset="1" stop-color="#efab3f" stop-opacity="0"/></radialGradient></defs><path fill="url(#warm)" d="M0 0H100V64H0Z"/>`,
  ),
  STORES: supply("M0 0H398V64H36Z", "M36 63.5H398"),
  TROOPS: supply("M0 0H398L362 64H0Z", "M0 63.5H362"),
  BAND: supply("M0 0H398V64H0Z", "M0 63.5H398"),
};

const PLACES = {
  chat: courtMark("M2 5h28v17h-9l-10 7v-7H2zM7 12v3h3v-3zm7 0v3h3v-3zm7 0v3h3v-3z"),
  shop: courtMark("M4 3h24l3 10q-3 6-7 1-4 5-8 0-4 5-8 0-4 5-7-1zM4 18h4v7h6v-7h14v11H4zm14 2v5h6v-5z"),
  season: courtMark("M2 7l8 6 6-11 6 11 8-6-4 15H6zm4 18h20v4H6zm10-13-3 5 3 3 3-3z"),
  skins: courtMark("M3 3h26v3H3zM6 8h20v15l-10 7-10-7zm10 1-2 6-5 2 5 2 2 6 2-6 5-2-5-2z"),
  inbox: courtMark("M2 5h28v2L16 17 2 7zm0 6 14 10 14-10v16H2z"),
  settings: courtMark(
    "M13 1h6l1 5 3 1 4-2 3 5-4 4v4l4 4-3 5-5-2-2 1-1 5h-6l-1-5-3-1-4 2-3-5 4-4v-4l-4-4 3-5 4 2 3-1zM16 10a6 6 0 1 0 .01 0",
  ),
  about: courtMark("M16 1a15 15 0 1 0 .01 0M16 4a12 12 0 1 0 .01 0M14 8h4v4h-4zm0 6h4v10h-4z"),
  veil: courtMark("M16 1Q36 14 19 31Q25 16 16 8Q7 16 13 31Q-4 14 16 1M16 14l3 8-3 8-3-8z"),
} as const;
export const placePicture = (place: keyof typeof PLACES): string => PLACES[place];
