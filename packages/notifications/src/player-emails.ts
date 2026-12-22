import type { Email, InlineImage } from "./email";
import BRAND from "./brand.gen.json";
import { EMAIL_ART, type EmailArt } from "./email-art.gen";

/** The two emails a player gets, in the Realms look: a sign-in code, and a change to their payout wallet. */

export const signInCodeEmail = (options: { to: string; code: string; minutes: number; appUrl: string }): Email =>
  playerEmail({
    to: options.to,
    appUrl: options.appUrl,
    // The code first: inbox previews and Gmail's Copy code button read the subject.
    subject: `${options.code} is your Realms sign-in code`,
    preheader: `It expires in ${options.minutes} minutes.`,
    art: "sign-in-code",
    lines: [`Enter this code in Realms to sign in. It expires in ${options.minutes} minutes.`],
    code: options.code,
    note: "If you did not request this code, you can ignore this email.",
    because: `Someone requested a Realms sign-in code for ${options.to}.`,
    text: `Your Realms sign-in code is ${options.code}. It expires in ${options.minutes} minutes. If you did not request this code, you can ignore this email.`,
  });

/** A linked wallet, or none when it was unlinked. */
export const payoutWalletEmail = (options: {
  to: string;
  address: string | null;
  appUrl: string;
  idempotencyKey: string;
}): Email => {
  const secure = "If you did not make this change, sign in and secure your account.";
  const because = `Sent to ${options.to} for your Realms account.`;
  const shared = { to: options.to, appUrl: options.appUrl, idempotencyKey: options.idempotencyKey, note: secure };
  if (options.address === null)
    return playerEmail({
      ...shared,
      subject: "Your Realms payout wallet was unlinked",
      preheader: "No payout wallet is linked to your Realms account.",
      art: "wallet-unlinked",
      lines: ["Your Realms payout wallet was unlinked."],
      action: "Open Realms",
      because,
      text: `Your Realms payout wallet was unlinked. ${secure}`,
    });
  return playerEmail({
    ...shared,
    subject: "Your Realms payout wallet changed",
    preheader: `Your Realms payout wallet is now ${options.address.slice(0, 6)}…${options.address.slice(-5)}.`,
    art: "wallet-changed",
    lines: ["Your Realms payout wallet is now:"],
    detail: options.address,
    action: "Open Realms",
    because,
    text: `Your Realms payout wallet is now ${options.address}. ${secure}`,
  });
};

/**
 * A recovery of the player's Realms wallet has started: a new passkey takes the wallet over in 7 days unless the
 * passkey that holds it now cancels. Sent when it starts, so a player who did not start it has the whole week.
 */
export const walletRecoveryEmail = (options: {
  to: string;
  wallet: string;
  appUrl: string;
  idempotencyKey: string;
}): Email => {
  const cancel =
    "If you did not start this recovery, open Realms, go to You → Wallet → Payout wallet, and cancel it with your passkey.";
  return playerEmail({
    to: options.to,
    appUrl: options.appUrl,
    idempotencyKey: options.idempotencyKey,
    note: cancel,
    subject: "Realms wallet recovery started",
    preheader: "A new passkey will take over your Realms wallet in 7 days unless you cancel.",
    art: "wallet-recovery",
    lines: ["A new passkey will take over your Realms wallet in 7 days:"],
    detail: options.wallet,
    action: "Open Realms",
    because: `Sent to ${options.to} for your Realms account.`,
    text: `A new passkey will take over your Realms wallet ${options.wallet} in 7 days. ${cancel}`,
  });
};

export const walletRecoveredEmail = (options: {
  to: string;
  wallet: string;
  appUrl: string;
  contactUrl: string;
  idempotencyKey: string;
}): Email => {
  const done = "A new passkey now opens your Realms wallet. The old passkey no longer works.";
  const label = "Your Realms wallet";
  const notYou: readonly Line[] = [
    { heading: "Not you?" },
    "Recovery is finished and can no longer be cancelled.",
    "1. Change your email password.",
    {
      parts: [
        "2. ",
        { text: "Contact us on Discord", link: options.contactUrl },
        " so we can help with your Realms account.",
      ],
    },
  ];
  return playerEmail({
    to: options.to,
    appUrl: options.appUrl,
    idempotencyKey: options.idempotencyKey,
    subject: "Realms wallet recovery finished",
    preheader: "A new passkey now opens your Realms wallet. Not you? Contact us.",
    art: "wallet-recovered",
    lines: [done],
    detail: options.wallet,
    detailLabel: label,
    after: notYou,
    action: "Open Realms",
    because: `Sent to ${options.to} for your Realms account.`,
    text: [done, `${label}: ${options.wallet}`, ...notYou.flatMap(plainLine)].join("\n\n"),
  });
};

interface BackupNotice {
  to: string;
  backup: string;
  appUrl: string;
  idempotencyKey: string;
}

const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

const backupEmail = (
  { to, appUrl, idempotencyKey }: BackupNotice,
  words: { subject: string; art: EmailArt; line: Line },
): Email => {
  const text = plainLine(words.line).join("");
  return playerEmail({
    to,
    appUrl,
    idempotencyKey,
    subject: words.subject,
    preheader: text,
    art: words.art,
    lines: [words.line],
    action: "Open Realms",
    because: `Sent to ${to} for your Realms account.`,
    text,
  });
};

export const backupAddedEmail = (notice: BackupNotice & { backupPage: string }): Email =>
  backupEmail(notice, {
    subject: "Backup wallet added to your Realms wallet",
    art: "backup-added",
    line: {
      parts: [
        `You added ${shortAddress(notice.backup)} as your backup wallet. Keep this email for your `,
        { text: "backup page link", link: notice.backupPage },
        ", or open Realms to remove it if this was not you.",
      ],
    },
  });

export const backupRemovedEmail = (notice: BackupNotice): Email =>
  backupEmail(notice, {
    subject: "Backup wallet removed from your Realms wallet",
    art: "backup-removed",
    line: `${shortAddress(notice.backup)} is no longer the backup wallet for your Realms wallet and can no longer open it.`,
  });

const UTC_DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

export const backupStartedEmail = (notice: BackupNotice & { readyAt: number }): Email => {
  const day = UTC_DAY_MONTH.format(notice.readyAt * 1000);
  return backupEmail(notice, {
    subject: `Backup wallet taking control on ${day}`,
    art: "backup-started",
    line: `Your backup wallet ${shortAddress(notice.backup)} takes control of your Realms wallet on ${day}. If this was not you, open Realms and remove it with your passkey before then.`,
  });
};

export const newsEmail = (options: {
  to: string;
  appUrl: string;
  optOut: string;
  subject: string;
  preheader: string;
  art: EmailArt;
  lines: readonly Line[];
}): Email =>
  playerEmail({
    ...options,
    because: `Sent to ${options.to} for your Realms account.`,
    text: [...options.lines.flatMap(plainLine), `Stop these emails: ${options.optOut}`].join("\n\n"),
  });

type Link = { text: string; link: string };

export type Line =
  | string
  | { heading: string }
  | { parts: readonly (string | Link)[] }
  | { image: InlineImage; alt: string }
  | { label: string; codes: readonly string[] }
  | { button: string; link: string };

const plainLine = (line: Line): string[] => {
  if (typeof line === "string") return [line];
  if ("heading" in line) return [line.heading];
  if ("parts" in line)
    return [line.parts.map((part) => (typeof part === "string" ? part : `${part.text} (${part.link})`)).join("")];
  if ("codes" in line) return [`${line.label}: ${line.codes.join(", ")}`];
  if ("button" in line) return [`${line.button}: ${line.link}`];
  return [];
};

interface PlayerMessage {
  to: string;
  appUrl: string;
  subject: string;
  /** The inbox preview after the subject, in place of the email's first words. */
  preheader: string;
  art: EmailArt;
  lines: readonly Line[];
  /** A code to type: drawn large, one run of digits, so a copy gives exactly the code. */
  code?: string;
  /** A value to check, such as an address, drawn whole. */
  detail?: string;
  detailLabel?: string;
  after?: readonly Line[];
  /** The one button, to the app. */
  action?: string;
  note?: string;
  /** Why this email came, in the footer. */
  because: string;
  text: string;
  idempotencyKey?: string;
  optOut?: string;
}

// The brand's colours and reading face, written from the game's token file (apps/game/src/brand/surfaces.ts), after
// the face the fallbacks every client has; the title is lettered in the art.
const { ground: NIGHT, line: LINE, cream: CREAM, muted: MUTED, gold: GOLD, gold2: GOLD2, ink: INK } = BRAND.colors;
const BODY = `'${BRAND.faces.body.family}','Segoe UI',Helvetica,Arial,sans-serif`;
const MONO = "'SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace";

const ART_ID = "header";

const playerEmail = (message: PlayerMessage): Email => ({
  sender: "Realms",
  to: message.to,
  subject: message.subject,
  text: message.text,
  html: playerHtml(message),
  images: inlineImages(message),
  ...(message.idempotencyKey ? { idempotencyKey: message.idempotencyKey } : {}),
  ...(message.optOut
    ? { headers: { "List-Unsubscribe": `<${message.optOut}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
    : {}),
});

function inlineImages(message: PlayerMessage): InlineImage[] {
  const images = [
    { id: ART_ID, filename: `${message.art}.jpg`, content: EMAIL_ART[message.art].jpeg },
    ...message.lines.flatMap((line) => (typeof line === "object" && "image" in line ? [line.image] : [])),
  ];
  if (new Set(images.map((image) => image.id)).size !== images.length)
    throw new Error("two inline images share an id: each picture needs its own");
  return images;
}

const escape = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const row = (padding: string, content: string, style = "") =>
  `<tr><td class="px" style="padding:${padding};${style}">${content}</td></tr>`;

const box = (content: string, style: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border:1px solid ${GOLD};border-radius:10px;${style}">${content}</td></tr></table>`;

const text = `font-family:${BODY};font-size:17px;line-height:26px;color:${CREAM}`;
const small = `font-family:${BODY};font-size:15px;line-height:23px;color:${MUTED}`;

const button = (label: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${GOLD};border-radius:8px"><a href="${escape(href)}" style="display:inline-block;padding:14px 28px;font-family:${BODY};font-size:16px;font-weight:700;color:${INK};text-decoration:none">${escape(label)}</a></td></tr></table>`;

const linked = (part: string | Link) =>
  typeof part === "string"
    ? escape(part)
    : `<a href="${escape(part.link)}" style="color:${GOLD};font-weight:700">${escape(part.text)}</a>`;

function lineRow(line: Line, padding: string): string {
  if (typeof line === "string") return row(padding, escape(line), text);
  if ("heading" in line) return row(padding, `<b>${escape(line.heading)}</b>`, text);
  if ("parts" in line) return row(padding, line.parts.map(linked).join(""), text);
  if ("button" in line) return row("24px 40px 0", button(line.button, line.link));
  if ("image" in line)
    return row(
      "24px 40px 0",
      `<img src="cid:${escape(line.image.id)}" width="520" alt="${escape(line.alt)}" style="width:100%;max-width:520px;height:auto;display:block;border-radius:10px">`,
    );
  return row(
    "20px 40px 0",
    box(
      `<div style="${small}">${escape(line.label)}</div>${line.codes
        .map(
          (code) =>
            `<div style="font-family:${MONO};font-size:24px;line-height:36px;font-weight:700;letter-spacing:2px;color:${GOLD2}">${escape(code)}</div>`,
        )
        .join("")}`,
      "padding:12px 16px",
    ),
  );
}

function playerHtml(message: PlayerMessage): string {
  const rows = [
    `<tr><td style="padding:0;line-height:0;font-size:0"><img src="cid:${ART_ID}" width="600" alt="Realms: ${escape(EMAIL_ART[message.art].title)}" style="width:100%;max-width:600px;height:auto;display:block;border-radius:12px 12px 0 0"></td></tr>`,
    ...message.lines.map((line, index) => lineRow(line, `${index === 0 ? 28 : 16}px 40px 0`)),
  ];
  if (message.code)
    rows.push(
      row(
        "24px 40px 0",
        box(
          `<div class="code" style="font-family:${BODY};font-size:44px;line-height:52px;font-weight:700;letter-spacing:12px;padding-left:12px;color:${GOLD2}">${escape(message.code)}</div>`,
          "padding:22px 12px;text-align:center",
        ),
      ),
    );
  if (message.detail)
    rows.push(
      row(
        "16px 40px 0",
        box(
          `${message.detailLabel ? `<div style="${small}">${escape(message.detailLabel)}</div>` : ""}${escape(message.detail)}`,
          `padding:14px 16px;font-family:${MONO};font-size:14px;line-height:22px;color:${GOLD2};word-break:break-all`,
        ),
      ),
    );
  rows.push(...(message.after ?? []).map((line, index) => lineRow(line, `${index === 0 ? 28 : 8}px 40px 0`)));
  if (message.action) rows.push(row("24px 40px 0", button(message.action, message.appUrl)));
  if (message.note) rows.push(row("24px 40px 0", escape(message.note), small));
  rows.push(
    row("32px 40px 0", `<div style="height:1px;line-height:1px;font-size:0;background:${LINE}">&nbsp;</div>`),
    row(
      "18px 40px 36px",
      `<a href="${escape(message.appUrl)}" style="color:${GOLD};text-decoration:none;font-weight:700">Realms</a> · fully onchain strategy<br>${escape(message.because)}${message.optOut ? ` <a href="${escape(message.optOut)}" style="color:${MUTED}">Stop these emails</a>` : ""}`,
      `font-family:${BODY};font-size:13px;line-height:20px;color:${MUTED}`,
    ),
  );

  // The hidden preheader is padded so a client shows it alone, not followed by the email's first words.
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
<title>${escape(message.subject)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
body{margin:0;padding:0;-webkit-text-size-adjust:100%} table{border-collapse:collapse} img{border:0;outline:none;text-decoration:none}
@media (max-width:620px){ .px{padding-left:24px !important;padding-right:24px !important} .code{font-size:36px !important;letter-spacing:8px !important;padding-left:8px !important} }
</style>
</head>
<body style="margin:0;padding:0;background:${NIGHT}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escape(message.preheader)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${NIGHT}"><tr><td align="center" style="padding:24px 12px">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${NIGHT};border:1px solid ${LINE};border-radius:12px">
${rows.join("\n")}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>
`;
}
