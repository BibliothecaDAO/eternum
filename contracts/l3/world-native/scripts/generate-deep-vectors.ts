import { writeFileSync } from "node:fs";
import { deepSites, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { hash, shortString } from "starknet";
import { frontierSeasonOnePreset } from "../../../../config/source/frontier/season-one";
import releaseDefinition from "../schema/release-definition.json";

type Axial = readonly [number, number];
interface Slot {
  ring: number;
  corner: number;
  step: number;
}

const deep = frontierSeasonOnePreset.deep!;
const race = frontierSeasonOnePreset.race!;
const largestSize = deep.sizes.length;
const worldSpacing = releaseDefinition.definition.settlement.spacing;
const testSpacings = [100, 1024];
const directions: Axial[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];
const gateCorners = [3, 5, 0, 2];
const pointsByArrangement = [
  [0, 1, 2, 3],
  [0, 1, 3, 2],
  [0, 2, 1, 3],
  [0, 3, 1, 2],
  [0, 2, 3, 1],
  [0, 3, 2, 1],
];
const mirrorFlips = [0, 1, 3, 2];
const seatBagDays = 6;
const vectorOffset = 36;
const setupRoot = 20n;

const write = (name: string, felts: readonly (bigint | number | boolean)[]) =>
  writeFileSync(
    new URL(`../tests/fixtures/${name}`, import.meta.url),
    felts.map((felt) => BigInt(felt).toString()).join("\n") + "\n",
  );

write("deep-map-sites.txt", siteVectors());
write("deep-map-days.txt", dayVectors());
write("deep-map-arrivals.txt", arrivalVectors());
write("deep-map-crowd.txt", crowdVector());
write("deep-map-jump.txt", jumpVector());
write("deep-map-finish.txt", finishVectors());
write("deep-map-poison.txt", poisonVectors());

function siteCount(size: number): number {
  return deep.sizes[size - 1]!.reduce((total, ring) => total + setOf(ring).length, 0);
}

function setOf(ring: (typeof deep.sizes)[number][number]): number[] {
  return deepSites.flatMap(({ id, key }) => Array<number>(ring.sites[key] ?? 0).fill(id));
}

function siteSlots(): (Slot & { size: number })[] {
  const slots = [{ ring: 0, corner: 0, step: 0, size: 1 }];
  const corners = (ring: number, size: number) => {
    for (let corner = 0; corner < 6; corner++) slots.push({ ring, corner, step: 0, size });
  };
  corners(1, 1);
  corners(2, 1);
  for (let size = 2; size <= largestSize; size++) {
    for (let corner = 0; corner < 6; corner++)
      for (let step = 1; step < size; step++) slots.push({ ring: size, corner, step, size });
    corners(size + 1, size);
  }
  return slots;
}

function walk([q, r]: Axial, direction: number, steps: number): Axial {
  const [dq, dr] = directions[direction % 6]!;
  return [q + dq * steps, r + dr * steps];
}

function onRing(radius: number, corner: number, step: number): Axial {
  return walk(walk([0, 0], corner, radius), corner + 2, step);
}

function distance([q, r]: Axial, [oq, or]: Axial = [0, 0]): number {
  return Math.max(Math.abs(q - oq), Math.abs(r - or), Math.abs(q - oq + r - or));
}

function placeOf({ ring, corner, step }: Slot): Axial {
  return onRing(ring * deep.ringSpacing, corner, step * deep.ringSpacing);
}

function gateRadius(size: number): number {
  return deep.ringSpacing * (size + 2);
}

function gateOf(size: number, point: number): Axial {
  const radius = gateRadius(size);
  const along = point % 2 === 0 ? Math.floor(radius / 2) : Math.ceil(radius / 2);
  return onRing(radius, gateCorners[point]!, along);
}

function tileOf([q, r]: Axial, spacing: number): [number, number] {
  const heart = { x: Math.floor(spacing / 2), y: spacing * 3 + Math.floor(spacing / 2) };
  const y = heart.y + r;
  return [heart.x + q + Math.ceil(y / 2) - Math.ceil(heart.y / 2), y];
}

function shifted([q, r]: Axial): [number, number] {
  return [q + vectorOffset, r + vectorOffset];
}

function siteVectors() {
  const slots = siteSlots();
  const sites = slots.flatMap((slot, index) => {
    const place = placeOf(slot);
    return [
      index,
      slot.ring,
      slot.corner,
      slot.step,
      slot.size,
      ...place,
      ...testSpacings.flatMap((each) => tileOf(place, each)),
    ];
  });
  const gates = sizesAndPoints().flatMap(({ size, point }) => [
    size,
    point,
    ...testSpacings.flatMap((each) => tileOf(gateOf(size, point), each)),
  ]);
  return [slots.length, ...sites, sizesAndPoints().length, ...gates].map(asFelt);
}

function sizesAndPoints() {
  return deep.sizes.flatMap((_, index) => gateCorners.map((_, point) => ({ size: index + 1, point })));
}

function asFelt(value: number): bigint {
  return value < 0 ? BigInt(value) + (1n << 251n) + 17n * (1n << 192n) + 1n : BigInt(value);
}

function poseidon(fields: readonly (bigint | number)[]): bigint {
  return BigInt(hash.computePoseidonHashOnElements(fields.map(BigInt)));
}

function words(value: bigint): [bigint, bigint] {
  return [value & ((1n << 128n) - 1n), value >> 128n];
}

function seatDraw(root: bigint, game: number, day: number): bigint {
  return poseidon([...words(root), game, BigInt(shortString.encodeShortString("deep seats")), day]);
}

function ringDraw(root: bigint, game: number, ring: number, day: number): bigint {
  return poseidon([...words(root), game, ring, day]);
}

function seat(draw: bigint, mask: number) {
  const free = pointsByArrangement.map((_, index) => index).filter((index) => (mask & (1 << index)) === 0);
  const count = BigInt(free.length);
  return { arrangement: free[Number(draw % count)]!, mirror: Number((draw / count) % 4n) };
}

function pointsOf({ arrangement, mirror }: { arrangement: number; mirror: number }): number[] {
  return pointsByArrangement[arrangement]!.map((point) => point ^ mirrorFlips[mirror]!);
}

function shuffled(set: readonly number[], draw: bigint): number[] {
  const kinds = [...set];
  let left = draw;
  for (let index = kinds.length - 1; index > 0; index--) {
    const radix = BigInt(index + 1);
    const other = Number(left % radix);
    left /= radix;
    [kinds[index], kinds[other]] = [kinds[other]!, kinds[index]!];
  }
  return kinds;
}

function kindsOf(root: bigint, game: number, day: number, size: number): number[] {
  const rings = deep.sizes[size - 1]!.map((ring, index) => shuffled(setOf(ring), ringDraw(root, game, index, day)));
  return siteSlots()
    .slice(0, siteCount(size))
    .map(({ ring, corner, step }) => rings[ring]![ring <= size ? corner * ring + step : corner]!);
}

function dayVectors() {
  const [low, high] = [0x1234, 0x5678];
  const label = BigInt(shortString.encodeShortString("deep seats"));
  const inputs = [[], [1], [1, 2], [1, 2, 3], [low, high, 7, label, 3], [high, low, 7, label, 3], [low, high, 7, 2, 3]];
  const hashes = inputs.flatMap((input) => [input.length, ...input, poseidon(input)]);
  const growth = deep.growth[0]!;
  const days = [
    ...playedDays(7, [
      { day: 0, entries: 0 },
      { day: 1, entries: growth - 1 },
      { day: 2, entries: growth },
      { day: 2, entries: 0, retry: true },
      { day: 4, entries: 0 },
      { day: 5, entries: growth - 1 },
      { day: 6, entries: 0 },
      { day: 7, entries: 2 * growth },
      { day: 12, entries: 0 },
    ]),
    ...playedDays(8, [
      { day: 0, entries: 0 },
      { day: 1, entries: 2 * growth },
      ...[2, 3, 4, 5, 6].map((day) => ({ day, entries: 0 })),
    ]),
  ];
  return [inputs.length, ...hashes, days.length, ...days.flat()];
}

function playedDays(game: number, plan: { day: number; entries: number; retry?: boolean }[]) {
  const bags = new Map<number, number>();
  let size = 1;
  let root = 0n;
  let last: ReturnType<typeof seat> | undefined;
  return plan.map(({ day, entries, retry }, index) => {
    const incoming = poseidon([game, day, index]);
    const bag = Math.floor(day / seatBagDays);
    const prior = bags.get(bag) ?? 0;
    if (!retry) {
      root = incoming;
      if (day > 0) size = Math.max(size, sizeAfter(entries));
      last = seat(seatDraw(root, game, day), prior);
      bags.set(bag, prior | (1 << last.arrangement));
    }
    const points = pointsOf(last!);
    const gates = points.map((point) => gateOf(size, point));
    const kinds = kindsOf(root, game, day, size);
    const draws = deep.sizes[size - 1]!.map((_, ring) => ringDraw(root, game, ring, day));
    return [
      game,
      day,
      entries,
      Boolean(retry),
      ...words(incoming),
      ...words(root),
      ...words(seatDraw(root, game, day)),
      prior,
      bags.get(bag)!,
      size,
      last!.arrangement,
      last!.mirror,
      points.length,
      ...points,
      ...testSpacings.flatMap((each) => [gates.length, ...gates.flatMap((gate) => tileOf(gate, each))]),
      kinds.length,
      ...kinds,
      draws.length,
      ...draws.flatMap(words),
    ];
  });
}

function sizeAfter(entries: number): number {
  return 1 + deep.growth.filter((threshold) => entries >= threshold).length;
}

function mirrored(point: number, [q, r]: Axial): Axial {
  return [[q, r] as const, [-q - r, r] as const, [-q, -r] as const, [q + r, -r] as const][point]!;
}

function arrivalOrder(size: number, point: number): Axial[] {
  const radius = gateRadius(size);
  const gate = gateOf(size, point);
  const sites = new Set(
    siteSlots()
      .slice(0, siteCount(size))
      .map((slot) => String(placeOf(slot))),
  );
  const key = (tile: Axial) => [distance(tile, gate), distance(tile), ...mirrored(point, tile)];
  return tilesWithin(radius)
    .filter((tile) => !sites.has(String(tile)))
    .map((tile) => ({ tile, key: key(tile) }))
    .sort((left, right) => {
      const place = left.key.findIndex((value, index) => value !== right.key[index]);
      return left.key[place]! - right.key[place]!;
    })
    .map(({ tile }) => tile);
}

function tilesWithin(radius: number): Axial[] {
  const span = Array.from({ length: 2 * radius + 1 }, (_, index) => index - radius);
  return span.flatMap((q) => span.map((r) => [q, r] as const).filter((tile) => distance(tile) <= radius));
}

function arrivalVectors() {
  const rows = sizesAndPoints().map(({ size, point }) => {
    const order = arrivalOrder(size, point);
    const first = 32 + 8 * size + 3 * point;
    const occupied = Array.from({ length: 100 }, (_, index) => index).filter(
      (index) => index < first || (index > first && (index * 7 + size + point) % 5 === 0),
    );
    const tiles = [...order.slice(0, 100), ...order.slice(-10)];
    return [
      size,
      point,
      first,
      occupied.length,
      ...occupied,
      order.length,
      tiles.length,
      ...tiles.flatMap((tile) => shifted(tile)),
    ];
  });
  return [rows.length, ...rows.flat()];
}

function secondDay(root: bigint) {
  const first = seat(seatDraw(setupRoot, 1, 0), 0);
  return { first, next: seat(seatDraw(root, 1, 1), 1 << first.arrangement) };
}

function crowdVector() {
  let root = 1n;
  while (pointsOf(secondDay(root).next)[0] !== 0) root++;
  const tiles = arrivalOrder(largestSize, 0).slice(0, 201);
  return [...words(root), tiles.length, ...tiles.flatMap((tile) => shifted(tile))];
}

function jumpVector() {
  const root = 12345n;
  const { first, next } = secondDay(root);
  const kinds = kindsOf(root, 1, 1, largestSize);
  const slots = siteSlots().slice(0, kinds.length);
  return [
    first.arrangement,
    first.mirror,
    next.arrangement,
    next.mirror,
    ...tileOf(gateOf(largestSize, pointsOf(next)[0]!), worldSpacing),
    kinds.length,
    ...slots.flatMap((slot, index) => [kinds[index]!, slot.ring, ...tileOf(placeOf(slot), worldSpacing)]),
  ];
}

interface FinishCase {
  before: number[];
  sites: {
    place: "heart" | "first" | "second" | "third" | "altar";
    aspect: number;
    guards: [home: number, troops: number][];
  }[];
  winner: number;
}

function finishVectors() {
  const goal = race.height;
  const near = (...left: number[]) => left.map((height) => goal - height);
  const cases: FinishCase[] = [
    {
      before: near(2, 1, 5, 5),
      sites: [
        { place: "heart", aspect: 1, guards: [[11, 500]] },
        { place: "first", aspect: 1, guards: [[12, 700]] },
        { place: "second", aspect: 2, guards: [[21, 700]] },
      ],
      winner: 1,
    },
    {
      before: near(5, 5, 1, 1),
      sites: [
        { place: "first", aspect: 3, guards: [[31, 400]] },
        { place: "second", aspect: 4, guards: [[41, 400]] },
        { place: "third", aspect: 4, guards: [[42, 400]] },
      ],
      winner: 4,
    },
    {
      before: near(5, deep.buildingPay.center, 5, 1),
      sites: [
        { place: "heart", aspect: 2, guards: [[21, 500]] },
        { place: "first", aspect: 4, guards: [[41, 400]] },
        { place: "second", aspect: 4, guards: [[42, 400]] },
      ],
      winner: 4,
    },
    {
      before: near(1, deep.buildingPay.center + 1, 5, 5),
      sites: [
        { place: "heart", aspect: 2, guards: [[21, 500]] },
        { place: "first", aspect: 1, guards: [[11, 700]] },
        { place: "second", aspect: 2, guards: [[22, 500]] },
      ],
      winner: 2,
    },
    {
      before: near(5, 5, 1, 1),
      sites: [
        { place: "first", aspect: 3, guards: [[31, 400]] },
        { place: "second", aspect: 4, guards: [[41, 400]] },
      ],
      winner: 3,
    },
    {
      before: near(5, 50, 1, 1),
      sites: [
        { place: "heart", aspect: 2, guards: [[21, 500]] },
        { place: "first", aspect: 4, guards: [[41, 400]] },
        { place: "second", aspect: 3, guards: [[31, 400]] },
      ],
      winner: 4,
    },
    {
      before: near(deep.buildingPay.center, 5, 1, 1),
      sites: [
        { place: "heart", aspect: 1, guards: [[11, 500]] },
        { place: "first", aspect: 3, guards: [[31, 400]] },
        { place: "second", aspect: 4, guards: [[41, 400]] },
        { place: "third", aspect: 4, guards: [[42, 400]] },
      ],
      winner: 4,
    },
    {
      before: near(1, 2, 1, 1),
      sites: [
        { place: "first", aspect: 1, guards: [[11, 300]] },
        { place: "second", aspect: 1, guards: [[12, 300]] },
      ],
      winner: 1,
    },
    {
      before: near(1, 2, 1, 1),
      sites: [
        {
          place: "first",
          aspect: 3,
          guards: [
            [11, 7],
            [5, 7],
            [9, 3],
          ],
        },
        { place: "altar", aspect: 2, guards: [[21, 10]] },
      ],
      winner: 3,
    },
  ];
  return [cases.length, ...cases.flatMap((each, index) => finishRow(BigInt(index + 1), each, goal))];
}

function finishRow(root: bigint, { before, sites, winner }: FinishCase, goal: number) {
  const kinds = kindsOf(root, 1, 1, largestSize);
  const archive = idOf("foundation");
  const ringArchives = kinds.flatMap((kind, index) => (kind === archive && index > 0 ? [index] : []));
  const altar = kinds.findIndex((kind) => kind === idOf("warriorAltar"));
  const placed = sites.map((site) => {
    const index = { heart: 0, first: ringArchives[0]!, second: ringArchives[1]!, third: ringArchives[2]!, altar }[
      site.place
    ];
    return { ...site, index, kind: kinds[index]! };
  });
  const after = [...before];
  const paid = new Map<number, bigint>();
  for (const { index, kind, aspect, guards } of placed) {
    const amount = buildingPay(index);
    const height = kind === archive ? Math.min(amount, goal - after[aspect - 1]!) : 0;
    after[aspect - 1]! += height;
    const progress = kind === archive ? whole(height) : BigInt(deep.altarProgress * RESOURCE_PRECISION);
    const contribution = split(progress, guards);
    guards.forEach(([home], place) => paid.set(home, contribution[place]!));
  }
  const payouts = [...paid].sort(([left], [right]) => left - right);
  return [
    ...words(root),
    ...before,
    placed.length,
    ...placed.flatMap(({ index, kind, aspect, guards }) => [
      index,
      kind,
      aspect,
      buildingPay(index),
      guards.length,
      ...guards.flat(),
    ]),
    winner,
    ...after,
    payouts.length,
    ...payouts.flat(),
  ];
}

function idOf(key: (typeof deepSites)[number]["key"]): number {
  return deepSites.find((site) => site.key === key)!.id;
}

function buildingPay(index: number): number {
  return index === 0 ? deep.buildingPay.center : deep.buildingPay.ring;
}

function whole(count: number): bigint {
  return BigInt(count) * BigInt(RESOURCE_PRECISION);
}

function split(amount: bigint, guards: readonly [home: number, troops: number][]): bigint[] {
  const total = guards.reduce((sum, [, troops]) => sum + BigInt(troops), 0n);
  const shares = guards.map(([, troops]) => (amount * BigInt(troops)) / total);
  const order = guards
    .map(([home, troops], place) => ({ home, place, rest: (amount * BigInt(troops)) % total }))
    .sort((left, right) => Number(right.rest - left.rest) || left.home - right.home);
  let left = amount - shares.reduce((sum, share) => sum + share, 0n);
  for (const { place } of order) {
    if (left === 0n) break;
    shares[place]! += 1n;
    left--;
  }
  return shares;
}

function poisonVectors() {
  const troops = 5000;
  const minutes = 2;
  const rows = deep.sizes.flatMap((rings, index) => {
    const size = index + 1;
    const poisons = [...rings.map(({ poison }) => poison), deep.gatePoison, deep.darkPoison];
    return poisons.flatMap((poison, ring) =>
      borderTiles(size, ring).map((tile) => [
        size,
        ring,
        ...tile.map(asFelt),
        whole(poison),
        whole(troops),
        minutes,
        whole(troops - minutes * poison),
      ]),
    );
  });
  return [rows.length, ...rows.flat()];
}

function borderTiles(size: number, ring: number): Axial[] {
  const gates = gateRadius(size);
  const half = Math.floor(deep.ringSpacing / 2);
  const centre = ring * deep.ringSpacing;
  const isDark = ring === size + 3;
  const inner = isDark ? gates + 1 : Math.max(0, centre - half);
  const outer = isDark ? gates + deep.ringSpacing : Math.min(gates, centre + half);
  return [onRing(inner, 1, 0), onRing(outer, 4, Math.floor(outer / 2))];
}
