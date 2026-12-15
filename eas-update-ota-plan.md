# EAS Update (OTA) & Expo Account Migration Plan (`Lite App/rn-app`)

> **Goal:** Migrate the Expo project to your permanent Expo account while preserving the existing Google Play Store Android Upload Keystore, enable Over-the-Air (OTA) JS/asset updates via `expo-updates` + `EAS Update`, and ship `versionCode: 2` to Google Play.

---

## Current Project Snapshot

- **Package / Bundle ID:** `com.masjidmanager.app` (Android) / `org.masjidmanager.app` (iOS)
- **Current App Version:** `1.0.0` (`android.versionCode: 1`)
- **Current Expo Account:** `erik0084` (temporary/mock account)
- **Current EAS Project ID:** `64f213c3-6e8f-4e17-9240-341af435e448`
- **Expo SDK:** `~58.0.19` (`expo-updates` is not installed yet)
- **Local Secrets Folder:** `Lite App/rn-app/secrets/` (created and gitignored in `.gitignore`)

---

## Phase 1: Download & Back Up Existing Play Store Keystore (`secrets/`)

> **Why this is critical:** Google Play requires every future `.aab` update for `org.masjidmanager.app` to be signed with the **exact same Android Upload Keystore** that signed `versionCode: 1` (unless you perform a Play App Signing Upload Key Reset in Google Play Console).

`eas credentials` is an interactive terminal menu — run it directly in your terminal inside `Lite App\rn-app`:

```cmd
cd /d "c:\Users\artiz\Documents\Sahil\Vite\Masjid Full Stack\Lite App\rn-app"
npx eas-cli whoami
npx eas-cli credentials -p android
```

1. Confirm `whoami` shows `erik0084` (the temporary account that built the Play Store release).
2. In the `eas credentials` interactive menu:
   - Select **`production`** build profile.
   - Select **`Keystore: Manage everything about your Android keystore`**.
   - Select **`Download existing keystore`**.
3. Move the downloaded `.jks` file into `Lite App\rn-app\secrets\` (for example: `secrets\masjid-manager-upload.jks`).
4. Also note down the **Keystore password**, **Key alias**, and **Key password** shown by `eas credentials` (or save them in `secrets\credentials.json` — also gitignored).
5. **Never commit `secrets/`**: `.gitignore` ignores `secrets/`, `*.jks`, `*.keystore`, `*.p12`, `*.pem`, and `credentials.json`. Keep an encrypted offline backup (e.g. password manager) of the `.jks` + passwords as well.

---

## Phase 2: Migrate to Your Permanent Expo Account

### Option A: You Downloaded the Keystore in Phase 1 (Recommended)

1. Log out of the temporary account and log in to your **permanent** Expo account (or an Expo Organization you own):
   ```cmd
   npx eas-cli logout
   npx eas-cli login
   npx eas-cli whoami
   ```
2. Remove the old temporary `extra.eas.projectId` (`64f213c3-6e8f-4e17-9240-341af435e448`) from `app.json` so `eas init` links a fresh project on your permanent account:
   ```cmd
   npx eas-cli init
   ```
3. Upload the backed-up keystore to your new permanent Expo project:
   ```cmd
   npx eas-cli credentials -p android
   ```
   - Select **`production`** → **`Keystore: Manage everything about your Android keystore`** → **`Set up a new keystore`** → **`Upload an existing keystore`**.
   - Point it to `secrets\masjid-manager-upload.jks` and enter the Keystore password, Key alias, and Key password from Phase 1.

### Option B: Fallback (If You Cannot Access `erik0084` Keystore)

1. Log in to your permanent Expo account, remove `extra.eas.projectId` from `app.json`, and run `npx eas-cli init`.
2. Let EAS generate a new Android keystore via `npx eas-cli credentials -p android` and download its public `.pem` certificate.
3. In **Google Play Console → Setup → App signing → Request upload key reset**, upload the new `.pem` certificate and wait for Google's approval (~24–48 hours).

---

## Phase 3: Install & Configure `expo-updates` (Official Path)

> **Important:** Always use `npx expo install` and `eas-cli update:configure` rather than manually inventing `updates.url`, `runtimeVersion`, or `eas.json` channel fields.

1. Install the SDK-compatible version of `expo-updates`:
   ```cmd
   npx expo install expo-updates
   ```
2. Run the official EAS Update configurator:
   ```cmd
   npx --yes eas-cli@latest update:configure
   ```
3. Review the generated diff in:
   - `app.json` (`updates.url`, `runtimeVersion`)
   - `eas.json` (auto-adds `"channel"` matching each build profile name such as `"development"`, `"preview"`, `"production"`)
   - `android/` native configuration (or re-run `npx expo prebuild --platform android --no-install` if needed)
4. Run TypeScript check:
   ```cmd
   npx tsc --noEmit
   ```

---

## Phase 4: Build & Ship `versionCode: 2` to Google Play Store

Because we added native modules (`expo-file-system`, `expo-sharing`, `@react-native-async-storage/async-storage`, `DirectDownloadModule.kt`) **and** `expo-updates`, a Play Store binary update is required once:

1. Bump version numbers in `app.json`:
   - `expo.version`: `"1.0.0"` → `"1.0.1"`
   - `expo.android.versionCode`: `1` → `2`
2. Build and QA a **Preview APK** first on a physical Android phone:
   ```cmd
   npx --yes eas-cli@latest build --platform android --profile preview
   ```
   - Verify direct-to-Downloads PDF/CSV/image saving + status bar notifications + bottom spacing.
3. Build the **Production `.aab`** for Google Play:
   ```cmd
   npx --yes eas-cli@latest build --platform android --profile production
   ```
4. Upload the `.aab` to **Google Play Console → Production → Create new release** (or via `npx --yes eas-cli@latest submit --platform android --profile production`) and roll it out.

---

## Phase 5: Publishing & Testing Future OTA Updates

Once `versionCode: 2` (with `expo-updates` baked in) is installed on devices:

### What Can Use OTA vs. What Needs Play Store

| Change Type | Delivery Method |
|---|---|
| Web app UI, reports, `patchJsPdf.js`, `AppLayout.jsx` (`Masjid-Manager`) | **Vercel deploy** (instant, no EAS needed) |
| Wrapper JS/TS changes in `rn-app` (`App.tsx`, `MainWebView.tsx`, `OfflineView.tsx`) | **`EAS Update` (OTA)** |
| New native modules, Kotlin/Java edits, `AndroidManifest` permissions, icon/splash, SDK upgrades | **New EAS Build + Play Store `.aab`** (`versionCode` +1) |

### Publish an OTA Update

1. Test on `preview` channel first:
   ```cmd
   npx --yes eas-cli@latest update --channel preview --message "fix: wrapper update description" --environment preview
   ```
2. QA on an installed `preview` build using **up to two cold launches** (release builds download updates in the background on launch 1 and apply them on launch 2; fully terminate and reopen the app twice).
3. Publish to `production` only when verified:
   ```cmd
   npx --yes eas-cli@latest update --channel production --message "fix: wrapper update description" --environment production
   ```

---

## Verification Checklist

- [ ] `Lite App/rn-app/secrets/` exists and is confirmed ignored via `git check-ignore -v secrets/`
- [ ] Existing Play Store keystore backed up in `secrets/` and password manager
- [ ] `eas.json` and `app.json` linked to permanent Expo account (`projectId` updated)
- [ ] `expo-updates` installed and configured via `eas-cli update:configure`
- [ ] `npx tsc --noEmit` exits `0`
- [ ] `preview` APK tested on device (downloads, notifications, bottom spacing, OTA test)
- [ ] `production` `.aab` (`versionCode: 2`) uploaded and released on Google Play
