import { readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";

import { FONT_FACES } from "@/tokens";

const KNOWN_TAGS = ["cmap", "head", "hhea", "hmtx"];
const TAG_WRITTEN_OUT = 63;
const GLYPHS = [10, 11];

const tablesOf = (path: string): Record<string, Buffer> => {
  const font = readFileSync(`public${path}`);
  let at = 48;
  const packedNumber = () => {
    for (let value = 0; ; ) {
      const byte = font[at++]!;
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
  };
  const listed = Array.from({ length: font.readUInt16BE(12) }, () => {
    const flags = font[at++]!;
    const known = flags & TAG_WRITTEN_OUT;
    const tag = known === TAG_WRITTEN_OUT ? font.toString("latin1", at, (at += 4)) : (KNOWN_TAGS[known] ?? "other");
    const isPlain = flags >> 6 === (GLYPHS.includes(known) ? 3 : 0);
    const plainLength = packedNumber();
    return { tag, isPlain, length: isPlain ? plainLength : packedNumber() };
  });
  const unpacked = brotliDecompressSync(font.subarray(at, at + font.readUInt32BE(20)));
  let from = 0;
  return Object.fromEntries(
    listed.map(({ tag, isPlain, length }) => {
      if (tag === "hmtx" && !isPlain) throw new Error(`${path} packs its letter widths: read them unpacked`);
      return [tag, unpacked.subarray(from, (from += length))];
    }),
  );
};

const glyphReader = (cmap: Buffer) => {
  const subtables = Array.from({ length: cmap.readUInt16BE(2) }, (_, index) => cmap.readUInt32BE(8 + index * 8));
  const table = subtables.find((start) => cmap.readUInt16BE(start) === 4)!;
  const segments = cmap.readUInt16BE(table + 6) / 2;
  const column = (index: number, segment: number) => table + 14 + (index * segments + segment) * 2 + (index && 2);
  return (code: number): number => {
    if (code > 0xffff) return 0;
    let segment = 0;
    let end = segments - 1;
    while (segment < end) {
      const middle = Math.floor((segment + end) / 2);
      if (cmap.readUInt16BE(column(0, middle)) < code) segment = middle + 1;
      else end = middle;
    }
    const first = cmap.readUInt16BE(column(1, segment));
    if (code < first) return 0;
    const shift = cmap.readUInt16BE(column(2, segment));
    const offset = cmap.readUInt16BE(column(3, segment));
    if (offset === 0) return (code + shift) & 0xffff;
    const glyph = cmap.readUInt16BE(column(3, segment) + offset + (code - first) * 2);
    return glyph && (glyph + shift) & 0xffff;
  };
};

const lettersOf = (path: string) => {
  const { cmap, head, hhea, hmtx } = tablesOf(path);
  const glyphOf = glyphReader(cmap!);
  const unitsPerEm = head!.readUInt16BE(18);
  const lastWidth = hhea!.readUInt16BE(34) - 1;
  return {
    glyphOf,
    widthOf: (letter: string) =>
      hmtx!.readUInt16BE(Math.min(glyphOf(letter.codePointAt(0)!), lastWidth) * 4) / unitsPerEm,
  };
};

type Face = (typeof FONT_FACES)[number];

const holdsLetter = (face: Face) => {
  if (!("unicodeRange" in face)) return () => true;
  const ranges = face.unicodeRange.split(", ").map((range) => {
    const [first, last = first] = range.replace("U+", "").split("-");
    return [parseInt(first!, 16), parseInt(last!, 16)] as const;
  });
  return (code: number) => ranges.some(([first, last]) => code >= first && code <= last);
};

export const servedFaces = () =>
  FONT_FACES.map((face) => {
    const file = /url\("([^"]+)"\)/.exec(face.src)![1]!;
    const { glyphOf, widthOf } = lettersOf(file);
    const inRange = holdsLetter(face);
    return {
      file,
      name: face.fontFamily,
      restricted: "unicodeRange" in face,
      holds: (code: number) => inRange(code) && glyphOf(code) !== 0,
      widthOf,
    };
  });

export const measureWithServedLetters = (): void => {
  const faces = servedFaces();
  const facesOf = (font: string) =>
    faces
      .filter(({ name }) => font.includes(name))
      .toSorted((one, other) => font.indexOf(one.name) - font.indexOf(other.name));
  const pen = {
    font: "",
    letterSpacing: "",
    measureText(line: string) {
      const size = Number(/([\d.]+)px/.exec(this.font)![1]);
      const asked = facesOf(this.font);
      const widthOf = (letter: string) =>
        (asked.find(({ holds }) => holds(letter.codePointAt(0)!)) ?? asked[0]!).widthOf(letter) * size;
      const width = [...line].reduce((sum, letter) => sum + widthOf(letter), 0);
      return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width };
    },
  };
  HTMLCanvasElement.prototype.getContext = (() => pen) as unknown as typeof HTMLCanvasElement.prototype.getContext;
};
