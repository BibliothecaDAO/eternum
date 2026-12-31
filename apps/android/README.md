# Realms for Android

Both Trusted Web Activities load the live game in Chrome at `https://play.realms.party`. The direct APK opens
`/?channel=android-apk` with the Shop enabled. Play opens `/?channel=play` with web checkout closed pending Play
Billing. The two packages install side by side. They share Chrome storage, passkeys and web updates.

## Build and sign

Use JDK 17 and set `ANDROID_HOME` to an Android SDK with platform 36. Run these commands from `apps/android`. Keep
keystores outside the repository, mode 0600, with offline backups. Use separate direct signing and Play upload keys.

For sideloads export `DIRECT_KEYSTORE` (absolute path), `DIRECT_STORE_PASSWORD`, `DIRECT_KEY_ALIAS` and
`DIRECT_KEY_PASSWORD` from your private environment. Keep the same signing key for updates.

```bash
./gradlew assembleDirectRelease
apk=app/build/outputs/apk/direct/release/app-direct-release.apk
apksigner verify --print-certs "$apk"
adb install -r "$apk"
```

For Google Play the Android workflow and the local command produce an unsigned bundle. Sign it locally with the upload
key. Set `PLAY_UPLOAD_KEYSTORE` to its absolute path and `PLAY_UPLOAD_ALIAS` to its alias. Enter passwords at the
prompts.

```bash
./gradlew bundlePlayRelease
jarsigner -keystore "$PLAY_UPLOAD_KEYSTORE" -signedjar /tmp/realms-play.aab \
  app/build/outputs/bundle/playRelease/app-play-release.aab "$PLAY_UPLOAD_ALIAS"
jarsigner -verify /tmp/realms-play.aab
```

Upload the signed bundle to Play Console for internal testing. Hold distribution until Play checkout restrictions
survive deep links and reloads on device, including when storage is unavailable. The client launch signals alone cannot
prove the install source to the server.

For local debug builds run `./gradlew assembleDirectDebug assemblePlayDebug`. Debug keys normally show Chrome's URL bar.

## Digital Asset Links

Edit `distributions` in `twa-manifest.json`. Gradle reads each package ID and launch channel there. The game build
writes `/.well-known/assetlinks.json` from the same packages. Each `fingerprints` array takes uppercase SHA-256 strings
of 32 colon-separated bytes, one per installed signing certificate.

- For `direct` use the APK signer from the following command.

  ```bash
  keytool -list -v -keystore "$DIRECT_KEYSTORE" -alias "$DIRECT_KEY_ALIAS" | grep SHA256
  ```

- For `play` use the **App signing key certificate** in Play Console under App integrity. The upload key only signs the
  bundle sent to Google.

An empty list omits that package. Two empty lists omit the file. After web deployment check
`curl -fsS https://play.realms.party/.well-known/assetlinks.json` against both installed certificates.

Change the shell in Gradle and the manifest directly. Bubblewrap regeneration would overwrite the flavors and shared
link filters. Raise `appVersionCode` and update `appVersionName` in `twa-manifest.json` for each shell release.

## Device checklist (#5193)

The system back runs the page's `history.back()`, and Chrome closes the app when the page has no history left. The
client's side is tested: back closes an open sheet and leaves the page under it
(`src/ui/design-system/kit/kit.test.tsx`), and back from a game's pages and from its map returns to the page before the
game (`src/ui/features/frontier/frontier-hud.test.tsx`). With both release builds installed, check each one.

- [ ] Verify the Shop opens on direct and stays closed on Play after reload and a shared link with
      `?channel=android-apk`.

- [ ] Launched from the icon, the home page opens full screen. Back closes the app; it never shows a blank page.
- [ ] In a game, on the map: back returns to the home page, and back again closes the app.
- [ ] On the map with a sheet open (the Menu, the Season): back closes the sheet and the map stays.
- [ ] A `https://play.realms.party/g/<code>` link tapped in Messages opens the app on that page; back returns to
      Messages. A `/results/` link does the same. A `/blitz/` link opens in Chrome.
- [ ] Turning alerts on in the game shows Android's notification prompt for Realms (Android 13+), and the "Alerts are
      on" push arrives under Realms with the white badge icon.
- [ ] With the app swiped away, an "army under attack" alert (`apps/realms/server/shard-notifier.ts`, sent through
      `push-notifications.ts`) arrives, and tapping it opens the app on that game.
