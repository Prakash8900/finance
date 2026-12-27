# Fibbl — Google Play Store Publish & Earning Guide (Step-by-Step)

Aapka app **Play Store-ready PWA** ban chuka hai! Jab bhi aap Google Play Developer Account bana lo, neeche diye steps follow karke bina Android Studio seekhe isse Play Store par live kar sakte ho.

---

## Step 1: Free Permanent HTTPS Link (Hosting)
Google Play Store ke liye ek permanent `https://` website link zaroori hai.
1. Ye code **GitHub** repository par push karein.
2. **Netlify** / **Vercel** / **Cloudflare Pages** / **GitHub Pages** se free mein deploy karein.
3. Check karein ki ye dono URL live khul rahe hain:
   - `https://YOUR-DOMAIN/manifest.json`
   - `https://YOUR-DOMAIN/privacy-policy.html`
   - `https://YOUR-DOMAIN/.well-known/assetlinks.json`

*(Note: `privacy-policy.html` mein `support@fibbl.app` ko apne real email se replace kar dein.)*

---

## Step 2: Google Play Developer Account Banayein (Jab Ready Ho)
1. **https://play.google.com/console** par jayein.
2. Personal Developer account ke liye **$25 (one-time fee)** pay karein.
3. Apna ID / PAN verification complete karein.
   - *Tip:* Naye personal Play Console accounts ko production live se pehle 12–14 days ka **Closed Testing** phase complete karna padta hai (Play Console par exact steps dikhte hain).

---

## Step 3: Free Mein `.aab` (Play Store App File) Banayein
1. **https://www.pwabuilder.com** kholein.
2. Apna live HTTPS link (`https://YOUR-DOMAIN`) enter karein.
3. **Package for Stores → Android** par click karein.
4. Details fill karein:
   - **Package ID:** `com.fibbl.cashbook`
   - **App name:** `Fibbl`
   - **Host:** `YOUR-DOMAIN`
   - **Theme color:** `#0B2545`
   - **Fallback:** `Custom Tabs`
5. **Download Package** → Is ZIP ke andar aapko **`.aab` file** aur **`assetlinks.json`** fingerprint milega!

---

## Step 4: `assetlinks.json` Update Karein (Full-Screen Native Look)
1. Play Console mein **App → Release → Setup → App integrity → App signing** se **SHA-256 certificate fingerprint** copy karein.
2. Repo ki **`/.well-known/assetlinks.json`** file mein:
   - `"package_name"` check karein (`com.fibbl.cashbook`).
   - `"REPLACE_WITH_YOUR_PLAY_CONSOLE_APP_SIGNING_SHA256_FINGERPRINT"` ki jagah apna real SHA-256 paste karein.
3. Redeploy karein — ab aapka app Play Store se install hone par bina Chrome URL bar ke **100% native app** jaisa khulega!

---

## Step 5: Play Store Listing & Data Safety Form
- **App Category:** Finance
- **Privacy Policy URL:** `https://YOUR-DOMAIN/privacy-policy.html`
- **Graphics Needed:**
  - App Icon: `512x512` PNG (already ready at `assets/images/icon-512.png`)
  - Feature Graphic: `1024x500` PNG
  - Phone Screenshots: Minimum 2–4 mobile screenshots (Cash Book, Smart PDF Converter, Goals/EMI, Insights)
- **Data Safety Answers:**
  - *Does your app collect or share user data?* → **No** (all financial records stay locally on the user's device in IndexedDB; PDF passwords are used only in memory and never saved/sent).

---

## Step 6: Earning Chalu Kaise Karein (Fibbl Pro)
App ke andar **`Fibbl Pro`** screen, plan pricing, aur monthly PDF import limit system pehle se built hai (`config.js` ke `MONETIZATION` section mein):

1. Jab tak aap Play Store / Razorpay setup nahi karte, `ENABLED: false` rakhein (sab users ko free preview milega — kisi ko fake payment screen nahi dikhegi).
2. Earning start karne ke liye `config.js` mein:
   - `ENABLED: true` set karein.
   - Apne pricing edit karein (`MONTHLY_PRICE`, `YEARLY_PRICE`, `LIFETIME_PRICE`).
   - **Option A (Web / Razorpay / Gumroad / Payment Link):** `PAYMENT_LINK_URL` mein apna real checkout URL daal dein.
   - **Option B (Google Play Billing via TWA):** Play Console mein **Monetize → Products → Subscriptions / In-app products** mein IDs (`fibbl_pro_monthly`, `fibbl_pro_yearly`, `fibbl_pro_lifetime`) banayein aur PWABuilder mein **Google Play Billing** enable karein — app automatically **Digital Goods API** use karega!

---

## Step 7: Future Updates (Bina `.aab` Re-Upload Kiye!)
Play Store par ek baar live hone ke baad, jab bhi aap naya feature push karein:
1. `sw.js` ka `CACHE_NAME` bump karein (e.g. `fibbl-cache-v10`).
2. `version.json` aur `assets/js/app.js` ka `APP_VERSION` / `APP_CACHE_TAG` match karke push karein.
3. Sabhi Play Store users ko app kholte hi automatic **"New Update Available"** banner dikh jayega — unka Cash Book data 100% safe rahega!
