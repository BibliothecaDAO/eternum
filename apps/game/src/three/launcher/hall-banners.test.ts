import { MeshStandardMaterial, Texture, TextureLoader } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { dressInColours } from "./hall-banners";

afterEach(() => vi.restoreAllMocks());

const HAVOC = { colour: "#b3202c", signUrl: "/havoc.webp" };
const ORDER = { colour: "#1f7a4c", signUrl: "/order.webp" };

const hangABanner = () => {
  const loads = new Map<string, (sign: Texture<HTMLImageElement>) => void>();
  const load = vi
    .spyOn(TextureLoader.prototype, "loadAsync")
    .mockImplementation((url) => new Promise((answer) => loads.set(url, answer)));
  let worn: { hex: string; sign: Texture | null } | null = null;
  const banner = { wear: (hex: string, sign: Texture | null) => void (worn = { hex, sign }) };
  const arrive = async (url: string) => {
    const sign = new Texture<HTMLImageElement>();
    const dispose = vi.spyOn(sign, "dispose");
    loads.get(url)!(sign);
    await vi.waitFor(() => expect(sign === worn?.sign || dispose.mock.calls.length > 0).toBe(true));
    return { sign, dispose };
  };
  return { wear: dressInColours([banner], new MeshStandardMaterial()), arrive, worn: () => worn, load };
};

it("keeps the sign on the banners when the same colours are shown again", async () => {
  const { wear, arrive, worn, load } = hangABanner();
  wear(HAVOC);
  const { sign } = await arrive(HAVOC.signUrl);
  wear({ ...HAVOC });
  expect(worn()).toEqual({ hex: HAVOC.colour, sign });
  expect(load).toHaveBeenCalledTimes(1);
});

it("drops the sign it took down, and one that arrives after another Faction's", async () => {
  const { wear, arrive, worn } = hangABanner();
  wear(HAVOC);
  const first = await arrive(HAVOC.signUrl);
  wear(ORDER);
  expect(first.dispose).toHaveBeenCalledTimes(1);
  wear(HAVOC);
  const late = await arrive(ORDER.signUrl);
  expect(late.dispose).toHaveBeenCalledTimes(1);
  expect(worn()).toEqual({ hex: HAVOC.colour, sign: null });
  const again = await arrive(HAVOC.signUrl);
  expect(worn()).toEqual({ hex: HAVOC.colour, sign: again.sign });
});
