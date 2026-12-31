import design from "../../constants/kit/look.json";
import { TOOL_PENNANT_SIZE } from "@/tokens";
import { SUN_PATH } from "../../constants/kit-pictures";
import { markUrl, drawnUrl } from "../../../utils/svg";
import { image } from "../ui-node";

const {
  glass,
  hairline,
  metal,
  silk,
  glow,
  banner: cloth,
  offerSilk,
  veil,
  deployEdge,
  hangShadow: shadow,
  footGlow,
} = design.court;
export const courtMark = (path: string, fill = design.tone.gold) => markUrl(path, fill);

const banner = (top: string, edge: string, rim: number) =>
  drawnUrl(
    100,
    100,
    `
<defs><linearGradient id="cloth" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${cloth.foot}"/></linearGradient></defs>
<path d="M2 24L50 7L98 24V89L90 98H10L2 89Z" fill="url(#cloth)" stroke="${edge}" stroke-width="${rim}"/>`,
  );
const CLOTH = banner(cloth.top, cloth.edge, 2);
const CHOSEN = banner(cloth.chosen, cloth.chosenEdge, 4);
const SHADE = drawnUrl(
  100,
  100,
  `<defs><linearGradient id="veil" x2="0" y2="1"><stop offset=".14" stop-color="${veil}" stop-opacity="0"/><stop offset=".48" stop-color="${veil}"/></linearGradient></defs><path d="M4 20H96V88L89 96H11L4 88Z" fill="url(#veil)"/>`,
);
const POINTER = drawnUrl(20, 12, `<path d="M0 12H20L10 0Z" fill="${design.tone.gold}"/>`);
const PICKED = drawnUrl(20, 12, `<path d="M0 0H20L10 12Z" fill="${design.tone.gold}"/>`);
const DEPLOY = drawnUrl(
  80,
  80,
  `<path d="M40 2L78 40L40 78L2 40Z" fill="${veil}" fill-opacity=".85" stroke="${deployEdge}"/><path d="M29 40H51M40 29V51" stroke="${design.tone.gold}" stroke-width="4"/>`,
);

export type OfferBanner = ReturnType<typeof offerBanner>;

export const offerBanner = (w: number, narrow: boolean) => {
  const h = narrow ? 136 : 392;
  const crestSize = narrow ? 64 : 120;
  const crestInset = narrow ? 16 : 34;
  const center = crestInset + crestSize / 2;
  const x = narrow ? center : w / 2;
  const y = narrow ? h / 2 : center;
  const r = narrow ? 35 : 65;
  const outline = narrow
    ? `M1 12L12 1H${w - 16}L${w - 1} ${h / 2}L${w - 16} ${h - 1}H12L1 ${h - 12}Z`
    : `M1 16L16 1H${w - 16}L${w - 1} 16V${h - 38}L${w / 2} ${h - 2}L1 ${h - 38}Z`;
  const sheen = image(
    drawnUrl(
      w,
      h,
      `<defs><linearGradient id="shine" x2="1" y2=".6"><stop stop-color="${metal.start}" stop-opacity=".1"/><stop offset=".5" stop-color="${metal.light}" stop-opacity=".88"/><stop offset="1" stop-color="${metal.end}" stop-opacity=".1"/></linearGradient></defs><path d="${outline}" fill="url(#shine)"/>`,
    ),
    w,
    { height: h },
  );
  const fabric = (lit: boolean) => {
    const spokes = Array.from(
      { length: 24 },
      (_, i) => `<path transform="rotate(${i * 15})" d="M-3 -${r}L0 -${r + (i % 2 ? 10 : 22)}L3 -${r}Z"/>`,
    ).join("");
    return image(
      drawnUrl(
        w,
        h,
        `<defs>
    <linearGradient id="metal" x2=".4" y2="1"><stop stop-color="${lit ? metal.light : metal.start}"/><stop offset=".34" stop-color="${lit ? metal.end : metal.start}"/><stop offset=".58" stop-color="${lit ? design.focus : metal.start}"/><stop offset=".92" stop-color="${metal.start}"/><stop offset="1" stop-color="${lit ? metal.light : metal.start}"/></linearGradient>
    <linearGradient id="cloth" x2="0" y2="1"><stop stop-color="${lit ? offerSilk : glass.foot}"/><stop offset="1" stop-color="${lit ? silk.foot : design.shade.foot}"/></linearGradient>
    <radialGradient id="halo" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r * 2.7}"><stop stop-color="${lit ? metal.light : design.tone.raised}"/><stop offset="1" stop-color="${lit ? glow.color : glass.top}" stop-opacity="0"/></radialGradient>
    <clipPath id="cut"><path d="${outline}"/></clipPath></defs>
    <g clip-path="url(#cut)"><path d="${outline}" fill="url(#cloth)"/><path d="${outline}" fill="url(#halo)" stroke="url(#metal)" stroke-width="${lit ? 7 : 3}"/>
    <path d="${outline}" transform="translate(7 7) scale(${1 - 14 / w} ${1 - 14 / h})" stroke="url(#metal)" stroke-opacity=".65" fill="none"/>
    <g transform="translate(${x} ${y})" fill="url(#metal)">${lit ? spokes : ""}
    <circle r="${r}" fill="${design.bar.track}" stroke="url(#metal)" stroke-width="${lit ? 4 : 1}"/>
    <circle r="${r - 5}" fill="none" stroke="url(#metal)" stroke-opacity=".6"/></g>
    <path fill="url(#metal)" opacity="${narrow ? 0 : 1}" d="M0 0h46L16 9L0 44ZM${w} 0h-46l30 9 16 35ZM${x} ${h - 34}l10 12-10 14-10-14Z"/></g>`,
      ),
      w,
      { height: h },
    );
  };
  return { narrow, height: h, crestInset, crestSize, sheen, silk: fabric(true), glass: fabric(false) };
};

const hangShadow = (width: number) =>
  `<defs><linearGradient id="hang" x2="0" y2="1"><stop stop-color="${shadow}" stop-opacity=".55"/><stop offset="1" stop-color="${shadow}" stop-opacity="0"/></linearGradient></defs><rect width="${width}" height="10" fill="url(#hang)"/>`;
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
  SUN: courtMark(SUN_PATH, design.tone.gold),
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
    `<defs><radialGradient id="warm" cx=".5" cy="1" r=".65"><stop stop-color="${footGlow}" stop-opacity=".28"/><stop offset="1" stop-color="${footGlow}" stop-opacity="0"/></radialGradient></defs><path fill="url(#warm)" d="M0 0H100V64H0Z"/>`,
  ),
  STORES: supply("M0 0H398V64H36Z", "M36 63.5H398"),
  TROOPS: supply("M0 0H398L362 64H0Z", "M0 63.5H362"),
  BAND: supply("M0 0H398V64H0Z", "M0 63.5H398"),
};
