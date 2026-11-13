# 🕌 Masjid Manager Lite (React Native App)

The official lightweight Android application for **Masjid Manager**, packaged for the Google Play Store with native Android integration.

---

## ⚡ Highlights

- **Instant Updates via `git push`**: Any update pushed to your web application (`https://www.masjidmanager.in`) immediately updates the app on all users' devices without requiring a Play Store review!
- **Play Store Compliant**: Configured with Android API 34+ target, unique namespace `org.masjidmanager.lite`, and `.aab` (Android App Bundle) support.
- **Native Hardware Back Navigation**: Smoothly navigates web history backwards instead of accidentally quitting the app, plus double-tap to exit at root.
- **Native Offline Protection**: Replaces generic browser connection errors with an Islamic-themed "No Internet Connection" screen and a single-tap retry button.
- **High Performance WebView**: Full session persistence, HTML5 local/session storage, persistent cookies, and top-bar loading indicator.

---

## 🚀 Running Locally

### 1. Start the Expo Dev Server
```cmd
cd "Lite App\rn-app"
npm start
```

### 2. Test on Android
- **Physical Phone (Fastest)**: Install the **Expo Go** app from the Google Play Store on your phone, then scan the QR code displayed in your terminal.
- **Android Emulator**: Press `a` in your terminal to launch on a running Android Studio emulator.

---

## 📦 Building for Testing & Play Store

We have configured `eas.json` with two profiles:

### Option A: Build a Test APK (Direct Phone Installation)
To generate a standalone `.apk` you can share via WhatsApp or Google Drive and install directly on any Android phone:
```cmd
npx eas-cli build --platform android --profile preview
```

### Option B: Build the Production AAB (For Google Play Console)
To generate the final `.aab` file required by the Google Play Store:
```cmd
npx eas-cli build --platform android --profile production
```

*(Note: The first time you run this command, EAS will ask you to log in to your free Expo account and will automatically generate and securely manage your Android Keystore for you!)*

---

## 📂 Project Architecture

```
Lite App/rn-app/
├── App.tsx                     # Root component with SafeArea & StatusBar
├── app.json                    # Expo & Android Play Store configuration
├── eas.json                    # EAS Cloud build profiles (APK preview & AAB production)
├── src/
│   ├── components/
│   │   ├── OfflineView.tsx     # Native offline fallback & retry UI
│   │   └── ProgressBar.tsx     # Animated top-bar loading indicator
│   ├── config/
│   │   └── appConfig.ts        # Production URL, user-agent, intent schemes
│   ├── constants/
│   │   └── theme.ts            # Masjid green & gold color design tokens
│   └── screens/
│       └── MainWebView.tsx     # Core webview engine with back-button interception
```
