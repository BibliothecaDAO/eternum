export type HudCorner = "topLeft" | "top" | "topRight" | "bottomLeft" | "bottom" | "bottomRight";
export type Picked = "nothing" | "place" | "army" | "foe";

export const COMPUTER_EDGE = 16;

const SHOWS = {
  always: () => true,
  picked: (picked: Picked) => picked !== "nothing",
  nothingPicked: (picked: Picked) => picked === "nothing",
  armyPicked: (picked: Picked) => picked === "army",
  noFoePicked: (picked: Picked) => picked !== "foe",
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
  stock: { phone: seat("topLeft", 0), computer: seat("top", 0) },
  clock: { phone: seat("topLeft", 0), computer: seat("top", 0) },
  switch: { phone: null, computer: seat("bottomLeft", 0) },
  visitors: { phone: seat("topLeft", 2), computer: seat("topLeft", 2) },
  places: { phone: seat("bottom", 0), computer: seat("bottomRight", 0) },
  boss: { phone: seat("top", 3, "nothingPicked"), tablet: seat("topLeft", 1), computer: seat("top", 1) },
  watching: { phone: seat("top", 4), computer: seat("top", 2) },
  minimap: { phone: null, computer: seat("bottomLeft", 1) },
  armies: { phone: seat("bottom", 1), computer: seat("bottom", 0) },
  tray: { phone: seat("bottom", 2), tablet: seat("bottomRight", 2), computer: null },
  power: { phone: seat("bottom", 2, "noArmyPicked"), computer: seat("topLeft", 3) },
  visit: { phone: seat("bottom", 3), computer: seat("bottom", 1) },
  questCard: { phone: seat("top", 5), computer: seat("bottom", 2) },
  lesson: {
    phone: seat("top", 1, "noFoePicked"),
    tablet: seat("bottomLeft", 7, "noFoePicked"),
    computer: seat("bottom", 3, "noFoePicked"),
  },
  notice: { phone: seat("bottom", 6), tablet: seat("bottomLeft", 6), computer: seat("bottom", 4) },
  chat: { phone: null, computer: seat("bottomRight", 1) },
  sheet: { phone: seat("bottom", 4), computer: seat("topRight", 9) },
  realmCard: { phone: seat("top", 9), tablet: seat("topLeft", 9), computer: seat("topRight", 9) },
  today: { phone: seat("top", 9), computer: seat("top", 9) },
  menu: { phone: seat("top", 9), computer: seat("topRight", 9) },
} satisfies Record<string, HudSeatRow>;

export type HudGroup = keyof typeof HUD_SEATS;
export type HudSeats = Readonly<Record<HudGroup, HudSeatRow>>;
export const REALM_HUD_SEATS: HudSeats = {
  ...HUD_SEATS,
  lesson: { ...HUD_SEATS.lesson, computer: { ...HUD_SEATS.lesson.computer, at: "bottomLeft" } },
};

export type HudForm = "phone" | "tablet" | "sideways" | "desktop";

export const OPENED: ReadonlySet<HudGroup> = new Set(["sheet", "realmCard", "today", "menu"]);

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
  const replacesHand = form !== "desktop" && groups.some(({ group }) => group === "menu" || group === "tray");
  return groups.filter((one) => {
    if (replacesHand && one.group === "armies") return false;
    return OPENED.has(one.group) ? opened.includes(one) : !isCovered(one.seat);
  });
};
