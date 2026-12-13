import { expect, it } from "vitest";
import { holdsSlur } from "./slurs";

it.each([
  "nigger",
  "NIGGERS",
  "you nigga!",
  "niggah",
  "n1gg3r",
  "niiiiggggerrr",
  "nìggér",
  "ｎｉｇｇｅｒ",
  "faggot",
  "f4gg0ts",
  "FAAAGGGOOOTTT",
  "kyke",
])("holds %s", (text) => {
  expect(holdsSlur(text)).toBe(true);
});

it.each([
  "Niger and Nigeria",
  "nigeriano",
  "Rio Níger",
  "niggle",
  "a snigger",
  "niggardly",
  "negro",
  "Montenegro",
  "Vantablack negra",
  "Kike",
  "Kike Hernández",
  "kiker",
  "macaco",
  "mono",
  "toco el fagot",
  "fagote",
  "fag end",
  "faggeta",
  "Scunthorpe",
  "spice",
  "the Chinkara ruin",
  "raccoon",
  "cocoon",
  "denigrate",
  "Nigel",
  "Nagger",
  "Digger",
  "Bigga",
  "1gg 0t",
  "",
])("lets %s pass", (text) => {
  expect(holdsSlur(text)).toBe(false);
});
