# App faces

The faces `src/tokens.ts` names (`FONTS`, one role each as the Realms Brand Deck v3 sets them), served from the app so
no page asks a font service. Each is under the SIL Open Font License 1.1; its licence text is the `.OFL.txt` file beside
it, and the Credits and licences page lists them.

- `realms-titling-bold.woff2`: Realms Titling Bold, a game's title at 32 px and above. The brand kit's file
  (`Realms-Brand-Kit-v3/02-Fonts/Realms-Titling/RealmsTitling-Bold.woff2`), unmodified. Its licence is
  `realms-titling-bold.OFL.txt`; its upstream notices are `realms-titling-bold.NOTICES.txt` and the licences they name,
  `realms-titling-bold.cinzel-decorative.OFL.txt` and `im-fell-english-sc-regular.OFL.txt`.
- `realms-letterpress-sc-regular.woff2`: Realms Letterpress SC, headings: IM FELL English SC (Igino Marini) with its ten
  figures redrawn, under a name of its own because "IM FELL English SC" is a Reserved Font Name. Its source is
  `packages/notifications/assets/RealmsLetterpressSC-Regular.ttf`, which the email headers are lettered from. To replace
  it, replace the source, then run `pnpm --dir apps/game brand:display-font`, which writes the served file here, for the
  site (`apps/web`) and for the admin page (`apps/admin`), and `pnpm --dir packages/notifications build:email-art`. Its
  licence is `realms-letterpress-sc-regular.OFL.txt`.
- `exo-2.woff2`: Exo 2 (Natanael Gama, The Exo 2 Project Authors), everything read, the HUD included, as Google Fonts
  serves it (Latin, variable weight 100–900): the kit's Regular and SemiBold are two of its weights, and the HUD reads
  its 500 and 700 too. Its licence is `exo-2.OFL.txt`.
- `cinzel-regular.woff2`, `cinzel-semibold.woff2`: Cinzel (The Cinzel Project Authors), buttons, tabs and the bar's
  places. The brand kit's files (`02-Fonts/Cinzel`), unmodified. Its licence is `cinzel.OFL.txt`.
- `realms-plain-r.woff2`: the one letter R of `cinzel-semibold.woff2`, for "R" and "r" alike, on the big buttons, whose
  other letters are Realms Titling's. `pnpm --dir apps/game brand:plain-r` writes it. Its licence is `cinzel.OFL.txt`.

To replace another file, copy the new release unmodified and update its licence file from the release's OFL.txt.
