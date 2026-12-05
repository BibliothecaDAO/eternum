import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import { addressGuardConfigs } from "./address-guards.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const BASE = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
};
const guard = new ESLint({ cwd: REPO, overrideConfigFile: true, overrideConfig: [BASE, ...addressGuardConfigs] });

const hits = async (path, source) => {
  const [result] = await guard.lintText(source, { filePath: resolve(REPO, path) });
  return result.messages.filter((message) => message.fatal || message.severity === 2).map((message) => message.message);
};

const SHOWN = expect.stringMatching(/^No address is shown or copied outside the wallet modules/);
const FORMATTED = expect.stringMatching(/^A player sees one kind of address, a wallet's/);
const ACCOUNT = expect.stringMatching(/^A wallet module never reads the gameplay account/);
const LINKED = expect.stringMatching(/^No route or link carries an account, a Realms id or 0x-hex/);
const HUD = "apps/game/src/ui/features/zz-address-fixture.tsx";
const WALLET = "apps/game/src/shell/profile/payout-wallet-panel.tsx";

const MENU_BEFORE_THE_FIX = `
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useCopy } from "@/hooks/use-copy";
import { shortAddress } from "@/ui/design-system/kit/address";
export function AddressRow() {
  const address = useAccountStore((state) => state.account?.address ?? null);
  const { copy } = useCopy();
  if (!address) return null;
  return (
    <HudSetting name={shortAddress(address)}>
      <HudButton onClick={() => copy("address", address)}>Copy</HudButton>
    </HudSetting>
  );
}
`;

describe("only a wallet's address reaches a player", () => {
  it("refuses the menu that showed and copied the gameplay account's address", async () => {
    expect(await hits("apps/game/src/ui/modules/settings/settings.tsx", MENU_BEFORE_THE_FIX)).toEqual([
      FORMATTED,
      SHOWN,
    ]);
  });

  it.each([
    ["drawn as text", "export const A = ({ address }) => <p>{address}</p>;"],
    ["drawn from the account", "export const A = ({ account }) => <span>{account?.address}</span>;"],
    ["in a tooltip", "export const A = ({ gameplayAddress }) => <b title={`${gameplayAddress}`} />;"],
    ["copied", "export const A = ({ address, copy }) => <i onClick={() => copy('address', address)} />;"],
    ["written to the clipboard", "export const a = (address) => navigator.clipboard.writeText(address);"],
    ["drawn from an army's owner", "export const A = ({ army }) => <span>{army.owner}</span>;"],
    ["drawn from the gameplay account", "export const A = ({ account }) => <p>{account}</p>;"],
    ["copied from an owner", "export const A = ({ owner, copy }) => <i onClick={() => copy('owner', owner)} />;"],
    ["drawn as a string of an owner", "export const A = ({ owner }) => <b title={String(owner)} />;"],
    ["drawn as an owner in hex", "export const A = ({ owner }) => <b>{owner.toString(16)}</b>;"],
  ])("refuses an address %s outside the wallet modules", async (_, source) => {
    expect(await hits(HUD, source)).toEqual([SHOWN]);
  });

  it.each([
    ["a route keyed by an address", 'export const ROUTES = { player: "/p/:address" };'],
    ["a link built from an address", "export const go = (navigate, address) => navigate(`/p/${address}`);"],
    ["a link built from an owner", "export const go = (navigate, owner) => navigate(`/p/${owner}`, { state: null });"],
    ["a link to a row's address", "export const go = (entry) => window.open(entry.address);"],
    ["an anchor to an account", "export const A = ({ account }) => <a href={`/p/${account}`}>Open</a>;"],
    ["a route keyed by a Realms id", 'export const ROUTES = { player: "/p/:realmsId" };'],
    ["a link built from a Realms id in hex", "export const go = (navigate, realmsId) => navigate(`/p/${realmsId}`);"],
    [
      "a link written in 0x-hex",
      'export const A = () => <a href="/p/0x438112a815369a30d53cf230e8bc84d221df3fef4bb9d986305b3afad72e654">Open</a>;',
    ],
    ["a navigation to 0x-hex", "export const go = (navigate, id) => navigate(`/p/0x${id}`);"],
  ])("refuses %s", async (_, source) => {
    expect(await hits(HUD, source)).toEqual([LINKED]);
  });

  it("passes a web address opened and a player's page keyed by playerKeyOf", async () => {
    const source =
      'export const ROUTES = { player: "/p/:player" };\n' +
      "export const go = (navigate, open, address, realmsId) => {\n" +
      "  open(address);\n" +
      "  navigate(generatePath(ROUTES.player, { player: playerKeyOf(realmsId) }));\n" +
      "};";
    expect(await hits(HUD, source)).toEqual([]);
  });

  it("refuses the address formatter outside the wallet modules", async () => {
    expect(await hits(HUD, 'import { shortAddress } from "@/ui/design-system/kit/address";')).toEqual([FORMATTED]);
  });

  it("refuses a wallet module that reads the gameplay account", async () => {
    expect(await hits(WALLET, 'import { useAccountStore } from "@/hooks/store/use-account-store";')).toEqual([ACCOUNT]);
  });

  it("passes a wallet module showing and copying its wallet's address, and names elsewhere", async () => {
    const wallet =
      'import { shortAddress } from "@/ui/design-system/kit/address";\n' +
      "export const W = ({ address, copy }) => <b onClick={() => copy('address', address)}>{shortAddress(address)}</b>;";
    expect(await hits(WALLET, wallet)).toEqual([]);
    expect(await hits(HUD, "export const A = ({ ownerName }) => <p title={ownerName}>{ownerName}</p>;")).toEqual([]);
    expect(await hits(HUD, "export const A = () => <p>{FOOTER_WORDS.owner}</p>;")).toEqual([]);
  });
});
