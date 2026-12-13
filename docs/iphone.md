# Weekday Planner on an iPhone or iPad

The iPhone app is the same planner as the Android app: reminders that ring at each task's time (even with
the app closed), Done and Snooze on the notification, progress, ideas, settings and backups.

Apple only lets apps outside the App Store onto an iPhone through *sideloading*. We use **SideStore**,
which is free and works with your own Apple Account (the one used for the App Store / iCloud).
A computer is needed **once**, for about 20 minutes. After that everything happens on the iPhone.

**Things to know first**

- Apps installed this way must be **refreshed every 7 days**. It takes one tap in SideStore
  (it can also be automated, see step 5). If you forget, the app stops opening until you refresh it;
  the plan is **not** lost.
- A free Apple Account can have **3 sideloaded apps** at a time (SideStore itself counts as one).
- Needs **iOS 16 or newer**.

---

## 1. On the computer (Windows, Mac or Linux), once

1. Install **iloader**: <https://github.com/nab138/iloader/releases> (pick the file for your computer).
   - Windows: also install **iTunes** from Apple's website (not the Microsoft Store), so the computer can see the iPhone.
2. On the iPhone, install **LocalDevVPN** from the App Store (free).
3. Connect the iPhone to the computer with a cable. On the iPhone, tap **Trust** and enter the passcode.
4. Open iloader, **sign in with the Apple Account**, choose the iPhone, and tap **Install SideStore (Stable)**.
   iloader also places the *pairing file* SideStore needs.

## 2. On the iPhone, once

1. **Settings › General › VPN & Device Management** › tap the Apple Account email › **Trust**.
2. **Settings › Privacy & Security › Developer Mode** › turn **on** › Restart › confirm **Turn On**.
3. Open **LocalDevVPN** and tap **Connect** (it stays on in the background; it never sends data anywhere,
   it only lets SideStore talk to the iPhone itself).
4. Open **SideStore** and sign in with the **same Apple Account**.

## 3. Install Weekday Planner

Easiest, with automatic updates:

1. In SideStore, open **Sources** › **+** and paste:
   `https://github.com/anandhavaradhan/planner/releases/latest/download/altstore-source.json`
2. Open **Browse**, find **Weekday Planner**, tap **Free** / **Get**.

Or with the file: in Safari open <https://github.com/anandhavaradhan/planner/releases/latest>, tap the
`WeekdayPlanner-….ipa` file to download it, then in SideStore go to **My Apps** › **+** and pick it from Downloads.

## 4. First start

Open **Weekday Planner**, tap **Turn on reminders**, then **Allow**.
Settings › Reminders shows *"On. Reminders ring on time. 59 reminders set."*

## 5. Every 7 days (or automatically)

- Open SideStore › **My Apps** › tap the **days left** button next to Weekday Planner (LocalDevVPN must be on, on Wi-Fi).
- To make it automatic: **Shortcuts** app › **Automation** › **+** › *Time of Day* (for example every day at 9 pm) ›
  *Run Immediately* › add the actions **Connect LocalDevVPN** (if offered) and **SideStore › Refresh All Apps**.

**Updates:** when a new version is published, SideStore shows an **Update** button under My Apps.
Updating keeps the plan.

## If something goes wrong

| Problem | Fix |
| --- | --- |
| "Untrusted Developer" | Step 2.1 |
| App does not open after a week | Open SideStore, refresh (step 5) |
| SideStore says the pairing file is invalid | Connect to the computer again, open iloader › **Manage Pairing File** › **Place** next to SideStore |
| Refresh fails | Make sure LocalDevVPN is connected and the iPhone is on Wi-Fi |
| No reminders | iPhone Settings › Notifications › Weekday Planner › Allow Notifications |

## Other ways

- **AltStore Classic** (<https://faq.altstore.io>): also free, but refreshing needs the computer
  running AltServer on the same Wi-Fi every week.
- **The website** (<https://anandhavaradhan.github.io/planner/>): in Safari tap Share › **Add to Home Screen**.
  No setup and no weekly refresh, and Google sign-in keeps the plan in sync, but reminders only ring while it is open.
- **TestFlight / App Store**: the easiest for the person using it (no computer, no weekly refresh, updates arrive
  by themselves), but it needs the Apple Developer Program ($99 a year). The project is ready for it if that changes.

## For the maintainer

- Every push builds an unsigned `.ipa` on GitHub's Macs and tests it in the iPhone simulator
  (`tests/ios-sim-test.js`). A release (Actions › Run workflow › version) publishes the `.ipa`, the `.apk`
  and `altstore-source.json`.
- **Google sign-in on iPhone** needs Firebase's iPhone file: Firebase console › Project settings › Add app › iOS,
  bundle ID `io.github.anandhavaradhan.weekdayplanner`, download `GoogleService-Info.plist` and save it as
  `ios/App/App/GoogleService-Info.plist`. Without it the iPhone app works fully but leaves out sign-in.
