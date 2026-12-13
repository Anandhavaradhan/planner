# Weekday Planner

A gentle Monday to Friday home planner. Plan every non-cooking job in **Morning**, **Afternoon** and **Evening** slots: cleaning, laundry, errands, bills, family and kids, health, me time, plants and pets. Tick tasks off and get a reminder at each task's time.

**Screens:** *Plan* (a greeting, the sun-arc timeline of the day, an *Up next* card with a one-tap Done, and the day's tasks), *Ideas* (about 50 ready-made tasks), *Progress* (what got done each day this week and by group) and *Settings*.

**Make it yours (Settings):** planner name and your name for the greeting · automatic, light or dark theme · header colour and accent colour · text size up to extra large · rounded, simple or classic font · roomy or compact spacing · show or hide the timeline, Up next card, tips, group names and finished tasks · Ideas and Progress screens on or off · Saturday and Sunday · 12 or 24-hour clock · rename the parts of the day and change when they start · rename, recolour and add your own groups · remind on time or a few minutes early · snooze length.

It comes in two forms, built from the same code:

| | Android app | Website |
|---|---|---|
| Where | [Latest release](https://github.com/anandhavaradhan/planner/releases/latest) | https://anandhavaradhan.github.io/planner/ |
| Reminders | Ring at each task time, **even when the app is closed and the screen is off** | Chime and pop-up while the page is open |
| Works offline | Yes | Yes, after the first visit |

## Install the Android app (phone or tablet)

1. On the phone or tablet, open **https://github.com/anandhavaradhan/planner/releases/latest**.
2. Under **Assets**, tap **WeekdayPlanner.apk**. It downloads. (Or open the website on the phone and tap **Install app**.)
3. Open the downloaded file. If Android asks, allow your browser (Chrome or Samsung Internet) to **install unknown apps**, then go back and tap **Install**.
4. Open **Weekday Planner**. Tap **Turn on reminders**, then **Allow**.

**Battery tip:** so the phone never silences reminders, let the app run in the background. On Samsung: *Settings › Apps › Weekday Planner › Battery › Unrestricted*. On OnePlus: *Settings › Apps › App management › Weekday Planner › Battery usage* and turn on **Allow background activity**. The app shows the steps for its own phone in *Settings › Reminders*.

**Updating:** from version 1.1.0 the app updates itself. Small updates (1.1.1, 1.1.2, …) download quietly and are used the next time the app is opened; nothing needs tapping. A bigger update (1.2.0) shows *A new version of the app is ready* with a **Download** button: install it over the old one. The plan and reminders are always kept.

## Install the iPhone or iPad app

Free, with SideStore and your own Apple Account. A computer is needed once; after that the app is refreshed
on the iPhone every 7 days. Step-by-step guide: **[docs/iphone.md](docs/iphone.md)**.

## Use the website

Open **https://anandhavaradhan.github.io/planner/**. To add it to the home screen: in Chrome, tap ⋮ then **Add to home screen** (on iPhone: Share › **Add to Home Screen**).

## Accounts and sync

Sign in once with Google (Settings › Account, or the *Keep your plan safe* card) and you stay signed in. The plan, ticks and settings sync between every phone, tablet and the website through Firebase (Firestore `users/{uid}`). Text size and spacing stay per device. Everything also keeps working offline and syncs when back online.

Set-up lives in `www/firebase-config.js` (web config) and `android/app/google-services.json` (Android). Without them the planner runs without accounts. `npm run vendor` rebuilds `www/vendor/firebase.js` from `scripts/firebase-entry.js` after a Firebase upgrade.

## Moving a plan to another device

*Settings › Save a backup* makes a small `.json` file. Send it (WhatsApp, email, Drive) to the other device and use *Load a backup* there. The file carries your settings too. It works between the website and the app, and is a nice way to share a ready-made plan with relatives.

## For developers

```
www/                 the whole app: index.html, styles.css, app.js (plain JS, no build step)
android/             Capacitor Android project (generated, with our changes: permissions, icons, signing)
ios/                 Capacitor iPhone project (generated; built on GitHub's Macs)
tests/               web-test.js (website), sim-test.js (pretend phone + server: reminders, sign-in, sync),
                     device-test.js (real APK on Android emulators), ios-sim-test.js (iPhone simulator)
docs/iphone.md       installing on an iPhone
assets/              icon sources (SVG) and the script that renders them to PNG
.github/workflows/   android.yml builds and tests the Android and iPhone apps; pages.yml publishes the website
```

- Run the website locally: `npm run serve`, then open http://localhost:8080.
- Every push builds the APK and the iPhone `.ipa`, runs all the tests (website, pretend phone, Android emulators, iPhone simulator) and updates the website.
- Run the quick tests locally with Playwright: `node tests/web-test.js` and `node tests/sim-test.js`.
- **Make a release:** on GitHub open *Actions › Apps (Android and iPhone) › Run workflow*, type the new version (for example `1.0.1`, higher than the last one) and press *Run workflow*. Pushing a tag such as `v1.0.1` does the same. A release is published only when every test passes. The APK and `.ipa` are attached to a GitHub Release; Android apps offer the update, and SideStore shows it on iPhones.
- **Live updates:** each release also carries `app-update-X.Y.Z.zip` (the `www` folder). Installed apps of the same X.Y series download it by themselves and switch to it on the next start (Capgo updater, no Capgo server: it reads the GitHub release). So a patch release (X.Y.Z with Z > 0) must change only `www`; the release job refuses it if native code or plugins changed since X.Y.0. Release such changes as X.(Y+1).0, which installed apps offer as a download.
- Capacitor 9 needs Node 24 or newer and Java 21.
- `android/app/planner.keystore` signs every build with the same key, so updates install over older versions. It is only meant for these sideloaded builds; use a private key if you ever publish to the Play Store.

Data is saved on the device (Capacitor Preferences in the app, `localStorage` on the web) and, when signed in, in Firestore at `users/{uid}`. Format:

```js
{ v: 1, updated: 1734000000000,
  tasks: [{ id, title, time: "10:30", cat: "home", days: [1,3,5], remind: true }],  // days: 1=Mon … 5=Fri
  done: { "2026-12-14": ["taskId", …] } }                                            // last 28 dates
// days 6 and 7 (Sat, Sun) are used when the weekend is switched on.
// Settings live separately under "wkplan.v1.settings".
```
