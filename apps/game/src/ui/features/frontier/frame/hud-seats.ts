export type HudCorner = "topLeft" | "top" | "topRight" | "bottomLeft" | "bottom" | "bottomRight";
export type Picked = "nothing" | "place" | "army";

const SHOWS = {
  always: () => true,
  picked: (picked: Picked) => picked !== "nothing",
  nothingPicked: (picked: Picked) => picked === "nothing",
  armyPicked: (picked: Picked) => picked === "army",
  noArmyPicked: (picked: Picked) => picked !== "army",
};

export interface HudSeat {
  at: HudCorner;
  line: number;
  when: keyof typeof SHOWS;
}

interface HudSeatRow {
  phone: HudSeat | null;
  tablet?: HudSeat;
  computer: HudSeat | null;
}

const seat = (at: HudCorner, line: number, when: HudSeat["when"] = "always"): HudSeat => ({ at, line, when });

export const HUD_SEATS = {
  stock: { phone: seat("topLeft", 0), computer: seat("topLeft", 0) },
  fragments: { phone: seat("topRight", 0), computer: null },
  clock: { phone: seat("topRight", 0), computer: seat("top", 0) },
  menu: { phone: seat("topRight", 0), computer: null },
  realm: { phone: null, computer: seat("topLeft", 1) },
  boons: { phone: seat("topRight", 2), computer: seat("topLeft", 1) },
  quest: { phone: seat("topRight", 2), computer: seat("top", 0) },
  visitors: { phone: seat("topLeft", 2), computer: seat("top", 0) },
  places: { phone: seat("bottom", 0), computer: seat("topRight", 0) },
  boss: { phone: seat("top", 1), tablet: seat("topLeft", 1), computer: seat("top", 1) },
  watching: { phone: seat("top", 4), computer: seat("top", 2) },
  minimap: { phone: null, computer: seat("bottomLeft", 0) },
  armies: { phone: seat("bottom", 1, "noArmyPicked"), computer: seat("bottom", 0) },
  tray: { phone: seat("bottom", 1, "armyPicked"), tablet: seat("bottomRight", 1, "armyPicked"), computer: null },
  power: { phone: seat("bottom", 2, "noArmyPicked"), computer: seat("topLeft", 2) },
  visit: { phone: seat("bottom", 3), computer: seat("bottom", 1) },
  questCard: { phone: seat("top", 5), computer: seat("bottom", 2) },
  lesson: { phone: seat("topLeft", 3), tablet: seat("bottomLeft", 6), computer: seat("bottom", 3) },
  notice: { phone: seat("bottom", 5), tablet: seat("bottomLeft", 5), computer: seat("bottom", 4) },
  chatStrip: { phone: null, computer: seat("bottomRight", 0) },
  chat: { phone: null, computer: seat("bottomRight", 1) },
  sheet: { phone: seat("bottom", 4), computer: seat("topRight", 9) },
  realmCard: { phone: seat("top", 9), tablet: seat("topLeft", 9), computer: seat("topRight", 9) },
  today: { phone: seat("top", 9), computer: seat("top", 9) },
} satisfies Record<string, HudSeatRow>;

export type HudGroup = keyof typeof HUD_SEATS;
export type HudSeats = Readonly<Record<HudGroup, HudSeatRow>>;
export type HudForm = "phone" | "tablet" | "sideways" | "desktop";

export const OPENED: ReadonlySet<HudGroup> = new Set(["sheet", "realmCard", "today"]);

interface Seated {
  group: HudGroup;
  seat: HudSeat;
}

const seatOn = (form: HudForm, row: HudSeatRow): HudSeat | null => {
  if (form === "desktop") return row.computer;
  return (form === "tablet" && row.tablet) || row.phone;
};

export const isAtTheTop = ({ at }: HudSeat): boolean => at.startsWith("top");
export const sideOf = ({ at }: HudSeat): "left" | "middle" | "right" =>
  at.endsWith("Left") ? "left" : at.endsWith("Right") ? "right" : "middle";

const sharesRoom = (form: HudForm, one: HudSeat, other: HudSeat): boolean =>
  form === "desktop" ? one.at === other.at : isAtTheTop(one) === isAtTheTop(other);

export const seatOf = (form: HudForm, group: HudGroup, seats: HudSeats = HUD_SEATS): HudSeat | null =>
  seatOn(form, seats[group]);

export const seated = (
  form: HudForm,
  { stands, picked, coveredByWeb }: { stands: (group: HudGroup) => boolean; picked: Picked; coveredByWeb: boolean },
  seats: HudSeats = HUD_SEATS,
): Seated[] => {
  const groups = (Object.keys(seats) as HudGroup[]).flatMap((group) => {
    const at = seatOf(form, group, seats);
    return at && stands(group) && SHOWS[at.when](picked) ? [{ group, seat: at }] : [];
  });
  const opened = groups
    .filter(({ group }) => OPENED.has(group))
    .filter(({ seat }, index, all) => all.findIndex((other) => sharesRoom(form, other.seat, seat)) === index);
  const webSheet = coveredByWeb && form !== "desktop" ? seatOf(form, "sheet", seats) : null;
  const covers = [...opened.map(({ seat }) => seat), ...(webSheet ? [webSheet] : [])];
  const isCovered = (at: HudSeat) =>
    at.line > 0 && covers.some((cover) => sharesRoom(form, cover, at) && at.line < cover.line);
  return groups.filter((one) => (OPENED.has(one.group) ? opened.includes(one) : !isCovered(one.seat)));
};
