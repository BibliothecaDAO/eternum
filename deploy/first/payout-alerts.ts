import { readFileSync } from "node:fs";
import { join } from "node:path";
import { boxSsh } from "./box";
import { PublicError } from "./errors";
import { command, shell } from "./process";
import type { Deployment } from "./main";
import type { Step } from "./run";
import { root, type Target } from "./settings";

/** The owner's private Discord channel webhook, saved by the owner in the production private directory. */
export const ALERT_WEBHOOK_RECORD = "discord-alert-webhook";
const WAITING = {
  "no-cosigner": "Install and start the payout co-signer (deploy/athanor/README.md), then run setup again.",
  "old-checkout": "Update the co-signer's checkout at /opt/eternum to this commit, then run setup again.",
};
const BOX_STATES = ["installed", "unconfirmed", "missing", "no-cosigner", "old-checkout"] as const;
const DISCORD_WEBHOOK = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/**
 * Off-Cloudflare alerts for production payouts (audit N8): the box's minute timer beside the co-signer posts held
 * wallet changes, a paused ledger and a silent co-signer to the owner's channel. Dev sends no alerts. It installs once
 * the co-signer runs, so a first setup waits here. Installing starts the first check at once, whose first message tells
 * the channel it is wired; the step is done only when the box records that Discord accepted it, and until then the
 * timer keeps trying and a rerun of setup checks again.
 */
export function payoutAlertSteps(context: Deployment): Step[] {
  if (context.environment !== "production") return [];
  const webhook = () => savedWebhook(context);
  return [
    {
      name: "Payout alerts",
      payer: "none",
      cost: "0 STRK",
      inspect: async () => {
        const state = await payoutAlertsOnBox(context.target, webhook(), "inspect");
        if (state === "no-cosigner" || state === "old-checkout")
          return {
            done: false,
            waiting: WAITING[state],
            detail: "the alert timer runs beside the co-signer, as its user, from its checkout",
          };
        return {
          done: state === "installed",
          detail:
            state === "unconfirmed"
              ? "installed, but Discord has not accepted the wired message yet (journalctl -u payout-alerts on the box)"
              : "webhook compared on the box through standard input; units, timer and the accepted wired message checked",
        };
      },
      apply: async () => {
        await payoutAlertsOnBox(context.target, webhook(), "install");
      },
    },
  ];
}

function savedWebhook(context: Deployment) {
  const webhook = context.store.readText(ALERT_WEBHOOK_RECORD)?.trim();
  if (!webhook)
    throw new PublicError(`Save the owner's Discord webhook as ${ALERT_WEBHOOK_RECORD} in the private directory`);
  // The address is the channel's credential: the refusal names the record, never its contents.
  if (!DISCORD_WEBHOOK.test(webhook)) throw new PublicError(`${ALERT_WEBHOOK_RECORD} is not a Discord webhook address`);
  return webhook;
}

const INSTALLER = readFileSync(join(root, "deploy/athanor/cosigner/install.sh"), "utf8");

async function payoutAlertsOnBox(target: Target, webhook: string, mode: "inspect" | "install") {
  const state = (
    await command({ argv: boxSsh(target, `bash -c ${shell(INSTALLER)} install.sh alerts ${mode}`), input: webhook })
  ).trim();
  const known = BOX_STATES.find((name) => name === state);
  if (!known) throw new PublicError("The box answered the payout alert check with an unknown state");
  return known;
}
