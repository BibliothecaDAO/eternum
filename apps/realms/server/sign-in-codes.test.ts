import { afterEach, expect, it, vi } from "vitest";
import { resendSignInCodes, sendIdentityEmail } from "./sign-in-codes";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("sends the Realms sign-in email: the code first in the subject, its ten-minute lifetime, the art inline", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", send);
  await resendSignInCodes("test-key", "https://play.realms.test")("player@realms.test", "123456");
  expect(send).toHaveBeenCalledOnce();
  const [, init] = send.mock.calls[0] ?? [];
  const body = JSON.parse(init?.body as string) as { html: string; attachments: unknown[] };
  expect(body).toMatchObject({
    from: "Realms <no-reply@realms.party>",
    to: ["player@realms.test"],
    subject: "123456 is your Realms sign-in code",
    text: "Your Realms sign-in code is 123456. It expires in 10 minutes. If you did not request this code, you can ignore this email.",
  });
  expect(body.html).toContain(">123456</div>");
  expect(body.attachments).toEqual([expect.objectContaining({ content_id: "header", filename: "sign-in-code.jpg" })]);
});

it("throws when the provider refuses, so the code is not lost silently", async () => {
  vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 422 })));
  await expect(
    resendSignInCodes("test-key", "https://play.realms.test")("player@realms.test", "123456"),
  ).rejects.toThrow("Identity email delivery refused: 422");
});

const MAILS_A_SECOND = 10;
const tooFast = () => Response.json({ name: "rate_limit_exceeded" }, { status: 429, headers: { "retry-after": "1" } });

const mailServiceTaking = (mailsASecond: number) => {
  const taken = new Map<number, number>();
  const delivered: string[] = [];
  const send = vi.fn<typeof fetch>(async (_, init) => {
    const second = Math.floor(Date.now() / 1000);
    if ((taken.get(second) ?? 0) >= mailsASecond) return tooFast();
    taken.set(second, (taken.get(second) ?? 0) + 1);
    delivered.push((JSON.parse(init?.body as string) as { to: string[] }).to[0]!);
    return new Response(null, { status: 200 });
  });
  vi.stubGlobal("fetch", send);
  return { send, delivered };
};

it("sends all 60 codes asked in the same second, waiting for the provider's next seconds", async () => {
  vi.useFakeTimers({ now: new Date("2027-01-07T12:00:00Z") });
  const { delivered } = mailServiceTaking(MAILS_A_SECOND);
  const players = Array.from({ length: 60 }, (_, player) => `player-${player}@realms.test`);
  const sent = Promise.all(
    players.map((email) => resendSignInCodes("test-key", "https://play.realms.test")(email, "123456")),
  );
  await vi.advanceTimersByTimeAsync(20_000);
  await sent;
  expect([...delivered].sort()).toEqual([...players].sort());
});

it("gives up after 20 seconds of waiting, so the player is told", async () => {
  vi.useFakeTimers({ now: new Date("2027-01-07T12:00:00Z") });
  mailServiceTaking(0);
  const refused = expect(
    resendSignInCodes("test-key", "https://play.realms.test")("player@realms.test", "123456"),
  ).rejects.toThrow("Identity email delivery refused: 429");
  await vi.advanceTimersByTimeAsync(22_000);
  await refused;
});

it("does not wait for a month's mails that are used up", async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ name: "monthly_quota_exceeded" }, { status: 429 }));
  vi.stubGlobal("fetch", send);
  await expect(
    resendSignInCodes("test-key", "https://play.realms.test")("player@realms.test", "123456"),
  ).rejects.toThrow("Identity email delivery refused: 429");
  expect(send).toHaveBeenCalledOnce();
});

it("does not hold a wallet notice for the provider's next second: its queue sends it again later", async () => {
  const { send } = mailServiceTaking(0);
  await expect(
    sendIdentityEmail("test-key", {
      sender: "Realms",
      to: "player@realms.test",
      subject: "Wallet changed",
      text: "Your wallet changed.",
    }),
  ).rejects.toThrow("Identity email delivery refused: 429");
  expect(send).toHaveBeenCalledOnce();
});
