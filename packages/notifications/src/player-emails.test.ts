import { describe, expect, it } from "vitest";
import {
  backupAddedEmail,
  backupRemovedEmail,
  backupStartedEmail,
  newsEmail,
  payoutWalletEmail,
  signInCodeEmail,
  walletRecoveredEmail,
  walletRecoveryEmail,
} from "./player-emails";
import type { Email } from "./email";

const APP = "https://play.realms.test";
const WALLET = "0x04a1b2c3d4e5f60718293a4b5c6d7e8f9012a3b4c5d6e7f8091a2b3c4d5e6f7c3f2";

const imageSources = (html: string) => [...html.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)].map(([, src]) => src);
const links = (html: string) => [...html.matchAll(/<a[^>]*\shref="([^"]+)"/g)].map(([, href]) => href);
const jpegBytes = (email: Email) =>
  email.images!.map((image) => Uint8Array.from(atob(image.content), (char) => char.charCodeAt(0)));

/** Every image the HTML draws travels with the email, as a JPEG, and the whole stays a sane size. */
const expectSelfContained = (email: Email) => {
  const ids = email.images!.map((image) => image.id);
  expect(imageSources(email.html!).map((src) => src.replace(/^cid:/, ""))).toEqual(ids);
  for (const bytes of jpegBytes(email)) expect([...bytes.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect(jpegBytes(email).reduce((total, bytes) => total + bytes.length, 0)).toBeLessThan(100_000);
  expect(email.html!.length).toBeLessThan(20_000);
  expect(links(email.html!).every((href) => href === APP)).toBe(true);
};

describe("the sign-in code email", () => {
  const email = signInCodeEmail({ to: "lord@realms.test", code: "552467", minutes: 10, appUrl: APP });

  it("leads its subject with the code and keeps today's plain text", () => {
    expect(email).toMatchObject({
      sender: "Realms",
      to: "lord@realms.test",
      subject: "552467 is your Realms sign-in code",
      text: "Your Realms sign-in code is 552467. It expires in 10 minutes. If you did not request this code, you can ignore this email.",
    });
  });

  it("draws the code as one run of digits, so a copy gives exactly the code", () => {
    expect(email.html).toMatch(/>552467<\/div>/);
    expect(email.html).not.toMatch(/5\s+5\s*2\s*4\s*6\s*7/);
  });

  it("previews the expiry in the inbox, not the email's first words", () => {
    expect(email.html).toMatch(/<body[^>]*>\s*<div style="display:none[^"]*">It expires in 10 minutes\./);
  });

  it("carries its art inline, under the title the art is lettered with", () => {
    expectSelfContained(email);
    expect(email.images).toHaveLength(1);
    expect(email.html).toContain('alt="Realms: Your sign-in code"');
  });

  it("writes the recipient's address as text, never as markup", () => {
    const tricky = signInCodeEmail({ to: 'a&b"<x>@realms.test', code: "123456", minutes: 10, appUrl: APP });
    expect(tricky.html).toContain("a&amp;b&quot;&lt;x&gt;@realms.test");
    expect(tricky.html).not.toContain('a&b"<x>');
  });
});

describe("the payout wallet email", () => {
  it("shows the new wallet whole, sends once per notice and keeps today's plain text", () => {
    const email = payoutWalletEmail({
      to: "lord@realms.test",
      address: WALLET,
      appUrl: APP,
      idempotencyKey: "notice-1",
    });
    expect(email).toMatchObject({
      sender: "Realms",
      subject: "Your Realms payout wallet changed",
      idempotencyKey: "notice-1",
      text: `Your Realms payout wallet is now ${WALLET}. If you did not make this change, sign in and secure your account.`,
    });
    expect(email.html).toContain(`>${WALLET}</td>`);
    expect(email.html).toContain(`>Open Realms</a>`);
    expect(email.html).toContain('alt="Realms: Wallet changed"');
    expectSelfContained(email);
  });

  it("says an unlinked wallet was unlinked, in the subject as in the body", () => {
    const email = payoutWalletEmail({ to: "lord@realms.test", address: null, appUrl: APP, idempotencyKey: "notice-2" });
    expect(email).toMatchObject({
      subject: "Your Realms payout wallet was unlinked",
      text: "Your Realms payout wallet was unlinked. If you did not make this change, sign in and secure your account.",
    });
    expect(email.html).toContain('alt="Realms: Wallet unlinked"');
    expect(email.images![0]!.filename).toBe("wallet-unlinked.jpg");
    expectSelfContained(email);
  });
});

describe("the wallet recovery email", () => {
  it("names the wallet, the week, and how to cancel, once per notice", () => {
    const email = walletRecoveryEmail({
      to: "lord@realms.test",
      wallet: WALLET,
      appUrl: APP,
      idempotencyKey: "notice-3",
    });
    expect(email).toMatchObject({
      subject: "Realms wallet recovery started",
      idempotencyKey: "notice-3",
      text: `A new passkey will take over your Realms wallet ${WALLET} in 7 days. If you did not start this recovery, open Realms, go to You → Wallet → Payout wallet, and cancel it with your passkey.`,
    });
    expect(email.html).toContain(`>${WALLET}</td>`);
    expect(email.html).toContain('alt="Realms: Recovery started"');
    expectSelfContained(email);
  });
});

describe("the wallet recovered email", () => {
  it("names the wallet, says the old passkey is out, and gives what to do when it was not you, once per notice", () => {
    const HELP = "https://help.realms.test";
    const email = walletRecoveredEmail({
      to: "lord@realms.test",
      wallet: WALLET,
      appUrl: APP,
      contactUrl: HELP,
      idempotencyKey: "notice-4",
    });
    expect(email).toMatchObject({
      subject: "Realms wallet recovery finished",
      idempotencyKey: "notice-4",
      text: [
        "A new passkey now opens your Realms wallet. The old passkey no longer works.",
        `Your Realms wallet: ${WALLET}`,
        "Not you?",
        "Recovery is finished and can no longer be cancelled.",
        "1. Change your email password.",
        `2. Contact us on Discord (${HELP}) so we can help with your Realms account.`,
      ].join("\n\n"),
    });
    expect(email.html).toContain(`>${WALLET}</td>`);
    expect(email.html!.indexOf("Your Realms wallet</div>")).toBeLessThan(email.html!.indexOf(WALLET));
    expect(email.html).toContain('alt="Realms: Recovery finished"');
    expect(links(email.html!)).toEqual([HELP, APP, APP]);
  });
});

describe("the backup wallet emails", () => {
  const notice = {
    to: "lord@realms.test",
    backup: "0x71c7656ec7ab88b098defb751b7401b5f6d8976f",
    appUrl: APP,
    idempotencyKey: "notice-5",
  };

  it("names the backup added and links its page", () => {
    const PAGE = "https://backup.realms.test";
    const email = backupAddedEmail({ ...notice, backupPage: PAGE });
    expect(email).toMatchObject({
      subject: "Backup wallet added to your Realms wallet",
      idempotencyKey: "notice-5",
      text: `You added 0x71c7…976f as your backup wallet. Keep this email for your backup page link (${PAGE}), or open Realms to remove it if this was not you.`,
    });
    expect(email.html).toContain('alt="Realms: Backup added"');
    expect(links(email.html!)).toEqual([PAGE, APP, APP]);
    expectSelfContained(email);
  });

  it("names the backup removed", () => {
    const email = backupRemovedEmail(notice);
    expect(email).toMatchObject({
      subject: "Backup wallet removed from your Realms wallet",
      text: "0x71c7…976f is no longer the backup wallet for your Realms wallet and can no longer open it.",
    });
    expect(email.html).toContain('alt="Realms: Backup removed"');
    expectSelfContained(email);
  });

  it("names the day the backup takes control", () => {
    const email = backupStartedEmail({ ...notice, readyAt: Date.UTC(2027, 0, 4, 23, 59) / 1000 });
    expect(email).toMatchObject({
      subject: "Backup wallet taking control on 4 January",
      text: "Your backup wallet 0x71c7…976f takes control of your Realms wallet on 4 January. If this was not you, open Realms and remove it with your passkey before then.",
    });
    expect(email.html).toContain('alt="Realms: Backup taking control"');
    expectSelfContained(email);
  });
});

describe("a news email", () => {
  const STOP = "https://id.realms.test/api/email/opt-out?u=0xa&t=sig";
  const JOIN = "https://play.realms.test/s/CODE?via=system";
  const picture = { id: "picture", filename: "picture.jpg", content: btoa("\xff\xd8\xff picture") };
  const email = newsEmail({
    to: "lord@realms.test",
    appUrl: APP,
    optOut: STOP,
    subject: "News",
    preheader: "Read this first",
    art: "frontier-back",
    lines: [
      "First & foremost",
      { image: picture, alt: "A player at the fair" },
      { parts: ["Join ", { text: "now", link: JOIN }, "!"] },
      { label: "Seals", codes: ["ABCD-EFGH", "IJKL-MNOP"] },
      { button: "Play now", link: JOIN },
    ],
  });

  it("draws each line in order: words, the picture inline, links by their words, the codes whole, the button", () => {
    expect(imageSources(email.html!)).toEqual(["cid:header", "cid:picture"]);
    expect(email.images!.map((image) => image.id)).toEqual(["header", "picture"]);
    expect(email.html).toContain('alt="A player at the fair"');
    expect(email.html).toContain("First &amp; foremost");
    expect(email.html).toContain(`Join <a href="${JOIN}" style="color:#`);
    expect(email.html).toMatch(/>now<\/a>!/);
    expect(email.html).not.toContain(`>${JOIN}<`);
    expect(email.html).toContain(">ABCD-EFGH</div>");
    expect(email.html).toMatch(/>Play now<\/a><\/td><\/tr><\/table>/);
    const order = ["First &amp; foremost", "cid:picture", ">now</a>", "ABCD-EFGH", "IJKL-MNOP", ">Play now<"].map(
      (part) => email.html!.indexOf(part),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("refuses two pictures under one id, the header's own included", () => {
    const sharing = (id: string) =>
      newsEmail({
        to: "lord@realms.test",
        appUrl: APP,
        optOut: STOP,
        subject: "News",
        preheader: "Read this first",
        art: "frontier-back",
        lines: [
          { image: { ...picture, id }, alt: "One" },
          { image: { ...picture, id: "picture" }, alt: "Two" },
        ],
      });
    expect(() => sharing("header")).toThrow("two inline images share an id");
    expect(() => sharing("picture")).toThrow("two inline images share an id");
    expect(sharing("other").images!.map((image) => image.id)).toEqual(["header", "other", "picture"]);
  });

  it("carries its stop link in the footer, the plain text and the one-click headers", () => {
    expect(links(email.html!)).toEqual([JOIN, JOIN, APP, STOP.replace("&", "&amp;")]);
    expect(email.headers).toEqual({
      "List-Unsubscribe": `<${STOP}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    });
    expect(email.text).toBe(
      `First & foremost\n\nJoin now (${JOIN})!\n\nSeals: ABCD-EFGH, IJKL-MNOP\n\nPlay now: ${JOIN}\n\nStop these emails: ${STOP}`,
    );
  });
});
