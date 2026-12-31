# Realms desktop

The desktop window runs the hosted game. The game keeps ownership of accounts, signing, rendering and saves. The shell
adds a persistent browser profile, window geometry and a narrow browser handoff. It bundles the game address constants
and builds its icon from the existing Realms contour mark.

## Run

Install from the workspace root with `pnpm install --frozen-lockfile`. Run the following in `apps/desktop`.

| Command                                                     | Destination                                      |
| ----------------------------------------------------------- | ------------------------------------------------ |
| `pnpm dev`                                                  | `https://play.realms.party/?channel=desktop`     |
| `pnpm dev:staging`                                          | `https://play.dev-realms.party/?channel=desktop` |
| `REALMS_DESKTOP_URL=http://localhost:3000 pnpm dev --local` | An existing local server                         |

Close the window before changing targets. The origin override takes priority over `--dev`. Loopback requires `--local`
and an explicit port on HTTP localhost or HTTPS 127.0.0.1 with a trusted certificate.

In Connect, choose a social provider. Finish in the system browser and enter its six-digit code in the original window.
Only the literal `realms://return` wakes that window. It carries no credentials. Closing the window quits and saves its
bounds. WebGPU and WebGL2 use Chromium defaults.

## Verify

Run `pnpm typecheck` and `pnpm test`. On Linux, `pnpm prove` builds and launches Electron headlessly with a temporary
profile and local page, checks navigation and the preload boundary, and opens the wake link in a second process. It
writes `desktop.png` under `$FLOW_TMP` or `release/proof`. Verify real provider sign-in, graphics and passkeys on
release hardware separately.

## Package

Run `pnpm pack:linux` for AppImage, `pnpm pack:win` for NSIS and portable, or `pnpm pack:mac` for DMG and ZIP on the
target OS. Outputs go to `release/`. Use the installer or desktop integration for protocol registration.

Supply the signing certificate via `CSC_LINK` and `CSC_KEY_PASSWORD` (Windows can use `WIN_CSC_LINK` and
`WIN_CSC_KEY_PASSWORD`). Keep secrets outside the repository. Sign the Linux release with the distribution key.

For macOS, enable Associated Domains for `party.realms.desktop`. Set `APPLE_TEAM_ID` before building to generate the
application identifier. Supply a matching Developer ID profile with
`pnpm pack:mac --config.mac.provisioningProfile=/absolute/path/to/profile.provisionprofile`. Set `APPLE_ID` and
`APPLE_APP_SPECIFIC_PASSWORD` for notarization. Verify the signed entitlements, embedded profile and stapled ticket
before distribution. Serve `https://play.realms.party/.well-known/apple-app-site-association` with `webcredentials.apps`
containing `TEAMID.party.realms.desktop`, replacing TEAMID with the signing team ID. Test creating and reusing a
credential on signed macOS and Windows Hello builds.
