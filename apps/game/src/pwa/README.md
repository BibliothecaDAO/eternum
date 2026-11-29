# Installation and update delivery

Install Realms is available on landing pages and in game Settings. The app-root listener saves Chrome's
`beforeinstallprompt` event until the player clicks the control. Browsers without that event get installation
instructions, including Safari's Share/Add to Home Screen and File/Add to Dock flows. The control hides in standalone
mode and after `appinstalled`. Installation does not request notification permission or activate a waiting worker.

Inside the store apps (`src/runtime/distribution-channel.ts`) the client counts as installed, so nothing offers to
install it. The iOS app registers no service worker (`runsServiceWorker`): its web view runs workers only for App-Bound
Domains and the app does the worker's jobs natively, so no update is offered there either; each launch loads the current
page. The Android app keeps the worker, which delivers its web push.

The manifest, worker, offline document and icons are generated/verified by the production build. Service-worker
registration is production-only; a Vite development server is not a complete installation test.

The build stamps the client release into the worker. The update prompt asks a waiting worker which release it serves and
appears once per worker, only when that release differs from the running page's: pages always load current HTML, so a
page opened after a deploy already runs the new client while the previous worker still controls it.

Release probes and notification requests use scoped MessageChannels: success, invalid replies, send failures, timeout
and cancellation close both ports. An explicit `null` release identifies a legacy worker; a silent worker times out and
can be queried again on focus. Update always opens the new version: it asks the worker waiting at that moment to take
over (a newer one, if the offered worker was replaced meanwhile) and reloads the page at once, without waiting on the
worker or on an action in flight, which is already sent and whose outcome the reopened page reads. Unmounting stops
probes and foreground-lease refreshes; it does not unregister the installed worker or reload other tabs.

Run `pnpm --dir apps/game test src/pwa` for update, cancellation, offline navigation, lease and notification-delivery
checks, and `pnpm --dir packages/notifications test` for payload contracts. Validate installation with a production
build and preview. Measure `dist/sw.js` separately from page assets: the worker has its own bundled validator and Effect
runtime, so page chunk totals do not include its cost.

## Cache policy

`public/_headers` asks browsers to revalidate the worker, manifest and offline document. The custom domain also passes
through its environment's Cloudflare zone (`realms.party` in production, `dev-realms.party` in staging), which can
override those headers. The September 2026 audit found `no-cache` for `eternum-game.pages.dev/sw.js` but `max-age=14400`
for the same file on `play.realms.party`.

Before publishing, `ensure-pwa-cache-rule.mjs` maintains one named Cache Rule for exactly that hostname and `/sw.js`,
`/manifest.webmanifest`, `/offline.html`. It sets both browser and edge TTL modes to `respect_origin` and puts the rule
after broader overrides. It uses individual-rule POST/PATCH operations and never replaces the zone's ruleset. An
already-correct rule causes no mutation. Other assets and hostnames retain their existing cache policies.

The deployment's `CLOUDFLARE_API_TOKEN` must retain Pages deployment access and also have Zone Read and Cache Rules Edit
access for the environment's zone (`CLIENT_ZONE`). Missing or insufficient permissions stop the workflow before
publication. Configure that access before merging this deployment change. The script resolves the zone by its exact
name; no zone-wide Browser Cache TTL setting is changed. See Cloudflare's
[Cache Rules API](https://developers.cloudflare.com/cache/how-to/cache-rules/create-api/) and
[TTL settings](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/).

After publication, `verify-client-deployment.mjs` checks the public worker, manifest and offline document for correct
bytes, MIME type and browser revalidation headers, alongside the existing module/HTML checks. A four-hour worker cache
policy can no longer pass the deployment gate. This verification uses HTTP requests and does not restore the retired
browser lifecycle runner.
