# Releasing and selling Pro

Run `npm run launch:check` at any point. It changes nothing and lists what's left.

## 1. Sign and notarize the Mac apps

You need a paid Apple Developer membership and a **Developer ID Application** certificate in your keychain. An "Apple Development" certificate isn't enough: other people's Macs will still warn.

Save the notarization login once. It prompts for an app-specific password:

```sh
xcrun notarytool store-credentials wavbounce
```

Raise `version` and `build.directories.output` in `package.json` together, then build both apps:

```sh
WAVBOUNCE_SIGN_IDENTITY="Your Name (TEAMID)" APPLE_KEYCHAIN_PROFILE=wavbounce npm run release:mac
```

Leave out the `Developer ID Application:` prefix. The command stops if signing, notarization or stapling didn't happen. Add `-- --dry-run` to print the steps without building.

To make the final release report require notarization, run `tools/verify-release.cjs` with `WAVBOUNCE_REQUIRE_NOTARIZED=1`.

## 2. Windows

`npm run pack:windows` still produces unsigned files, so SmartScreen will warn. Signing needs a Windows code-signing certificate or service and isn't set up here.

## 3. Make license keys

Run these on the computer that holds the signing key:

```sh
node tools/issue-license.cjs check
node tools/issue-license.cjs batch --count 100
```

`check` confirms the key matches the app. `batch` writes one key per line to `~/.wavbounce/batches/` and records each serial in `~/.wavbounce/issued.csv`, so batches never repeat. Back up `~/.wavbounce` somewhere private. If the signing key is lost, you can't make more keys for the apps people already have.

Batch keys start with `WB2-` and are 98 characters, so they fit stores that limit uploaded keys to 100. **Version 0.5.1 can't read them.** Publish the new version before selling. Older `WB1-` keys, including named ones from `issue --name`, keep working.

## 4. Open the store

1. Choose a store that takes your own list of keys and gives each buyer the next unused one. Check its key length limit, fees, sales-tax handling and what happens when the list runs out.
2. Upload the batch file.
3. Put the store page's https address in `PURCHASE_URL` in `desktop/store.cjs`. The app then shows **Buy WavBounce Pro**.
4. Update the README's status, first-launch and Pro sections.
5. Buy one yourself and activate it in the published build.

Keys are checked offline, so a refunded or shared key keeps working. Refunds don't switch Pro off.

## 5. Before publishing

Do the hands-on tests in [ACCEPTANCE.md](ACCEPTANCE.md).
