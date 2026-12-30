import { message } from "@bibliothecadao/types";
import { chooseLanguage } from "@/language";
import { expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";

import { LEGAL_TEXTS, type LegalBlock, type LegalLine } from "./legal";
import { SHELL_ROUTE_PATHS } from "./shell-routes";
import type { LegalPage } from "./legal-pages";
import { PREREGISTRATION, prizeText } from "./play/preregistration-prizes";

const linesOf = (block: LegalBlock): readonly LegalLine[] =>
  "line" in block ? [block.line] : "list" in block ? block.list : block.steps;
const wordsOf = (line: LegalLine) =>
  line.map((part) => (typeof part === "string" ? part : "bold" in part ? part.bold : part.link)).join("");
const partsOf = (page: LegalPage) => LEGAL_TEXTS[page].sections.flatMap(({ blocks }) => blocks.flatMap(linesOf)).flat();
const textOf = (page: LegalPage) =>
  LEGAL_TEXTS[page].sections.flatMap(({ title, blocks }) => [title, ...blocks.flatMap(linesOf).map(wordsOf)]).join(" ");

it("names the live game and its guides, and no retired site", () => {
  for (const text of [textOf("terms"), textOf("privacy")]) {
    expect(text).toContain("the game at play.realms.party");
    expect(text).toContain("guides at docs.realms.party");
    expect(text).not.toMatch(/realms\.world|Realms World/);
  }
});

it("states the payout wallet change hold and where unclaimed LORDS go, as the co-signer and the ledger do", () => {
  const terms = textOf("terms");
  expect(terms).toContain("Each payout is made only once its checks pass, so any payout may wait or be refused.");
  expect(terms).toContain("A wallet's Frontier payouts start 24 hours after it is linked, your first wallet included.");
  expect(terms).toContain("also waits 24 hours from when its first Frontier payout is requested.");
  expect(terms).not.toMatch(/paid at once/i);
  expect(terms).toContain(
    "If no wallet is linked 24 hours before a Frontier season's claim deadline, its unpaid $LORDS return to the treasury.",
  );
});

it("claims no error reports or analytics, which the live app does not send", () => {
  const privacy = textOf("privacy");
  expect(privacy).not.toMatch(/Sentry|analytics|error data|pages visited/i);
  expect(privacy).toContain("Your IP address and your browser's user agent, stored with each sign-in session");
});

it.each([
  [
    "a slow tap",
    "When a tap or a key press takes more than a second to answer: the button or the key, the page, the game command it sent, how long each step took, the part of the app that was busy and whether you use a touch screen.",
    "What you type in a field is never sent. The report does not name your account. We use it to find and fix slow buttons.",
  ],
  [
    "a visit",
    "When you first leave or switch away from a game: whether it was drawn with WebGPU or WebGL and why, whether you play on a phone or a computer, how long it took to start, how many frames it drew, how many of them were slow and how long the longest took.",
    "The report does not name your account. We use it to make the game start faster and run more smoothly.",
  ],
])("says what the report of %s holds, that it names no account, and why it is sent", (_report, holds, purpose) => {
  const privacy = textOf("privacy");
  expect(privacy).toContain(holds);
  expect(privacy).toContain(purpose);
});

it("says asking for a sign-in code by email keeps the IP address for that day", () => {
  expect(textOf("privacy")).toContain(
    "Your IP address when you ask for a sign-in code by email, to limit how many codes one network can ask for in a day. We delete it when that day ends (UTC).",
  );
});

it("says news emails may come and how to stop them, as the news email's stop link does", () => {
  expect(textOf("privacy")).toContain(
    "We may occasionally email you news about seasons you can play. Every such email has a link to stop them, and you can also ask us to stop them through the contacts below.",
  );
});

it("explains account deletion in public, links to Settings' row, and says what stays", () => {
  expect(partsOf("account-delete")).toContainEqual({
    link: words.accountDeletion.openSettings,
    href: "/profile#delete-account",
  });
  const text = textOf("account-delete");
  expect(text).toContain("Enter the code we email you.");
  expect(text).toContain(words.accountDeletion.goes[2]);
  for (const line of nonEmpty(words.accountDeletion.stays)) expect(text).toContain(line);
  expect(textOf("privacy")).toContain("You can delete your Realms account yourself, in Settings.");
});

it("gives the pre-registration's prizes from its one table, and leaves no gap for the reader to fill", () => {
  const rules = textOf("preregistration-rules");
  for (const { players, prizes } of nonEmpty(PREREGISTRATION.levels))
    expect(rules).toContain(`${words.preseason.level(players)}: ${prizes.map(prizeText).join(", ")}`);
  expect(rules).not.toMatch(/[[\]]|undefined/);
});

it("switches draw rules and their link while preserving the original legal documents", async () => {
  const originals = () =>
    [LEGAL_TEXTS.terms, LEGAL_TEXTS.privacy, LEGAL_TEXTS.credits].map((text) => JSON.stringify(text));
  const before = originals();
  const rules = textOf("preregistration-rules");
  try {
    await chooseLanguage("ja");
    expect(originals()).toEqual(before);
    expect(textOf("preregistration-rules")).not.toBe(rules);
    expect(textOf("preregistration-rules")).toContain(message("prereg.eligibility.heading"));
    expect(textOf("preregistration-rules")).toContain(words.preseason.earnedTickets);
    expect(partsOf("preregistration-rules")).toContainEqual({
      link: words.footer.terms,
      href: SHELL_ROUTE_PATHS.terms,
    });
    expect(textOf("preregistration-rules")).not.toMatch(/[{}]|undefined/);
  } finally {
    await chooseLanguage("en");
    localStorage.removeItem("eternum-language");
  }
});
