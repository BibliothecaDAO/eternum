# On call

The status monitor (`apps/status-monitor`) probes every public path once a minute and shows every component below on the
status page. Only an outage players feel, which only the owner can end, is emailed, on production only, to the address
production's setup recorded (`alertEmail` in the private directory's `inputs.json`):

- the component is `play`, `accounts`, `launch`, `sign-in-mails` or a world (`shard:<chain>`);
- and it has been down, not merely degraded, for ten minutes without a break.

The outage and its recovery are each emailed exactly once; components that cross the ten minutes in the same minute,
such as a world and launches when the box stops, share one email, and so do their recoveries. At most four emails go out
in any 24 hours (`status_alert_capped` in the log when one is held back), each held until a day after an hour past its
last hand-off to Resend, so a send delayed by a Resend outage, a slow send or a lost answer still counts: the fourth
says the earliest time email can resume, and a change made meanwhile is emailed then only if it is still true. Shorter
outages, slowdowns and every other component stay on the status page; read it first. Each email is recorded in the
monitor's state before it is sent and retried as recorded until Resend confirms it; one Resend has not confirmed within
23 hours is dropped and logged as `status_alert_expired` (the status page still shows the incident), because past
Resend's 24-hour key a resend could be a second email. The email names the component; find it below. Dev is
`play.dev-realms.party` and the box's dev shard is `realms-dev`. Production is `play.realms.party`, and its Worker names
drop `-staging`.

Commands for the box run there (`ssh realms-dev`). Worker logs need the Cloudflare token:
`pnpm --dir <app> exec wrangler tail <worker>`.

## shard:<chain> — a world's Herald or node

Herald is behind the node by more than 2 blocks (degraded) or more than 10 (down), or the node's head is older than 30 s
(degraded) or 120 s (down). Players see stale or frozen state.

1. `curl -s https://herald.dev-realms.party/health`: confirmed block, decoded models, undecodable events.
2. `sudo docker ps -a --filter name=realms-dev- --format '{{.Names}} {{.Status}}'`: something restarting or exited.
3. `sudo docker logs --since 15m realms-dev-madara-1 2>&1 | tail -50`, then
   `sudo docker compose -p realms-dev logs --since 15m herald 2>&1 | tail -50` (a deploy changes Herald's container
   name). A node that does not start: [repair it](#a-node-that-does-not-start), before any restore.

## node:<chain> — a world's node memory

The node uses a quarter of the host's memory or more (degraded) or two fifths (down), or no node runs in its slice
(down), or the shard's metrics collector has not sampled it for a minute (degraded). A node is capped at 48 GB, about
half of the host: at the cap it is killed and starts again by itself. A node started before the cap came has none and
grows until the host runs out: `sudo docker inspect -f '{{.HostConfig.Memory}}' realms-dev-madara-1` says 0.

1. `curl -s https://herald.dev-realms.party/health`: `node` holds the last sample (`memory_bytes`, `host_memory_bytes`,
   `sampled_at`); `null` means Herald cannot read the collector's file.
2. `sudo docker stats --no-stream realms-dev-madara-1 realms-dev-metrics-1`: the node's memory now, and whether the
   collector runs.
3. `sudo docker logs --since 1h realms-dev-madara-1 2>&1 | tail -50`.
4. A capped node needs nothing from you: tell the owner that it grows, and why it does is the thing to find. Never stop
   or restart a node without the cap, and never cap one that runs without `--flush-every-n-blocks=1000`: starting again,
   it reads back all it had not written to disk, which can take more memory than the box has, and it does not come back.
   Give that one room instead: stop the builds and tests on the box (`sudo docker stats --no-stream`, `top -o %MEM`),
   and tell the owner.
5. A node that died and does not come back is repaired, as below.

### A node that does not start

It exits or restarts again and again, killed for its memory or logging `Cannot revert trie state`. The chain is not
lost.

1. `sudo docker stop realms-dev-madara-1`: each new start takes the box's memory again.
2. Repair a copy with `repair_node_copy.py`, which loses no confirmed block, before any restore of an older backup,
   which loses every block since ([deploy/shard](../shard/README.md#operations-back-up-and-restore)). `prove` changes
   nothing; the owner says yes before `place`.
3. `sudo docker start realms-dev-madara-1`. When `prove` refuses, read its reason and tell the owner: restoring a backup
   is their decision.

## launch — game launches

The launch Worker reports a failed or stranded run, or a launcher that could not join. A game is not being created. A
failed run is not retried by itself.

1. `curl -s https://play.dev-realms.party/api/factory/health`: every failure it reports, each with its game or slot and
   code.
2. `pnpm --dir apps/launch-service exec wrangler tail realms-launch-staging`: the failing step, live.
3. `sudo docker logs --since 30m realms-dev-rpc-1 2>&1 | grep rpc_refused | tail`: the RPC's refusals of the launcher's
   writes, each with its reason.

## relay — value relay

The value relay is halted on a row, one of its shard jobs failed, or it has not checked in for five minutes. Halted or
silent, it relays no rewards or chest payouts. A failed job stops only its own work, and is tried again each minute:

- `settle ended games`: a game that ended is not settled.
- `pay race rewards`: a finished race's rewards are not posted or paid.
- `keep the Deep paid`: no money is held up. After a quiet spell the first players in the Deep are asked to try again.

1. `curl -s https://play.dev-realms.party/api/value/health`: each shard's `halted` row, and `job_failures` with the job
   and its game.
2. `pnpm --dir apps/value-relay exec wrangler tail realms-value-relay-staging`: why it halted.
3. After fixing the cause, `POST /api/value/operator/reset` with the operator token and `{chainId,row,reason}`
   (`apps/value-relay/README.md`). Reset requires a confirmed paused ledger and refuses if any discarded claim was paid
   on L2. Replay the original signed transactions before recovery; a new withdrawal hash could pay twice.

## monitor — value monitor

The ledger watcher has not checked in for two hours (it audits every hour, and sooner after a relay write) or reports a
fault. It is the component that pauses payouts on a mismatch.

1. `curl -s https://play.dev-realms.party/api/operator/monitor/health`.
2. `pnpm --dir apps/value-relay exec wrangler tail realms-value-monitor-staging`.
3. Recover a recorded fault with `POST /api/operator/monitor/reset` and `{row,reason}` (`apps/value-relay/README.md`). A
   reset never unpauses the ledger.

## ledger — Starknet ledger

The ledger's pause flag could not be read, payouts are paused (degraded), or Starknet's head is older than 30 s. A pause
is deliberate until someone lifts it.

1. Read the component's name on the status page: "payouts paused" means the flag is set.
2. `pnpm --dir apps/value-relay exec wrangler tail realms-value-monitor-staging`: the monitor pauses on a mismatch.
3. Check Starknet itself: the Alchemy dashboard, or `starknet_blockNumber` on the RPC in `inputs.json`.

## sign-in-mails — the day's sign-in mails

Players asked for `ALARMING_MAILS_A_DAY` sign-in codes or more since midnight UTC
(`apps/realms/server/sign-in-mails.ts`, a 31st of the Resend plan's month). Mail may still leave; past the plan's limit
it does not, and players are sent to Discord or Google. It clears at midnight UTC.

1. In the identity D1, `SELECT network, asked, returned FROM sign_in_mails ORDER BY asked - returned DESC LIMIT 20`: a
   network with hundreds of codes asked and few used is a script (it stops at 600 unused); codes used are players.
2. Players: raise the Resend plan. Scripts on many networks: tell the owner, the next step is a bot check on asking.

## play, accounts, directory, blitz, chat, guardian — public pages and APIs

The page or API did not answer, answered with an error, or took over a second (degraded). `directory` is also down when
any listed world is down.

1. `curl -sI https://play.dev-realms.party/` (play), or the component's route: `/api/health/accounts`, `/api/directory`,
   `/api/slots`, `/api/chat/health`, `/api/guardian`.
2. `pnpm --dir apps/realms exec wrangler tail realms-identity-staging`: identity serves accounts, directory, chat and
   the guardian.
3. Cloudflare's status page, if several components fail together.
4. `directory` lists the one shard the last `deploy:cloudflare` listed, and only that command lists one. After the box
   moves to a new chain, rerun `pnpm run deploy:cloudflare`; to unlist a decommissioned shard without a redeploy, send
   `DELETE /api/directory/shard` with the operator token.

## Payout alerts — the owner's Discord channel

Production's box posts these from beside the co-signer (`deploy/athanor/cosigner/alerts.ts`, every minute). The relay
keeps the list of payouts it owes and could not pay, `waiting` in `<play origin>/api/value/health`; no email is sent
about it, these messages are its only alarm. Each change is posted, and again when it clears; delivery is at least once,
so after a crash or a lost answer a message can arrive twice. On the box: `curl -s 127.0.0.1:<port>/health` (the
co-signer's port in `/etc/payout-cosigner/config.json`), `journalctl -u payout-cosigner -u payout-alerts`.

- **Wallet change held:** a player's Realms ID asked to be paid at a new wallet, and the co-signer refuses it for 24 h.
  If the player didn't ask for it (an identity or Cloudflare compromise), pause the ledger with the monitor or the
  ledger admin before the time in the message. Never delete `wallets.sqlite` to clear a hold. "Accepted after 24 h"
  means the new wallet is now paid; "dropped" means the known wallet came back.
- **The ledger is paused:** the monitor or the ledger admin paused payouts; read the monitor's log (below) for why.
  "Unpaused" means payouts resume.
- **The co-signer has not answered:** `systemctl status payout-cosigner`, then its journal. Withdrawals and prizes queue
  until it answers; nothing is paid without it. "Answers again" closes it.
- **The box has not read the ledger RPC:** ten minutes without one good read, and the co-signer signs nothing. Ask the
  `l2RpcUrl` of `/etc/payout-cosigner/config.json` from the box; a reader that refuses is replaced there by
  `PUBLIC_L2_RPC_URL` of `packages/chain/src/endpoints.ts`, then `sudo systemctl restart payout-cosigner`. "Reads again"
  comes only after ten minutes without a miss.
- **The last two hourly backups did not succeed:** `systemctl status shard-backup`, then `journalctl -u shard-backup`.
  The chain is not affected; what is lost is the newest copies, and the older ones stay. A deployment that held the box
  through both runs does this too, and the next run closes it. After fixing the cause,
  `sudo systemctl start shard-backup` runs it now: it is safe to rerun. "Succeeded" closes it.
- **The box has not read a working relay:** ten minutes without a good answer from `<play origin>/api/value/health`, or
  the relay's last check is over five minutes old. Read `shard` there, then the relay's log. "Works again" closes it.
- **Payouts have waited:** the relay has tried to pay for 15 minutes. While any waits, others add no message; `waiting`
  names them all, each with its reason and since when. `cosigner_unavailable` is a refused signature: read the
  co-signer's journal and ask its ledger RPC first. "No payout waits any more" closes it. A player without a linked
  wallet, a wallet change on its 24 h hold and a pool not unlocked yet are waits by the rules and never listed.
- **Not paid until a person decides:** each such payout is announced once. A message names three at most, with their
  reasons; `waiting` in the same health lists every one, `needsPerson` marking these. Settle them all: a race prize must
  be paid within seven days of the race's post, after that the race closes and the prize goes to the treasury.
- **No message at all for a day of payouts** is not proof of health: `systemctl list-timers payout-alerts.timer` shows
  the last run, and a failed run (an unreachable Discord) is in `journalctl -u payout-alerts`.

## Refused plays

A player's report that an action failed: every play the stamping RPC refuses is logged with its reason and sender.

1. `sudo docker logs --since 1h realms-dev-rpc-1 2>&1 | grep rpc_refused | grep -i <account> | tail`
2. Each `reason` is a rule in `packages/provider/src/play-refusal.ts`: `in-flight`, `nonce`, `deadline`, `stamp`,
   `validation`, `unavailable`. Code `-32011` is a write whose outcome is unknown; `-32005` is the rate limit.
3. `curl -s https://herald.dev-realms.party/health` if the reasons are `deadline` or `unavailable`: the node is slow.

## Wallet recovery check

The identity Worker reads every Realms wallet's recovery on chain every six hours and emails the alert address, on
production only, at most four times in 24 hours. It shows on no status page.

- **"A wallet is in recovery that we did not start":** the row number is `default_wallets.rowid` in the identity D1. The
  wallet's passkey can cancel until the date in the email. One email goes out per recovery.
  1. `SELECT rowid, * FROM default_wallets WHERE rowid = <row>` and `SELECT * FROM wallet_recoveries` for its
     `realms_id`: a row there with another passkey, or none, confirms it.
  2. Call `get_escape_and_status` on the wallet's address for the new owner it names.
- **"The wallet recovery check cannot read the wallets":** its reads have failed for ten minutes; it tries every five.
  `wrangler tail` the identity Worker for `identity_cron_step_failed` with step `check wallet recoveries`; an RPC quota
  is the usual cause. One email goes out per outage, and none when it ends: `SELECT * FROM wallet_recovery_check` shows
  `failing_since` empty again.

## Changing the alert address

Edit `alertEmail` in production's `inputs.json`, then run
`pnpm run setup production "$HOME/.realms-production" --apply`. Setup re-sends a Worker secret whose value changed, so
the status monitor's and the identity Worker's `ALERT_EMAIL` are replaced in place and alerts never stop.
`deploy:cloudflare` installs the identity Worker's alone. Dev has no alert address.
