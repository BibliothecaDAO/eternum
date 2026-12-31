# App faces

The faces `src/tokens.ts` names (`FONTS`, one role each as the Realms Brand Deck v3 sets them), served from the app so
no page asks a font service. The Credits and licences page links each licence. DejaVu uses the Bitstream Vera licence.
The other faces use the SIL Open Font License 1.1.

- `realms-titling-bold.woff2`: Realms Titling Bold, a game's title at 32 px and above. The brand kit's file
  (`Realms-Brand-Kit-v3/02-Fonts/Realms-Titling/RealmsTitling-Bold.woff2`), unmodified. Its licence is
  `realms-titling-bold.OFL.txt`; its upstream notices are `realms-titling-bold.NOTICES.txt` and the licences they name,
  `realms-titling-bold.cinzel-decorative.OFL.txt` and `im-fell-english-sc-regular.OFL.txt`.
- `realms-letterpress-sc-regular.woff2`: Realms Letterpress SC, headings: IM FELL English SC (Igino Marini) with its ten
  figures redrawn, under a name of its own because "IM FELL English SC" is a Reserved Font Name. Its source is
  `packages/notifications/assets/RealmsLetterpressSC-Regular.ttf`, which the email headers are lettered from. To replace
  it, replace the source, then run `pnpm --dir apps/game brand:display-font`, which writes the served file here, for the
  site (`apps/web`) and for the admin page (`apps/admin`), and `pnpm --dir packages/notifications build:email-art`. Its
  licence is `realms-letterpress-sc-regular.OFL.txt` and its upstream notices are
  `realms-letterpress-sc-regular.NOTICES.txt`: the font release's `OFL.txt` and `THIRD-PARTY-NOTICES.txt`, unmodified,
  beside every copy of the font. Replace both here and beside the source with the font; `brand:display-font` copies them
  to the site and the admin page.
- `exo-2.woff2`: Exo 2 (Natanael Gama, The Exo 2 Project Authors), everything read, the HUD included, from Google Fonts
  (Latin, Latin Extended, Cyrillic and Vietnamese, variable weight 100–900): the kit's Regular and SemiBold are two of
  its weights, and the HUD reads its 500 and 700 too. Its licence is `exo-2.OFL.txt`.
- `cinzel-regular.woff2`, `cinzel-semibold.woff2`: Cinzel (The Cinzel Project Authors), buttons, tabs and the bar's
  places. The brand kit's files (`02-Fonts/Cinzel`), unmodified. Its licence is `cinzel.OFL.txt`.
- `realms-plain-r.woff2`: the one letter R of `cinzel-semibold.woff2`, for "R" and "r" alike, on the big buttons, whose
  other letters are Realms Titling's. `pnpm --dir apps/game brand:plain-r` writes it. Its licence is `cinzel.OFL.txt`.

- `noto-sans-{jp,kr,sc}.woff2` use the Japanese, Korean and Simplified Chinese faces of Adobe's Noto Sans CJK variable
  collection. Each serves its own catalog and the ASCII range. See `noto-sans-cjk.OFL.txt`.
- `symbols.woff2` contains the arrows, operators and lightning sign from DejaVu Sans 2.37. See `dejavu.txt`.

Regenerate the language files from the game directory with
`uvx --from 'fonttools[woff]==4.69.1' python -I scripts/build-language-fonts.py Exo2[wght].ttf NotoSansCJK-VF.ttc DejaVuSans.ttf public/fonts`.
The inputs are Google Fonts' `ofl/exo2` variable font, Noto Sans CJK 2.004 and DejaVu Sans 2.37. Run this after adding
characters outside the existing subsets. The brand test checks the served glyph maps against the catalogs.
