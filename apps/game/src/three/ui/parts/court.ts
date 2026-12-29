import { drawnUrl } from "./drawn";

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
const PICKED = drawnUrl(20, 12, '<path d="M0 0H20L10 12Z" fill="#ffda8b"/>');
const DEPLOY = drawnUrl(
  80,
  80,
  '<path d="M40 2L78 40L40 78L2 40Z" fill="#061320" fill-opacity=".85" stroke="#d6b274"/><path d="M29 40H51M40 29V51" stroke="#ffdc8a" stroke-width="4"/>',
);

export const courtMark = (path: string, fill = "#ffdb8d") =>
  drawnUrl(32, 32, `<path fill="${fill}" fill-rule="evenodd" d="${path}"/>`);
const SUN = courtMark(
  "M16 0l3 7 8-2-2 8 7 3-7 3 2 8-8-2-3 7-3-7-8 2 2-8-7-3 7-3-2-8 8 2zM16 8a8 8 0 1 0 .01 0M16 10a6 6 0 1 1-.01 0",
);
const PENNANT = drawnUrl(
  80,
  98,
  `<defs><linearGradient id="silk" x2="1" y2="1"><stop stop-color="#903f32"/><stop offset="1" stop-color="#341426"/></linearGradient></defs><path d="M1 -2V82L40 97L79 82V-2" fill="url(#silk)" stroke="#d7ae6a" stroke-width="2"/>`,
);

export const courtArt = { CLOTH, CHOSEN, PICKED, DEPLOY, SHADE, SUN, PENNANT };
