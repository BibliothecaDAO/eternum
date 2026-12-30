# App backgrounds

One background, 18 October 2026. Its metadata-stripped 1536 × 1024 master and exact prompt live here. Existing landscape
source prompts were not present in the repository; the compositions were inferred from the paintings in
`public/images/landscapes`, their SOURCE.md, and the material/light vocabulary in `../facets/style.txt`. The icon
prompt's square composition and transparent background do not apply to landscapes.

- `season-citadel`: Season's long competition, matching winter-fortress's fortress scale, slate clouds and mist, with
  warm stone light. Drawn behind the season's end, a reward and an invite.

Delivery follows the landscape pipeline: metadata stripped, WebP quality 78, widths 800 and 1536, never enlarged.
`delivery.json` records source/prompt/output hashes and byte sizes. Each delivery is capped at 300 KB.

```sh
pnpm --dir apps/game build:app-backgrounds
pnpm --dir apps/game check:app-backgrounds
```
