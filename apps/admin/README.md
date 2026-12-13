# Admin

The operator page of one environment, at its admin hostname in `deploy/first/environments.json` (`admin`):
`admin.dev-realms.party` for dev, `admin.realms.party` for production. It reads the environment's launch service and
status-monitor record, sends the launch service's operator actions with the environment's operator token, and logs every
action with the Cloudflare Access identity that sent it. It deploys nothing. The page's Dev/Prod switch opens the other
environment's admin.

| Screen  | Its job                                           | What it calls                                                                                             |
| ------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Games   | See the environment's health and games, start one | status-monitor's `state.json` (R2); launch `GET /api/factory/calendar`, `/api/slots`, `/api/factory/runs` |
| Deploys | Show what runs, and the deploy commands           | launch `GET /api/factory/version` (its published revision), the client's `/sw.js` release, R2 shard list  |
| Chat    | See a room's messages and who is timed out        | identity's `ChatModeration` entrypoint, by service binding                                                |
| Audit   | Show who did what                                 | this Worker's D1 `actions`                                                                                |

Actions, all under `/api/actions/`, each logged before it is sent and completed after (an action whose answer was lost
and is sent again is logged, and sent, twice):

| Action                  | Launch route                                                         | Environments |
| ----------------------- | -------------------------------------------------------------------- | ------------ |
| Refund a slot           | `POST /api/slots/:name/refund`                                       | both         |
| Set a phase             | `PUT /api/factory/calendar/frontier`                                 | both         |
| Continue / delete a run | `POST /api/factory/runs/:environment/:name/actions/continue\|delete` | both         |

Chat acts, `POST /api/actions/chat/<verb>`, call the identity Worker's `ChatModeration` entrypoint, which only a service
binding reaches: `remove-message`, `remove-player-messages`, `time-out` (1 hour, 24 hours, 7 days or 30 days) and
`lift-timeout`. The log keeps the deleted text for thirty days, as chat keeps its messages, counted from when each was
written; a daily run clears it. Deploy the identity Worker before this one: the binding needs its entrypoint.

A chat message holding a word of `apps/realms/server/chat/slurs.ts` is never posted and times its sender out 24 hours:
the player appears under **Timed out** with **Lift**, and the log has no row, as no operator acted.

The request and answer types come from `@bibliothecadao/launch-service/operator-api`; the status record's from
`@realms-world/status-monitor/model`.

## Who may use it

Cloudflare Access decides, and the Worker checks again on every API call: the `Cf-Access-Jwt-Assertion` token's RS256
signature against the team's published keys, its issuer, the route's audience and its expiry; the operator's email comes
from it. The lists live in the environment's private directory as `admin-access.json`; `deploy/first` setup makes Access
match them (README step 9):

- `operators` may open the page. On dev they may also act.
- `writers` (production only, each also an operator) alone may act on production. The Worker holds this list and checks
  the verified email on every `/api/actions/` call. One Access application covers the page: its writes are fetches,
  which could not follow a second application's sign-in.

A write must also come from the page itself: the Worker refuses an `/api/actions/` call whose `Origin` is not its own,
and setup keeps the Access cookie `SameSite=Lax`, so another site cannot send an action with an operator's session.

To grant, add the email and rerun setup with `--apply`. To revoke, remove it and rerun: setup also ends that person's
Access sessions, on every application of the account (Cloudflare revokes a user account-wide).

## Secrets

Setup installs them as Worker secrets, never in the repo, the page or the browser: `OPERATOR_TOKEN` (the environment's
own, from its private directory), `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and, on production, `ADMIN_WRITERS`. The Worker
refuses every call while one is blank. `deploy:cloudflare` creates nothing for it beyond what setup made: it migrates
its D1 database and publishes it with the other Workers.

## Lab

```sh
node apps/admin/scripts/lab.mjs <directory>   # then serve <directory> with any static server
```

It writes the page as the Worker serves it, with `lab/fixtures.js` answering its API calls from fixtures for either
environment (`?environment=production`).
