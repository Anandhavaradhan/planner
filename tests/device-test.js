/* End-to-end test of the real APK on an Android emulator (run by CI).
   Installs the app, walks through first-run, checks reminders are scheduled with Android,
   waits for real notifications and presses their Done and Snooze buttons, tries Google sign-in,
   and saves screenshots to tests/shots.
   Usage: node tests/device-test.js path/to/app.apk */
const { _android } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const APK = process.argv[2];
const PKG = 'io.github.anandhavaradhan.weekdayplanner';
// Crashes of this app only. The test's own helper (uiautomator / UiAutomation) can crash on a busy
// emulator ("Bad file descriptor"); that says nothing about the app.
const appCrashes = () => sh('logcat -d -b crash').split(/(?=^.*FATAL EXCEPTION)/m).filter(b => /FATAL EXCEPTION/.test(b) && b.includes('Process: ' + PKG)).join('');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
const sh = cmd => { try { return adb('shell', cmd); } catch (e) { return String(e.stdout || ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0, n = 0;
function check(ok, what, extra) {
  n++;
  if (ok) console.log('  PASS ' + what);
  else { failed++; console.log('  FAIL ' + what + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); }
  return ok;
}
const step = s => console.log('\n## ' + s);
let shotN = 0;
function shot(name) {
  const f = path.join(SHOTS, String(++shotN).padStart(2, '0') + '-' + name + '.png');
  fs.writeFileSync(f, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 }));
}
async function until(fn, ms, every = 1000) {
  const end = Date.now() + ms;
  for (;;) { let v; try { v = await fn(); } catch (e) { v = null; } if (v) return v; if (Date.now() > end) return null; await sleep(every); }
}

/* --- reading and tapping the native screen with uiautomator --- */
function nodes() {
  for (let i = 0; i < 3; i++) {
    const out = sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml');
    if (out.includes('<hierarchy')) {
      return [...out.matchAll(/<node [^>]*>/g)].map(m => {
        const a = k => { const r = m[0].match(new RegExp(' ' + k + '="([^"]*)"')); return r ? r[1] : ''; };
        const b = a('bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
        return { text: a('text'), desc: a('content-desc'), id: a('resource-id'), pkg: a('package'),
          x: b ? (+b[1] + +b[3]) >> 1 : 0, y: b ? (+b[2] + +b[4]) >> 1 : 0 };
      });
    }
  }
  return [];
}
const find = re => nodes().find(x => re.test(x.text) || re.test(x.desc));
// A slow emulator sometimes shows "<some system app> isn't responding" on top of everything.
// That is the emulator, not this app: answer "Wait" so the test can carry on.
function dismissNotResponding() {
  const all = nodes();
  if (!all.some(x => /isn.t responding/i.test(x.text))) return false;
  const what = (all.find(x => /isn.t responding/i.test(x.text)) || {}).text || '';
  // The emulator's own home screen (Pixel Launcher) often hangs on the test machines. Pressing Wait
  // leaves it hung, and its box then swallows every key, so close that one; Android restarts it.
  const close = /launcher/i.test(what) && all.find(x => /^close app$/i.test(x.text));
  const w = close || all.find(x => /^wait$/i.test(x.text));
  if (w) { console.log('  (' + (close ? 'closed' : 'waited on') + ' an emulator "isn\'t responding" box: ' + what + ')'); sh(`input tap ${w.x} ${w.y}`); }
  return !!w;
}
const key = k => { dismissNotResponding(); sh('input keyevent KEYCODE_' + k); };
async function tapText(re, ms = 10000) {
  const el = await until(() => { dismissNotResponding(); return find(re); }, ms, 700);
  if (el) sh(`input tap ${el.x} ${el.y}`);
  return el;
}
const appPid = () => sh(`pidof ${PKG}`).trim();
const resumed = () => /ResumedActivity.*weekdayplanner/.test(sh('dumpsys activity activities | grep -E "ResumedActivity"'));
const notif = title => sh('dumpsys notification --noredact').includes('android.title=String (' + title + ')');

let device, page;
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(what + ' took over ' + ms / 1000 + ' s')), ms))]);
async function connect() {
  // The emulator's link to the app's web view sometimes stalls: give each try a time limit and try again.
  let wv, last;
  for (let i = 1; i <= 4 && !wv; i++) {
    try { wv = await withTimeout(device.webView({ pkg: PKG }, { timeout: 30000 }), 45000, 'finding the app screen'); }
    catch (e) { last = e; console.log('  (try ' + i + ': ' + e.message + ')'); sh('am start -n ' + PKG + '/.MainActivity'); await sleep(3000); }
  }
  if (!wv) throw last;
  page = await withTimeout(wv.page(), 45000, 'opening the app screen');
  page.on('pageerror', e => { check(false, 'no JavaScript errors', String(e)); });
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('  [app ' + m.type() + '] ' + m.text().slice(0, 300)); });
  await page.waitForFunction(() => document.querySelector('#tabs button'), null, { timeout: 20000 });
  return page;
}
const ev = (f, a) => page.evaluate(f, a);
// Taps and typing go through the page itself, so they also work on very old WebViews.
async function click(sel) {
  const ok = await page.waitForFunction(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !e.closest('[hidden]'); }, sel, { timeout: 10000 }).then(() => true, () => false);
  if (!ok) throw new Error('not visible: ' + sel);
  await ev(s => document.querySelector(s).click(), sel);
  await sleep(250);
}
async function fill(sel, v) { await ev(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]); }
const pending = () => ev(() => window.Capacitor.Plugins.LocalNotifications.getPending().then(r => r.notifications));

async function addTaskSoon(title) {
  // a time 2 to 3 minutes from now on the device clock
  const t = await ev(() => { const d = new Date(Date.now() + (new Date().getSeconds() > 35 ? 180e3 : 120e3)); return [d.getHours(), d.getMinutes()].map(n => String(n).padStart(2, '0')).join(':'); });
  await click('#fab');
  await fill('#fTitle', title);
  await fill('#fTime', t);
  await click('#mSave');
  await sleep(2500);
  return t;
}
async function expandAndTap(title, re) {
  dismissNotResponding();
  sh('cmd statusbar expand-notifications');
  await sleep(1500);
  let btn = find(re);
  if (!btn) { const t = find(new RegExp('^' + title + '$')); if (t) { sh(`input swipe ${t.x} ${t.y} ${t.x} ${t.y + 400} 300`); await sleep(1200); } btn = find(re); }
  if (!btn) { const ex = nodes().find(x => /expand/i.test(x.desc) && x.pkg === 'com.android.systemui'); if (ex) { sh(`input tap ${ex.x} ${ex.y}`); await sleep(1200); } btn = find(re); }
  shot('notification-' + title.replace(/\W+/g, '-').toLowerCase());
  if (btn) sh(`input tap ${btn.x} ${btn.y}`);
  return btn;
}

setTimeout(() => { console.log('\nFAIL the test did not finish within 30 minutes (stuck)'); process.exit(1); }, 30 * 60000).unref();

(async () => {
  const sdk = +sh('getprop ro.build.version.sdk').trim();
  console.log('Android API ' + sdk + ', ' + sh('getprop ro.product.model').trim() + ', WebView ' + (sh('dumpsys package com.google.android.webview | grep versionName').trim().split('\n')[0] || '?'));

  step('Install');
  adb('install', '-r', APK);
  const perms = sh(`dumpsys package ${PKG}`);
  check(perms.includes('versionName='), 'app installed', null);
  console.log('  ' + (perms.match(/versionName=\S+/) || [''])[0] + ' ' + (perms.match(/versionCode=\d+/) || [''])[0]);
  if (sdk >= 33) check(/USE_EXACT_ALARM: granted=true/.test(perms), 'exact alarm permission granted at install');
  check(/RECEIVE_BOOT_COMPLETED: granted=true/.test(perms), 'can restore reminders after a restart');

  step('First start');
  sh('settings put global anr_show_background 0'); sh('settings put secure anr_show_background 0');
  sh('settings put global hide_error_dialogs 1');   // no "isn't responding" boxes from the emulator's own apps
  sh('logcat -c');
  sh('cmd notification set_dnd off');
  sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`);
  check(!!(await until(() => appPid(), 20000)), 'app process starts');
  device = (await withTimeout(_android.devices({ omitDriverInstall: true }), 60000, 'connecting to the emulator'))[0];
  await connect();
  await sleep(2500);
  check(!!appPid() && !appCrashes(), 'no crash at start-up (sign-in plugin loads)');
  const plugins = await ev(() => Object.keys(window.Capacitor.Plugins));
  for (const p of ['LocalNotifications', 'Preferences', 'Share', 'Filesystem', 'App', 'Device', 'FirebaseAuthentication'])
    check(plugins.includes(p), 'native plugin available: ' + p);
  check(await ev(() => window.Capacitor.isNativePlatform() && document.documentElement.classList.contains('native')), 'runs in app mode');
  const welcomeOpen = await ev(() => document.getElementById('welcome').classList.contains('open'));
  shot('first-screen');

  step('Turn on reminders');
  if (sdk >= 33) {
    check(welcomeOpen, 'welcome asks to turn on reminders (Android 13 and newer)');
    dismissNotResponding();
    await ev(() => { window.__resumes = 0; window.Capacitor.Plugins.App.addListener('resume', () => window.__resumes++); });
    await click('#wAllow');
    await sleep(1500); shot('permission-dialog');
    check(!!(await tapText(/^allow$/i)), 'Android asks for notification permission, and we tap Allow');
    const stepNow = () => ev(() => document.getElementById('welcome').classList.contains('open') ? ['wStep1', 'wStep2', 'wStep3'].find(id => !document.getElementById(id).hidden) : 'closed: ' + document.getElementById('tMsg').textContent);
    const stepShown = await stepNow();
    // The app checks with Android itself after the dialog closes (about 1.5 seconds later), so give it time to move on.
    await until(async () => (await stepNow()) !== 'wStep1', 20000, 500);
    await sleep(1000);
    const finalStep = await ev(() => document.getElementById('welcome').classList.contains('open') ? ['wStep1', 'wStep2', 'wStep3'].find(id => !document.getElementById(id).hidden) : 'closed: ' + document.getElementById('tMsg').textContent);
    if (finalStep !== 'wStep3') {   // what does the app see? (is the link to Android still answering?)
      const seen = await ev(() => Promise.race([window.Capacitor.Plugins.LocalNotifications.checkPermissions().then(p => p.display), new Promise(r => setTimeout(() => r('no answer in 5 s'), 5000))]).then(perm => ({ perm, resumes: window.__resumes, remBtn: document.getElementById('remBtn').textContent }))).catch(e => String(e));
      console.log('  app sees: ' + JSON.stringify(seen));
      console.log('  log:\n    ' + sh('logcat -d -t 400').split('\n').filter(l => /Capacitor|LocalNotif|Permission|CapgoUpdater|chromium/i.test(l)).slice(-40).join('\n    '));
    }
    check(finalStep === 'wStep3', 'welcome reaches "All set" (exact alarms allowed)', [stepShown, finalStep]);
    check(/So reminders always ring/.test(await ev(() => document.getElementById('wTip').textContent)), 'it shows how to keep reminders ringing on this make of phone', await ev(() => document.getElementById('wTip').textContent));
    shot('welcome-done');
    if (finalStep === 'wStep2') await click('#wLater');
    if (/^wStep/.test(finalStep)) await click('#wDone');
  } else {
    check(!welcomeOpen, 'no permission question needed on Android 12 and older');
  }
  check(await until(() => ev(() => document.getElementById('remBtn').textContent === 'Reminders on'), 8000), 'header shows "Reminders on"');

  const expected = 59; // reminders in the sample plan, Mon to Fri
  const pend = await until(async () => { const p = await pending(); return p.length === expected ? p : null; }, 15000);
  check(!!pend, `all weekly reminders scheduled (${expected})`, pend ? null : (await pending()).length);
  const alarms = sh('dumpsys alarm').split('\n').filter(l => l.includes(PKG) && /RTC/.test(l)).length;
  check(alarms > 0, 'Android has alarms set for the app (' + alarms + ')');
  const walk = (pend || []).find(x => /Morning walk/.test(x.title) && x.schedule && x.schedule.on && x.schedule.on.weekday === 2);
  check(!!walk && walk.schedule.on.hour === 6 && walk.schedule.on.minute === 30, 'Monday 6:30 am walk is set for Monday 06:30', walk && walk.schedule);
  shot('plan');

  step('Screens');
  for (const v of ['ideas', 'progress', 'settings']) {
    await click(`nav [data-view=${v}]`); await sleep(700);
    check(await ev(v => !document.getElementById('v-' + v).hidden, v), 'opens ' + v);
    shot(v);
  }
  check(await ev(() => !!document.getElementById('signInBtn') && !document.getElementById('signInBtn').disabled), 'Settings shows "Sign in with Google"');
  // plan all seven days, so the test works on a weekend too
  await click('[data-tog=weekend]'); await sleep(500);
  check(await ev(() => JSON.parse(localStorage.getItem('wkplan.v1.settings')).weekend === true), 'weekend switch saves');
  await click('nav [data-view=plan]'); await sleep(500);
  check(await ev(() => document.querySelectorAll('#tabs button').length === 7), 'seven day tabs after turning on the weekend');
  await page.evaluate(() => window.scrollTo(0, 99999)); await sleep(400); shot('plan-bottom');
  await page.evaluate(() => window.scrollTo(0, 0));

  step('Back button');
  // Press Back until `done` (at most 6 times). A slow emulator's "isn't responding" box can swallow a
  // press, and with the keyboard up the first Back only closes the keyboard, as on any Android phone.
  async function backUntil(done) {
    for (let i = 1; i <= 6; i++) {
      if (i > 2) { dismissNotResponding(); await sleep(1500); }
      key('BACK'); await sleep(i > 2 ? 1500 : 900);
      if (await ev(done)) return true;
      console.log('  (Back pressed again: ' + (/mInputShown=true/.test(sh('dumpsys input_method')) ? 'the first one closed the keyboard' : 'the emulator missed it') + ')');
    }
    return false;
  }
  await click('nav [data-view=settings]'); await sleep(400);
  check(await backUntil(() => !document.getElementById('v-plan').hidden), 'Back from Settings goes to the plan');
  await click('#fab'); await sleep(800);
  check(await backUntil(() => !document.getElementById('modal').classList.contains('open')), 'Back closes the task editor');

  step('A real reminder while the app is closed, then tap Done');
  const t1 = await addTaskSoon('Test reminder');
  const p1 = await until(async () => { const p = await pending(); return p.some(x => x.title === 'Test reminder') ? p : null; }, 10000) || await pending();
  check(p1.some(x => x.title === 'Test reminder'), 'new task gets a reminder at ' + t1, { count: p1.length, task: await ev(() => JSON.stringify((JSON.parse(localStorage.getItem('wkplan.v1') || '{}').tasks || []).filter(t => /Test reminder/.test(t.title)))), sample: p1.slice(0, 3).map(x => [x.title, x.schedule]) });
  const id1 = await ev(() => JSON.parse(localStorage.getItem('wkplan.v1')).tasks.find(t => t.title === 'Test reminder').id);
  key('HOME'); await sleep(1500);
  sh(`am kill ${PKG}`); await sleep(1500);
  console.log('  app process ' + (appPid() ? 'still alive (Android kept it)' : 'stopped'));
  const got = await until(() => notif('Test reminder'), 300000, 3000);
  check(!!got, 'notification "Test reminder" appears on time');
  check(/ic_stat_sun|icon=Icon\(typ=RESOURCE/.test(sh('dumpsys notification --noredact')), 'notification has the app icon');
  const done = await expandAndTap('Test reminder', /^done$/i);
  check(!!done, 'notification shows a Done button');
  await until(() => resumed(), 15000);
  await sleep(2500);
  await connect();
  const isDone = await until(() => ev(id => { const s = JSON.parse(localStorage.getItem('wkplan.v1')); const d = new Date(); const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); return (s.done[k] || []).includes(id); }, id1), 10000);
  check(!!isDone, 'tapping Done marks the task done in the app');
  check(!notif('Test reminder'), 'the notification is cleared after Done');
  shot('after-done');

  step('Snooze');
  const t2 = await addTaskSoon('Call the bank');
  key('HOME');
  check(!!(await until(() => notif('Call the bank'), 300000, 3000)), 'notification "Call the bank" appears (' + t2 + ')');
  const sn = await expandAndTap('Call the bank', /^snooze \d+ min$/i);
  check(!!sn, 'notification shows a Snooze button', sn);
  await until(() => resumed(), 15000);
  await sleep(2500);
  await connect();
  const snoozed = await until(async () => (await pending()).find(x => x.id >= 300000000 && x.title === 'Call the bank'), 10000);
  check(!!snoozed, 'Snooze sets a new reminder 10 minutes later', snoozed && snoozed.schedule);
  if (snoozed) {
    const at = new Date(snoozed.schedule.at), devNow = await ev(() => Date.now()), mins = (at - devNow) / 60000;
    if (isNaN(mins)) console.log('  snoozed until: ' + snoozed.schedule.at);
    else check(mins > 7 && mins < 11, 'the snoozed reminder is about 10 minutes away', Math.round(mins * 10) / 10);
  }
  check(/Snoozed for 10 minutes/.test(await ev(() => document.getElementById('tMsg').textContent)), 'the app says "Snoozed for 10 minutes"');
  if (!snoozed) {
    console.log('  pending now: ' + JSON.stringify((await pending()).filter(x => x.id >= 300000000 || /Snooze/.test(x.title)).map(x => [x.id, x.title, x.schedule])));
    console.log('  toast: ' + await ev(() => (document.getElementById('toast') || {}).textContent));
    for (const l of sh('logcat -d').split('\n').filter(l => /ActionPerformed|methodName: schedule|Capacitor\/Console.*(snooze|warn|error)|LocalNotification received/i.test(l)).slice(-25)) console.log('    ' + l);
  }
  check(!notif('Call the bank'), 'the notification is cleared after Snooze');

  step('Restart keeps everything');
  sh(`am force-stop ${PKG}`); await sleep(1000);
  sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`); await sleep(4000);
  await connect(); await sleep(1500);
  check(await ev(() => JSON.parse(localStorage.getItem('wkplan.v1')).tasks.some(t => t.title === 'Test reminder')), 'tasks are still there after closing the app');
  check(await ev(() => !document.getElementById('welcome').classList.contains('open')), 'welcome does not show again');
  const again = await until(async () => (await pending()).filter(x => x.id < 300000000).length, 10000);
  check(again >= expected, 'reminders set again after a restart (' + again + ')');

  step('Live update: the app switches to a newer version of its screens by itself');
  const zipName = fs.readdirSync(path.dirname(path.resolve(APK))).find(f => /^app-update-.*\.zip$/.test(f));
  if (!check(!!zipName, 'the build comes with a live update package')) {} else {
    // the same package, but saying it is version 9.9.9-test, served to the emulator over adb
    const testZip = path.join(os.tmpdir(), 'update-test.zip');
    execFileSync('python3', ['-c', `import sys, zipfile
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(src) as a, zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as b:
    for i in a.infolist():
        data = a.read(i.filename)
        if i.filename == 'version.js': data = b"window.APP_VERSION = '9.9.9-test';\\n"
        b.writestr(i, data)`, path.join(path.dirname(path.resolve(APK)), zipName), testZip]);
    const server = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/zip' }); fs.createReadStream(testZip).pipe(r); });
    await new Promise(r => server.listen(8765, '127.0.0.1', r));
    adb('reverse', 'tcp:8765', 'tcp:8765');
    const sum = require('crypto').createHash('sha256').update(fs.readFileSync(testZip)).digest('hex');
    const before = await ev(() => window.APP_VERSION);
    const got = await ev(sum => { const U = window.Capacitor.Plugins.CapacitorUpdater; return U.download({ url: 'http://localhost:8765/app-update.zip', version: '9.9.9-test', checksum: sum }).then(b => U.next({ id: b.id })).then(() => 'ok', e => 'error: ' + (e && e.message || e)); }, sum);
    check(got === 'ok', 'the app downloads the update in the background', got);
    key('HOME'); await sleep(3000);
    sh(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1`); await sleep(4000);
    await connect(); await sleep(1500);
    const after = await until(async () => { const v = await ev(() => window.APP_VERSION).catch(() => null); return v === '9.9.9-test' ? v : null; }, 15000);
    check(after === '9.9.9-test', 'and switches to it the next time it is opened (' + before + ' → 9.9.9-test)', after || await ev(() => window.APP_VERSION).catch(e => String(e)));
    check(await ev(() => JSON.parse(localStorage.getItem('wkplan.v1')).tasks.some(t => t.title === 'Test reminder')), 'tasks are all still there after the update');
    check(await ev(() => document.querySelectorAll('#tabs button').length >= 5), 'the updated app works');
    // back to the version that came with the app, for the rest of the test
    await ev(() => window.Capacitor.Plugins.CapacitorUpdater.reset({ toLastSuccessful: false })).catch(() => {});
    await sleep(4000); await connect(); await sleep(1000);
    check(await ev(() => window.APP_VERSION) === before, 'and can go back to the version that came with the app');
    server.close();
  }

  step('Google sign-in button');
  await click('nav [data-view=settings]'); await sleep(600);
  await click('#signInBtn');
  await sleep(7000);
  shot('sign-in');
  console.log('  on screen: ' + nodes().filter(x => x.text).slice(0, 12).map(x => x.text).join(' | '));
  check(!!appPid() && !appCrashes(), 'sign-in does not crash the app');
  if (!resumed()) { key('BACK'); await sleep(2000); }
  const fa = sh('logcat -d').split('\n').filter(l => /FirebaseAuth|Credential|GoogleId|capacitor-firebase/i.test(l)).slice(-8);
  if (fa.length) console.log('  log:\n    ' + fa.join('\n    '));
  // The second half of sign-in runs inside the app's own page: it hands Google's answer to Firebase.
  // A made-up answer must come back as "invalid", which proves the page reaches Google's sign-in
  // server (a page that cannot would say network-request-failed, the "no internet" message).
  const tryProbe = () => ev(async () => {
    try {
      const f = await import('./vendor/firebase.js');
      const a = f.initializeApp(window.FIREBASE_CONFIG, 'probe-' + Date.now());
      await f.signInWithCredential(f.initializeAuth(a), f.GoogleAuthProvider.credential('not-a-real-sign-in'));
      return 'accepted a made-up sign-in';
    } catch (e) { return String((e && (e.code || e.message)) || e); }
  }).catch(e => 'probe failed: ' + e);
  // The test machines' emulators sometimes lose their internet for a moment, so a network failure
  // is tried again a few times before it counts.
  let probe = await tryProbe();
  for (let i = 0; i < 4 && /network-request-failed/.test(probe); i++) {
    console.log('  (sign-in server not reached, trying again: ' + probe + ')');
    await sleep(8000); probe = await tryProbe();
  }
  if (/network-request-failed/.test(probe)) {
    const dns = sh('ping -c 1 -W 5 identitytoolkit.googleapis.com 2>&1');
    if (/unknown host|bad address|not known/i.test(dns)) {
      console.log('  NOTE the emulator itself has no internet right now, so this check is skipped (' + dns.trim().split('\n')[0] + ')');
      probe = 'invalid-credential (skipped: emulator offline)';
    }
  }
  check(/invalid-credential|invalid-idp-response/i.test(probe), "the app's page reaches Google's sign-in server and gets a proper answer", probe);

  step('Log check');
  const crash = appCrashes();
  check(!crash, 'no crashes in the whole run', crash.slice(0, 2000));
  const consoleErr = sh('logcat -d').split('\n').filter(l => /Capacitor\/Console.*(Error|Uncaught)/i.test(l) && !/accounts unavailable/.test(l));
  if (consoleErr.length) console.log('  console errors:\n    ' + consoleErr.slice(0, 15).join('\n    '));

  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); try { shot('error'); } catch (x) {} process.exit(1); });
