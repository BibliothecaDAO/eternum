import { expect, it } from "vitest";
import { sharedByKey } from "./shared-by-key";

const shelf = () => {
  const made: string[] = [];
  const letGo: string[] = [];
  const share = sharedByKey(
    (key: string) => ({ name: `${key} ${made.push(key)}` }),
    ({ name }) => void letGo.push(name),
  );
  return { share, letGo };
};

it("hands the same asset to everyone who asks for it, and lets it go once, with its last holder", () => {
  const { share, letGo } = shelf();
  const first = share("knight");
  const second = share("knight");
  expect(second.asset).toBe(first.asset);
  first.release();
  first.release();
  expect(letGo).toEqual([]);
  second.release();
  expect(letGo).toEqual(["knight 1"]);
});

it("makes an asset again for the first who asks after it was let go", () => {
  const { share } = shelf();
  share("knight").release();
  expect(share("knight").asset.name).toBe("knight 2");
});
