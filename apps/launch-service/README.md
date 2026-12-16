# Launch service

The launch Worker serves `/api/factory/*` and `/api/slots/*` beside identity. Identity owns sessions and official shard
membership. `IDENTITY` supplies the directory; `VALUE_RELAY` supplies confirmed, chain-guarded ledger reads and economic
writes. A request can select `?chainId=<official shard>`; with one live shard the selection is unique. Multiple live
shards require a chain. No Worker shard URL or separate ledger URL/address is configured.

Every Worker write requires the operator token, except a signed-in player's place in the Blitz queue. No route opens a
paid Blitz slot. The schedule's `frontier-<start timestamp>` names are reserved. There is no general factory create-run
route or wallet authority; the testnet-game route is the exception. The timetable exposes `slotId`; completed game
directory rows carry that same field: null for every game outside a paid slot (Frontier, Eternum, and a matched Blitz).
The environment address book supplies the ledger and L2 chain. No directory row carries economic addresses or a
free/paid entry payload.

A paid Blitz slot the ledger already holds never freezes or launches; its only way out is the refund. Before close the
operator's refund cancels it, after its end it aborts it, and every registrant then reclaims the exact payment from the
ledger. D1 keeps schedule and job metadata, never a copy of a paid roster.

The registrar serializes its device's shard writes and creates open-entry games. The launch service records no game
results, and nothing posts one: the value monitor pauses payouts on any result the ledger records. Migration 0015
deletes every paid-slot game run that never launched, so none can run or be continued as an open-entry game.

Normal game names cannot start with `check-`. Operator-only `/api/factory/operator/launcher/enrol` enrolls the Worker's
own signer. Deployment registers the shard as pending, enrolls the Worker, hands it the launcher role, and reads that
role back on chain before activation. Pending shards stay invisible to players.

Runtime settings include `BASE_URL`, `ENVIRONMENT`, and the `LAUNCH_DEPLOYER_PRIVATE_KEY` and `OPERATOR_TOKEN` secrets.
`wrangler.jsonc` declares the identity, relay, D1 and registrar bindings. No hosting, secret provisioning or live
deployment is performed by this change.

POST `/api/factory/testnet-games` with the operator Bearer token and `{"startsAt", "endsAt", "speed"?}` queues a testnet
game: a Frontier game named `testnet-<start timestamp>`, which is never the season (a Frontier game is the season only
when the calendar named it `frontier-<start timestamp>`, `isSeasonGame` in packages/types). Production takes speed 1
only; staging also takes the Frontier dev rehearsal speeds (4 or 12, in dev mode). Start and end must fall on the game's
army tick (120 s at 1x, 30 s at 4x, or 10 s at 12x); the end is the operator's end of the game. The Worker creates and
records it like any launch, so Play lists it and every release advances it. The same start returns the same run; another
end for that start answers 409. The deployer CLI refuses a scaled preset.

A Blitz game opens only through matchmaking. While the window is open, a signed-in player joins with POST
`/api/blitz/queue`, stops looking with DELETE and reads the queue, the window and their match with GET. A player's Blitz
rating is read at join through the Games `family_view` of the Blitz prizes slot. The Matcher Durable Object passes over
the queue every second: the longest-waiting player is grouped with the nearest ratings within the allowed gap (200, 100
more every 30 s they have waited, any gap from 3 minutes), and six people make a match. A player stays queued until six
are found or they stop looking; when the window closes, everyone still waiting is told no match was found. Every number
is in `src/matchmaking.ts`. A match is created to start a minute after it is made: the registrar creates
`blitz-<start timestamp>-<match>`, records its six players and seats them with the launcher key, and the game id shows
only once every castle stands. Each player's client then sends `EnterMatch`; when the sixth enters, the game starts at
once, keeping its length, and a player whose client never arrives finds it running at the minute. The operator opens the
window with POST `/api/blitz/window` `{"closesAt"}` and closes it with DELETE; on dev the cron tick opens it every day
from 18:00 to 22:00 UTC, once a day, so an early close holds. On dev, POST `/api/blitz/test-accounts` (operator) queues
five test accounts, so one player alone makes a full match through the same queue; those accounts are seated and do
nothing.

To recover a named paid slot, POST `/api/slots/:name/refund?chainId=0x...` with the operator Bearer token. This enables
ledger refunds by cancelling before close or aborting after end; players then claim their own refund. Between close and
end it returns 409 with `retryAfterSeconds`; retry after that delay. A 200 with `refundsEnabled: true` confirms refunds
are enabled (repeating is safe). A linked wallet alone cannot use this recovery route.
