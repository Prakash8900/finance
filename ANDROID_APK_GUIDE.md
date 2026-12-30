# Fibbl — Offline Native Android APK Build Guide (Free, Bina Android Studio)

Uptodown ne PWABuilder TWA reject kiya kyunki woh sirf website link kholta tha. Ab Fibbl ek **100% offline Capacitor Android app** (`com.fibbl.cashbook`) ke roop mein configured hai jismein ye **real native Android features** hain:

- **Offline Bundled App** — saari HTML/CSS/JS files APK ke andar packaged hain (pehle launch se offline chalti hai, koi website URL load nahi hota).
- **Fingerprint / Face + 4-Digit PIN App Lock** — Settings → Security & App Lock se on karo (background mein 30 sec baad auto-lock).
- **Native Scheduled EMI Alarms** — app band hone par bhi Android OS reminders (due date se 3 din pehle + due date par subah 9 baje).
- **Native Save & Share Sheet** — Excel `.xlsx`, CSV, Reports aur JSON Backups direct WhatsApp/Drive/Files mein share & `Documents/Fibbl/` mein save.
- **Android Hardware Back Button, Status Bar Theme Sync & Haptics**.

---

## Step 1: Code GitHub par Push karo
AI Studio se apne GitHub repo (`Prakash8900/finance`) par latest code push/sync karo.

## Step 2: Free APK Build chalao (GitHub Actions)
1. GitHub par apna repo kholo → upar **`Actions`** tab par click karo.
2. Left side mein **`Build Fibbl Android APK`** select karo.
3. Right side mein **`Run workflow`** → green **`Run workflow`** button dabao.
4. ~4–6 minute wait karo jab tak green checkmark `✓` na aa jaye.
5. Us run ko kholo → neeche **Artifacts** section se **`Fibbl-Android-APK`** download karo aur ZIP extract karke **`Fibbl-Android.apk`** nikal lo.

> **Important (Permanent Keystore for Future Updates):**
> Agar GitHub Secrets set nahi honge toh workflow temporary key se sign karega (pehle install/test ke liye chalega). Permanent updates ke liye GitHub → **Settings → Secrets and variables → Actions** mein ye 4 secrets add kar sakte ho (PWABuilder wala `signing.keystore` ya apna naya keystore use kar sakte ho):
> - `KEYSTORE_BASE64` (keystore file ka base64)
> - `KEYSTORE_PASSWORD`
> - `KEY_ALIAS`
> - `KEY_PASSWORD`

## Step 3: Uptodown par Resubmit karo
- Naya package name: **`com.fibbl.cashbook`** (purane `app.netlify.fiibble.twa` se alag — kyunki ab ye real offline native app hai, TWA nahi!).
- Upload **`Fibbl-Android.apk`** aur **Reviewer Notes / Description** mein clearly mention karo:
  > *"Version 2.4 is a fully offline Capacitor Android application (all web assets bundled locally inside the APK — does not load an external URL). Native Android features added: Biometric Fingerprint/Face & PIN App Lock, OS-level scheduled EMI AlarmManager notifications when the app is closed, native FileSystem save & Android Share Sheet for Excel/PDF/JSON exports, native hardware Back Button navigation, Status Bar theming, and Haptic feedback."*

## Note
- Web / Netlify version (`https://fiibble.netlify.app`) bilkul pehle jaisa kaam karta rahega.
- `uptodown-images/` mein aapki 3 portrait screenshots aur `1024×500` featured image pehle se ready hain.
