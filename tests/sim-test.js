/* App-logic tests with a pretend phone and a pretend Firebase server.
   Fakes the Capacitor plugins (notifications, storage, share, back button, Google sign-in)
   and Firebase (auth + a shared database), then checks reminders, notification buttons,
   sign-in and syncing between several devices.
   Usage: node tests/sim-test.js   (needs Playwright with Chromium) */
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const WWW = path.join(__dirname, '..', 'www');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(WWW, p);
  if (!f.startsWith(WWW) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

let failed = 0, n = 0;
const check = (ok, what, extra) => { n++; if (ok) console.log('  PASS ' + what); else { failed++; console.log('  FAIL ' + what + (extra !== undefined ? '  →  ' + JSON.stringify(extra).slice(0, 600) : '')); } return ok; };
const step = s => console.log('\n## ' + s);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- pretend phone: Capacitor plugins ---------- */
function fakeCapacitor(init) {
  if (!localStorage.getItem('__cfg')) localStorage.setItem('__cfg', JSON.stringify(init));
  const cfg = window.__cfg = JSON.parse(localStorage.getItem('__cfg'));
  const saveCfg = () => localStorage.setItem('__cfg', JSON.stringify(cfg));
  const P = JSON.parse(localStorage.getItem('__prefs') || '{}');
  const calls = window.__calls = [];
  const rec = (name, a) => calls.push([name, a === undefined ? null : JSON.parse(JSON.stringify(a))]);
  const pending = new Map(JSON.parse(localStorage.getItem('__pending') || '[]'));
  const savePending = () => localStorage.setItem('__pending', JSON.stringify([...pending]));
  const listeners = {};
  const addListener = async (ev, cb) => { (listeners[ev] = listeners[ev] || []).push(cb); return { remove() {} }; };
  window.__fire = (ev, data) => (listeners[ev] || []).forEach(cb => cb(data));
  window.__pending = () => [...pending.values()];
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => cfg.platform || 'android', Plugins: {
    LocalNotifications: {
      checkPermissions: async () => ({ display: cfg.perm }),
      requestPermissions: async () => { rec('requestPermissions'); if (cfg.perm === 'prompt') { cfg.perm = cfg.answer || 'granted'; saveCfg(); } if (cfg.slowAnswer) return new Promise(() => {}); return { display: cfg.perm }; },
      checkExactNotificationSetting: async () => ({ exact_alarm: cfg.exact }),
      changeExactNotificationSetting: async () => { rec('changeExact'); cfg.exact = 'granted'; saveCfg(); return { exact_alarm: 'granted' }; },
      registerActionTypes: async a => rec('registerActionTypes', a),
      createChannel: async a => rec('createChannel', a),
      schedule: async a => { rec('schedule', a); for (const x of a.notifications) pending.set(x.id, JSON.parse(JSON.stringify(x))); savePending(); return { notifications: a.notifications.map(x => ({ id: x.id })) }; },
      cancel: async a => { rec('cancel', a); for (const x of a.notifications) pending.delete(x.id); savePending(); },
      getPending: async () => ({ notifications: [...pending.values()] }),
      getDeliveredNotifications: async () => ({ notifications: window.__delivered || [] }),
      removeDeliveredNotifications: async a => rec('removeDelivered', a),
      addListener
    },
    Preferences: { get: async ({ key }) => ({ value: P[key] === undefined ? null : P[key] }), set: async ({ key, value }) => { P[key] = value; localStorage.setItem('__prefs', JSON.stringify(P)); } },
    Share: { share: async a => rec('share', a) },
    Device: { getInfo: async () => ({ manufacturer: cfg.maker || 'Google', platform: cfg.platform || 'android' }) },
    Filesystem: { writeFile: async a => { rec('writeFile', { path: a.path, data: a.data }); return { uri: 'file:///cache/' + a.path }; } },
    App: { addListener, minimizeApp: async () => rec('minimizeApp'), getInfo: async () => ({ version: cfg.nativeVersion || window.APP_VERSION, build: '1' }) },
    CapacitorUpdater: { notifyAppReady: async () => { rec('notifyAppReady'); return {}; }, download: async a => { rec('download', a); if (!/^[0-9a-f]{64}$/i.test(a.checksum || '')) throw new Error('Checksum required'); return { id: 'bundle-' + a.version, version: a.version }; }, next: async a => { rec('next', a); return { id: a.id }; } },
    FirebaseAuthentication: cfg.noFA ? undefined : {
      signInWithGoogle: async (o) => { rec('signInWithGoogle', o || {}); if (cfg.cancel) throw new Error('The user canceled the sign-in flow.'); if (cfg.signInError) throw new Error(cfg.signInError);
        if (cfg.sheetError && !(o && o.useCredentialManager === false)) throw new Error(cfg.sheetError);
        return { credential: { idToken: 'tok-' + cfg.acct } }; },
      signOut: async () => rec('FA.signOut')
    }
  } };
}

/* ---------- pretend Firebase (served in place of www/vendor/firebase.js) ---------- */
const FAKE_FIREBASE = `
let auth;
const PEOPLE = { asha: ['Asha Kumar', 'asha@example.com'], son: ['Ravi', 'ravi@example.com'] };
export const initializeApp = c => ({ c });
export const indexedDBLocalPersistence = {}, browserLocalPersistence = {}, browserPopupRedirectResolver = {};
export function initializeAuth() { auth = { user: JSON.parse(localStorage.getItem('__fbUser') || 'null'), cbs: [] }; return auth; }
export function onAuthStateChanged(a, cb) { a.cbs.push(cb); setTimeout(() => cb(a.user), 30); return () => {}; }
export class GoogleAuthProvider { static credential(t) { return { t }; } setCustomParameters(p) { this.p = p; } }
function setUser(u) { auth.user = u; localStorage.setItem('__fbUser', JSON.stringify(u)); auth.cbs.forEach(cb => cb(u)); }
export async function signInWithCredential(a, c) { const k = String(c.t).replace('tok-', ''); if (!PEOPLE[k]) throw new Error('bad token'); const u = { uid: 'uid-' + k, displayName: PEOPLE[k][0], email: PEOPLE[k][1], photoURL: null }; setUser(u); return { user: u }; }
export async function signInWithPopup(a, p) { window.__popupParams = p.p; return signInWithCredential(a, { t: 'tok-' + (window.__acct || 'asha') }); }
export async function signInWithRedirect() {}
export async function getRedirectResult() { return null; }
export async function signOut() { setUser(null); }
export const initializeFirestore = () => ({});
export const persistentLocalCache = () => ({});
export const doc = (db, ...p) => ({ path: p.join('/') });
export const serverTimestamp = () => ({ serverTimestamp: true });
const subs = {}, cache = JSON.parse(localStorage.getItem('__fsCache') || '{}');
const snap = (d, metadata) => ({ exists: () => !!d, data: () => d, metadata });
window.__deliver = (p, json) => { const d = json ? JSON.parse(json) : null; cache[p] = d; localStorage.setItem('__fsCache', JSON.stringify(cache)); (subs[p] || []).forEach(f => f(snap(d, { fromCache: false, hasPendingWrites: false }))); };
export async function setDoc(ref, data) {
  if (data.plan === undefined || data.rev === undefined) throw new Error('bad write');
  cache[ref.path] = data;
  (subs[ref.path] || []).forEach(f => f(snap(data, { fromCache: false, hasPendingWrites: true })));
  await window.__srvSet(ref.path, JSON.stringify(data));
}
export function onSnapshot(ref, opts, next, err) {
  (subs[ref.path] = subs[ref.path] || []).push(next);
  setTimeout(() => next(snap(cache[ref.path] || null, { fromCache: true, hasPendingWrites: false })), 5);
  window.__srvSub(ref.path);
  return () => { subs[ref.path] = subs[ref.path].filter(f => f !== next); };
}`;

const DB = {}; const SUBS = new Map(); // path -> Set(page)
let URL_, browser;
async function deliver(p) {
  for (const pg of SUBS.get(p) || []) pg.evaluate(([p, j]) => window.__deliver && window.__deliver(p, j), [p, DB[p] || null]).catch(() => {});
}
async function device(name, { native = false, cfg = {}, acct = 'asha', time = '2026-12-14T09:00:00', mobile = true, version, init, initArg, api } = {}) {
  const ctx = await browser.newContext(mobile ? devices['Pixel 7'] : { viewport: { width: 1280, height: 800 } });
  await ctx.route('**/vendor/firebase.js', r => r.fulfill({ contentType: 'text/javascript', body: FAKE_FIREBASE }));
  if (api) await ctx.route('https://api.github.com/**', r => r.fulfill({ contentType: 'application/json', body: api }));
  if (version) await ctx.route('**/version.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.APP_VERSION='${version}';` }));
  await ctx.exposeBinding('__srvSet', async ({ page }, p, json) => { await sleep(40); DB[p] = json; setTimeout(() => deliver(p), 20); });
  await ctx.exposeBinding('__srvSub', async ({ page }, p) => { if (!SUBS.has(p)) SUBS.set(p, new Set()); SUBS.get(p).add(page); setTimeout(() => page.evaluate(([p, j]) => window.__deliver && window.__deliver(p, j), [p, DB[p] || null]).catch(() => {}), 60); });
  const page = await ctx.newPage();
  page.name = name; page.errors = []; page.dialogs = []; page.answer = true;
  page.on('pageerror', e => page.errors.push(String(e)));
  page.on('dialog', d => { page.dialogs.push(d.message()); page.answer ? d.accept() : d.dismiss(); });
  await page.clock.install({ time: new Date(time) }); await page.clock.resume();
  if (native) await page.addInitScript(fakeCapacitor, { perm: 'prompt', exact: 'granted', acct, ...cfg });
  else await page.addInitScript(a => { window.__acct = a; }, acct);
  if (init) await page.addInitScript(init, initArg);
  await page.goto(URL_);
  await page.waitForSelector('#tabs button');
  return page;
}
const ev = (p, f, a) => p.evaluate(f, a);
const plan = p => ev(p, () => JSON.parse(localStorage.getItem('wkplan.v1')));
const settings = p => ev(p, () => JSON.parse(localStorage.getItem('wkplan.v1.settings')));
const calls = (p, name) => ev(p, n => window.__calls.filter(c => c[0] === n).map(c => c[1]), name);
const pend = p => ev(p, () => window.__pending());
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn().catch(() => null); if (v) return v; if (Date.now() > end) return null; await sleep(150); } };
const remote = () => DB['users/uid-asha'] ? JSON.parse(DB['users/uid-asha']) : null;
async function addTask(p, title, time, days = [1], extra = {}) {
  await p.click('nav [data-view=plan]');
  await p.click('#fab'); await p.fill('#fTitle', title); await p.fill('#fTime', time);
  for (const d of await p.$$eval('#fDays [aria-pressed=true]', b => b.map(x => +x.dataset.fd))) await p.click(`#fDays [data-fd="${d}"]`);
  for (const d of days) await p.click(`#fDays [data-fd="${d}"]`);
  if (extra.noRemind) await p.click('#fRem');
  await p.click('#mSave');
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  URL_ = 'http://localhost:' + server.address().port + '/';
  browser = await chromium.launch();

  /* ================= reminders on the phone ================= */
  step('First start in the app');
  let A = await device('A', { native: true });
  check(await A.isVisible('#welcome.open') && await A.isVisible('#wStep1'), 'welcome asks to turn on reminders');
  check((await calls(A, 'createChannel'))[0]?.id === 'reminders' && (await calls(A, 'createChannel'))[0]?.importance === 5, 'creates a high-importance "reminders" channel');
  const types = (await calls(A, 'registerActionTypes'))[0];
  check(types && types.types[0].id === 'TASK' && types.types[0].actions.map(a => a.title).join() === 'Done,Snooze 10 min', 'notification buttons: Done and Snooze 10 min', types);
  check((await calls(A, 'schedule')).length === 0, 'nothing scheduled before permission');
  await A.click('#wAllow');
  await until(() => A.isVisible('#wStep3'));
  check(await A.isVisible('#wStep3'), 'after Allow: "All set"');
  check(/So reminders always ring on time:.*Unrestricted/.test(await A.textContent('#wTip')), 'a general battery tip on a phone without a known quirk', await A.textContent('#wTip'));
  await A.click('#wDone');
  let P = await until(async () => { const x = await pend(A); return x.length ? x : null; });
  const expected = 59; // reminders in the sample plan, Mon to Fri
  check(P && P.length === expected, `all ${expected} weekly reminders scheduled`, P && P.length);
  check(P && new Set(P.map(x => x.id)).size === P.length && P.every(x => x.id > 0 && x.id < 300000000), 'reminder ids are unique');
  const walk = { id: P.find(x => /Morning walk/.test(x.title)).extra.taskId };
  const wm = P.filter(x => x.extra.taskId === walk.id);
  check(wm.length === 5 && wm.every(x => x.schedule.on.hour === 6 && x.schedule.on.minute === 30) && wm.map(x => x.schedule.on.weekday).sort().join() === '2,3,4,5,6', 'walk rings at 6:30 Mon–Fri (Android weekdays 2–6)', wm.map(x => x.schedule.on));
  check(P.every(x => x.channelId === 'reminders' && x.actionTypeId === 'TASK' && x.smallIcon === 'ic_stat_sun' && x.isExactNotification === true && x.schedule.allowWhileIdle), 'exact, wake-from-sleep, app icon, with buttons');
  check(/6:30 am · Health/.test(wm[0].body), 'notification text shows time and group', wm[0].body);
  check(await A.textContent('#remBtn') === 'Reminders on', 'header says Reminders on');

  step('Changing tasks and settings updates reminders');
  await addTask(A, 'Night medicine', '00:05', [1]);
  await A.click('nav [data-view=settings]'); await A.click('[data-tog=weekend]');
  await addTask(A, 'Saturday market', '08:00', [6]);
  await A.click('nav [data-view=settings]'); await A.click('[data-tog=weekend]');
  await A.click('[data-set=lead][data-val="10"]');
  await sleep(2200);
  P = await pend(A);
  const st = await plan(A);
  const med = P.filter(x => x.title === 'Night medicine');
  check(med.length === 1 && med[0].schedule.on.weekday === 1 && med[0].schedule.on.hour === 23 && med[0].schedule.on.minute === 55, '10 min early: Monday 00:05 rings Sunday 23:55', med.map(x => x.schedule.on));
  check(P.filter(x => x.title === 'Saturday market').length === 0, 'Saturday task waits while the weekend is hidden');
  check(P.find(x => x.extra.taskId === walk.id).schedule.on.minute === 20 && /^In 10 min/.test(P.find(x => x.extra.taskId === walk.id).body), 'walk now rings at 6:20, "In 10 min"');
  await A.click('[data-tog=weekend]'); await sleep(2200);
  P = await pend(A);
  const sat = P.filter(x => x.title === 'Saturday market');
  check(sat.length === 1 && sat[0].schedule.on.weekday === 7 && sat[0].schedule.on.hour === 7 && sat[0].schedule.on.minute === 50, 'weekend on: Saturday market rings Saturday 7:50', sat.map(x => x.schedule.on));
  await A.click('[data-set=lead][data-val="0"]'); await A.click('[data-set=snooze][data-val="15"]'); await sleep(2200);
  check((await calls(A, 'registerActionTypes')).pop().types[0].actions[1].title === 'Snooze 15 min', 'Snooze button follows the setting');
  await A.click('nav [data-view=plan]');
  await A.click('#slots .task:has-text("Night medicine") .tb'); await A.click('#fRem'); await A.click('#mSave');
  await sleep(500);
  check(!(await pend(A)).some(x => x.title === 'Night medicine'), 'turning a reminder off removes it');
  await A.click('#slots .task:has-text("Night medicine") .tb'); await A.click('#mDel'); await sleep(500);
  const count1 = (await pend(A)).length;
  check(count1 === (await plan(A)).tasks.filter(t => t.remind).reduce((a, t) => a + t.days.length, 0), 'deleted task: reminders match the plan exactly (' + count1 + ')');

  step('Notification buttons');
  const pack = st.tasks.find(t => /Pack school/.test(t.title));
  const note = (await pend(A)).find(x => x.extra.taskId === pack.id && x.extra.day === 1);
  await A.click('nav [data-view=settings]');
  await ev(A, nt => window.__fire('localNotificationActionPerformed', { actionId: 'done', notification: nt }), note);
  await sleep(300);
  check(((await plan(A)).done['2026-12-14'] || []).includes(pack.id), 'Done button marks the task done for today');
  check(!(await A.isHidden('#v-plan')) && /Marked done/.test(await A.textContent('#tMsg')), 'opens the plan with a "Marked done" message');
  check((await calls(A, 'removeDelivered')).length > 0, 'clears the notification');
  await ev(A, nt => window.__fire('localNotificationActionPerformed', { actionId: 'snooze', notification: nt }), note);
  await sleep(300);
  const sn = (await pend(A)).find(x => x.id >= 300000000);
  const mins = sn ? (Date.parse(sn.schedule.at) - await ev(A, () => Date.now())) / 60000 : 0;
  check(sn && sn.title === pack.title && mins > 14 && mins <= 15.1 && /^Snoozed/.test(sn.body), 'Snooze sets a one-off reminder 15 minutes later', sn);
  await A.click('nav [data-view=settings]'); await A.click('[data-set=lead][data-val="5"]'); await sleep(2200);
  check((await pend(A)).some(x => x.id >= 300000000), 'a snoozed reminder survives other changes');
  await A.click('[data-set=lead][data-val="0"]'); await sleep(1800);
  await A.click('#tabs [data-day="1"]').catch(() => {});
  await A.click('nav [data-view=progress]');
  await ev(A, nt => window.__fire('localNotificationActionPerformed', { actionId: 'tap', notification: nt }), note);
  await sleep(200);
  check(!(await A.isHidden('#v-plan')), 'tapping the notification opens the plan');

  step('Back button');
  await A.click('nav [data-view=ideas]');
  await ev(A, () => window.__fire('backButton', {})); await sleep(100);
  check(!(await A.isHidden('#v-plan')), 'Back from Ideas goes to the plan');
  await A.click('#fab'); await ev(A, () => window.__fire('backButton', {})); await sleep(100);
  check(!(await A.isVisible('#modal.open')), 'Back closes the editor');
  await ev(A, () => window.__fire('backButton', {})); await sleep(100);
  check((await calls(A, 'minimizeApp')).length === 1, 'Back on the plan puts the app away (does not close it)');

  step('Share and backup in the app');
  await A.click('#shareBtn'); await sleep(200);
  const sh = (await calls(A, 'share')).pop();
  check(sh && /^\*Monday\*/.test(sh.text) && sh.text.includes('✅'), 'Send list opens the Android share sheet with the list', sh);
  await A.click('nav [data-view=settings]'); await A.click('#expBtn'); await sleep(300);
  const wf = (await calls(A, 'writeFile')).pop(), sh2 = (await calls(A, 'share')).pop();
  check(wf && JSON.parse(wf.data).tasks.length > 15 && sh2.files[0] === 'file:///cache/' + wf.path, 'backup is saved and offered to send (WhatsApp, Drive, email)');

  step('Restart the app');
  await ev(A, () => { localStorage.removeItem('wkplan.v1'); localStorage.removeItem('wkplan.v1.settings'); });
  await A.reload(); await A.waitForSelector('#tabs button'); await sleep(600);
  await A.click('#tabs [data-day="6"]');
  const satShown = await A.locator('#slots .task:has-text("Saturday market")').count() === 1;
  await A.click('nav [data-view=settings]');
  check(satShown && await A.getAttribute('[data-set=snooze][data-val="15"]', 'aria-pressed') === 'true', 'plan and settings come back from app storage');
  await A.click('nav [data-view=plan]');
  check(!(await A.isVisible('#welcome.open')), 'welcome does not show again');
  check((await calls(A, 'schedule')).length >= 1, 'reminders are set again on start');

  step('If reminders are refused or late');
  let R = await device('R', { native: true, cfg: { answer: 'denied' } });
  await R.click('#wAllow'); await sleep(1200);
  check(!(await R.isVisible('#welcome.open')) && /Reminders are off/.test(await R.textContent('#tMsg')), 'refused: explains how to turn them on later');
  check((await pend(R)).length === 0 && await R.textContent('#remBtn') === 'Turn on reminders', 'refused: nothing scheduled, button stays');
  await R.click('nav [data-view=settings]'); await sleep(300);
  check(/Off\. Tap to turn/.test(await R.textContent('#remSetNote')), 'Settings shows reminders are off');
  await R.context().close();
  R = await device('R2', { native: true, cfg: { exact: 'denied' } });
  await R.click('#wAllow'); await sleep(300);
  check(await R.isVisible('#wStep2'), 'exact alarms off: asks to switch on "Alarms & reminders"');
  check((await pend(R)).every(x => x.isExactNotification === false) && (await pend(R)).length > 0, 'meanwhile reminders still set (may be a little late), no surprise settings screen');
  await R.click('#wExact'); await sleep(400);
  check(await R.isVisible('#wStep3') && (await calls(R, 'changeExact')).length === 1, 'opens the setting, then All set');
  check((await pend(R)).every(x => x.isExactNotification === true), 'reminders switch to exact');
  await R.context().close();
  R = await device('R3', { native: true, cfg: { slowAnswer: true } });
  await R.click('#wAllow'); await sleep(500);
  check(await R.isVisible('#wStep1'), 'slow phone: Android has not answered yet, welcome waits');
  await sleep(1500);
  check(await R.isVisible('#wStep3') && (await pend(R)).length > 0, 'the app sees reminders are allowed by itself and moves on to All set, reminders set');
  await R.context().close();
  R = await device('R4', { native: true, cfg: { slowAnswer: true, answer: 'denied' } });
  await R.click('#wAllow'); await sleep(2500);
  check(await R.isVisible('#wStep1') && (await pend(R)).length === 0, 'slow phone, refused: welcome stays, nothing set');
  await R.evaluate(() => window.__fire('resume')); await sleep(2200);
  check(await R.isVisible('#wStep1'), 'and coming back to the app does not pretend reminders are on');
  await R.context().close();

  step('Battery tips by make of phone');
  for (const [maker, name, how] of [['OnePlus', 'OnePlus', 'Allow background activity'], ['samsung', 'Samsung', 'Unrestricted'], ['Xiaomi', 'Xiaomi, Redmi and POCO', 'Autostart'], ['realme', 'Realme', 'Allow auto launch'], ['vivo', 'Vivo and iQOO', 'Background power consumption']]) {
    const D = await device('D-' + maker, { native: true, cfg: { perm: 'granted', maker } });
    await D.evaluate(() => document.querySelector('#welcome.open') && document.getElementById('wDone').click());
    await D.click('nav [data-view=settings]');
    const tip = await until(async () => { const t = await D.textContent('#battTip').catch(() => ''); return t.includes(name) ? t : null; }, 3000);
    check(!!tip && tip.includes(how), `${name} phone: Settings shows its own battery steps ("${how}")`, tip || await D.textContent('#battTip').catch(() => null));
    if (maker === 'OnePlus') check(/OnePlus phone:.*App management.*Allow background activity/.test(await D.textContent('#wTip')), 'and so does the welcome screen');
    await D.context().close();
  }

  step('Live updates (quiet, no taps)');
  const rel = (tag, zip = true) => JSON.stringify({ tag_name: tag, html_url: 'x', assets: [{ name: 'WeekdayPlanner-' + tag.slice(1) + '.apk', browser_download_url: 'https://example.com/a.apk' }, { name: 'WeekdayPlanner.apk', browser_download_url: 'https://example.com/WeekdayPlanner.apk' }].concat(zip ? [{ name: 'app-update-' + tag.slice(1) + '.zip', digest: 'sha256:' + 'ab'.repeat(32), browser_download_url: 'https://example.com/app-update-' + tag.slice(1) + '.zip' }] : []) });
  let L = await device('L', { native: true, cfg: { perm: 'granted' }, version: '1.1.0', api: rel('v1.1.3') });
  await until(async () => (await calls(L, 'next')).length, 5000);
  check((await calls(L, 'notifyAppReady')).length >= 1, 'the app tells the updater it started fine');
  const dl = (await calls(L, 'download'))[0];
  check(dl && dl.url === 'https://example.com/app-update-1.1.3.zip' && dl.version === '1.1.3' && dl.checksum === 'ab'.repeat(32), 'app 1.1.0 quietly downloads the 1.1.3 update', dl || await L.evaluate(() => [localStorage.getItem('wkplan.v1.ui'), window.APP_VERSION, window.__calls.map(c => c[0]).join()]));
  check((await calls(L, 'next'))[0]?.id === 'bundle-1.1.3', 'and sets it to switch on the next time the app opens');
  check(!/new version/.test(await L.textContent('#tMsg')), 'no "Download" message for a quiet update');
  await L.reload(); await L.waitForSelector('#tabs button'); await sleep(800);
  check((await calls(L, 'download')).length === 0, 'it does not download the same update twice');
  await L.context().close();
  L = await device('L2', { native: true, cfg: { perm: 'granted', nativeVersion: '1.1.0' }, version: '1.1.3', api: rel('v1.1.3'), init: () => { if (!localStorage.getItem('wkplan.v1.ui')) localStorage.setItem('wkplan.v1.ui', JSON.stringify({ ranVersion: '1.1.0', welcomed: true })); } });
  await until(async () => /updated to version 1\.1\.3/.test(await L.textContent('#tMsg')), 4000);
  check(/updated to version 1\.1\.3/.test(await L.textContent('#tMsg')), 'after switching, it says "The app was updated to version 1.1.3"', await L.textContent('#tMsg'));
  await L.context().close();
  L = await device('L3', { native: true, cfg: { perm: 'granted' }, version: '1.1.0', api: rel('v1.2.0') });
  await until(async () => /new version/.test(await L.textContent('#tMsg')), 5000);
  check(/new version/.test(await L.textContent('#tMsg')) && (await calls(L, 'download')).length === 0, 'a bigger update (1.1 → 1.2) needs the new app: "Download", no quiet update');
  check(L.errors.length === 0, 'no errors', L.errors);
  await L.context().close();

  step('App update notice');
  let U = await device('U', { native: true, cfg: { perm: 'granted' }, version: '1.0.0' });
  await U.context().route('https://api.github.com/**', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ tag_name: 'v1.1.0', html_url: 'x', assets: [{ name: 'WeekdayPlanner-1.1.0.apk', browser_download_url: 'https://example.com/a.apk' }] }) }));
  await U.reload(); await U.waitForSelector('#tabs button');
  await until(async () => /new version/.test(await U.textContent('#tMsg')), 5000);
  check(/new version/.test(await U.textContent('#tMsg')) && await U.textContent('#tUndo') === 'Download', 'an older app says "A new version is ready" with Download', await U.textContent('#tMsg'));
  await U.context().close();
  U = await device('U2', { native: true, cfg: { perm: 'granted' }, version: '1.1.0' });
  await U.context().route('https://api.github.com/**', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ tag_name: 'v1.1.0', assets: [] }) }));
  await U.reload(); await U.waitForSelector('#tabs button'); await sleep(800);
  check(!/new version/.test(await U.textContent('#tMsg')), 'an up-to-date app says nothing');
  await U.context().close();

  step('iPhone app');
  let I = await device('I', { native: true, cfg: { platform: 'ios', answer: 'granted' }, time: '2026-12-16T09:00:00' });
  check(await I.evaluate(() => document.documentElement.classList.contains('ios')), 'knows it is on an iPhone');
  await I.click('#wAllow'); await sleep(1200);
  check(await I.isVisible('#wStep3') && await I.isHidden('#wStep3 .android-only'), 'welcome "All set" without the Android battery tip');
  check(await I.evaluate(() => !document.getElementById('battTip')), 'no Android battery tip in iPhone Settings');
  await I.click('#wDone'); await sleep(800);
  check((await calls(I, 'createChannel')).length === 0, 'no Android notification channel on iPhone');
  const iact = (await calls(I, 'registerActionTypes')).pop();
  check(iact && iact.types[0].actions.every(a => a.foreground === true), 'Done and Snooze open the app on iPhone');
  let IP = await pend(I);
  check(IP.length === 59 && IP.every(x => x.sound === 'default'), 'all 59 reminders set, each with a sound');
  await I.click('nav [data-view=settings]'); await I.click('[data-tog=weekend]'); await sleep(300);
  for (let k = 0; k < 4; k++) await addTask(I, 'Extra ' + k, String(7 + k).padStart(2, '0') + ':00', [1, 2, 3, 4, 5, 6, 7]);
  await sleep(1500);
  IP = await pend(I);
  check(IP.length === 60, 'iPhone limit: keeps 60 reminders (iPhones allow 64, leaving room for snoozes)', IP.length);
  // Wednesday 9 am: the soonest are Wednesday's and Thursday's; the furthest (Tuesday next week) are dropped first
  const days = IP.map(x => x.schedule.on.weekday);
  check(days.includes(4) && days.includes(5) && days.filter(d => d === 3).length < 11, 'keeps the soonest reminders, drops the furthest ones', days.join(''));
  await I.click('nav [data-view=settings]'); await sleep(600);
  check(/60 reminders set/.test(await I.textContent('#remSetNote')), 'Settings shows how many reminders are set', await I.textContent('#remSetNote'));
  check(I.errors.length === 0, 'no errors on the iPhone', I.errors);
  await I.context().close();
  let I2 = await device('I2', { native: true, cfg: { platform: 'ios', answer: 'denied' } });
  await I2.click('#wAllow'); await sleep(1200);
  check(/Settings › Notifications › Weekday Planner/.test(await I2.textContent('#tMsg')), 'refused on iPhone: points to the iPhone Settings path');
  await I2.context().close();
  let I3 = await device('I3', { native: true, cfg: { platform: 'ios', perm: 'granted', noFA: true } });
  check(await I3.isHidden('#signCard'), 'iPhone app without Google sign-in built in: no sign-in card');
  await I3.click('nav [data-view=settings]');
  check(await I3.locator('#signInBtn').count() === 0, 'and no Account section');
  await I3.context().close();

  /* ================= accounts and sync ================= */
  step('Sign in on the phone');
  check(await A.isVisible('#signCard'), 'plan shows the sign-in card');
  await A.click('#signCardBtn');
  await until(async () => remote());
  let rd = remote();
  check((await calls(A, 'signInWithGoogle')).length === 1, 'uses the Android Google sign-in');
  check(rd && rd.plan.tasks.some(t => t.title === 'Saturday market') && rd.from === 'app' && rd.v === 1, 'phone plan saved to the account');
  check(rd && rd.settings && rd.settings.size === undefined && rd.settings.density === undefined && rd.settings.snooze === 15, 'settings saved, except text size and spacing (kept per device)');
  check(/Signed in as Asha Kumar/.test(await A.textContent('#tMsg')), 'says who is signed in');
  check(await A.isHidden('#signCard'), 'sign-in card goes away');
  check(await A.textContent('#greet') === 'Good morning, Asha', 'greeting uses the first name from Google');
  await A.click('nav [data-view=settings]');
  check(/Asha Kumar/.test(await A.textContent('.who')) && /Saved to your account/.test(await A.textContent('#syncNote')), 'Settings shows the account and "Saved to your account"');
  check(A.dialogs.length === 0, 'no questions asked for a new account');

  step('Same account on the website (fresh browser)');
  let B = await device('B', { mobile: false });
  await B.click('nav [data-view=settings]'); await B.click('[data-set=size][data-val=l]');
  await B.click('#signInBtn');
  await until(async () => (await plan(B)).tasks.some(t => t.title === 'Saturday market'));
  check((await plan(B)).tasks.some(t => t.title === 'Saturday market'), "website gets the phone's plan");
  check((await settings(B)).snooze === 15 && (await settings(B)).weekend === true, 'and its settings');
  check((await settings(B)).size === 'l', 'but keeps its own text size');
  check(B.dialogs.length === 0, 'no question, since this browser had only the sample plan');
  check(await ev(B, () => window.__popupParams && window.__popupParams.prompt) === 'select_account', 'website lets you pick the Google account');

  step('"Get the app" pop-up: once per account');
  let W = await device('W');
  check(!!(await W.waitForSelector('#install.open', { timeout: 6000 }).catch(() => null)), 'website on an Android phone (signed out): the pop-up offers the app');
  await W.click('#gLater');
  await W.click('nav [data-view=settings]'); await W.click('#signInBtn');
  await until(async () => { const r = remote(); return r && r.settings && r.settings.appOffered === true; }, 5000);
  check(remote().settings.appOffered === true, 'after signing in, the account remembers it was shown');
  await W.context().close();
  const [aName, aMail] = await A.evaluate(() => { const u = JSON.parse(localStorage.getItem('__fbUser')); return [u.displayName, u.email]; });
  let W2 = await device('W2', { init: ([n, m]) => { if (!localStorage.getItem('__fbUser')) localStorage.setItem('__fbUser', JSON.stringify({ uid: 'uid-asha', displayName: n, email: m, photoURL: null })); }, initArg: [aName, aMail] });
  await sleep(4000);
  check(!(await ev(W2, () => document.getElementById('install').classList.contains('open'))), 'another phone already signed in to that account: no pop-up');
  check((await settings(W2)).appOffered === true, 'it learned that from the account');
  check(W2.errors.length === 0, 'no errors', W2.errors);
  await W2.context().close();

  step('Live sync both ways');
  await addTask(B, 'Pay school fees', '15:00', [2]);
  await until(async () => (await plan(A)).tasks.some(t => t.title === 'Pay school fees'), 6000);
  check((await plan(A)).tasks.some(t => t.title === 'Pay school fees'), 'task added on the website appears on the phone');
  await sleep(600);
  check((await pend(A)).some(x => x.title === 'Pay school fees' && x.schedule.on.weekday === 3 && x.schedule.on.hour === 15), "and the phone sets its reminder (Tuesday 3 pm)");
  await A.click('nav [data-view=plan]'); await A.click('#tabs [data-day="1"]');
  await A.click('#slots .task:has-text("Water the plants") .chk');
  const water = (await plan(A)).tasks.find(t => /Water the plants/.test(t.title)).id;
  await until(async () => ((await plan(B)).done['2026-12-14'] || []).includes(water), 6000);
  check(((await plan(B)).done['2026-12-14'] || []).includes(water), 'tick on the phone shows on the website');
  await B.click('nav [data-view=plan]');
  check(await B.locator('#slots .task:has-text("Water the plants") .chk').getAttribute('aria-pressed') === 'true', 'website screen updates by itself');
  await A.click('nav [data-view=settings]'); await A.click('[data-set=accent][data-val="#f06292"]');
  await until(async () => (await settings(B)).accent === '#f06292', 6000);
  check((await settings(B)).accent === '#f06292' && (await settings(B)).size === 'l', 'colour change syncs, text size stays per device');

  step('A relative with her own plan signs in');
  let C = await device('C', { mobile: true });
  await addTask(C, "C's own task", '10:00', [1]);
  C.answer = false; // "Cancel" = keep this device's plan
  await C.click('nav [data-view=settings]'); await C.click('#signInBtn');
  await until(async () => C.dialogs.length, 4000);
  check(/already has a saved plan/.test(C.dialogs[0] || ''), 'asks which plan to keep', C.dialogs);
  await until(async () => remote().plan.tasks.some(t => t.title === "C's own task"), 4000);
  check(remote().plan.tasks.some(t => t.title === "C's own task"), "Cancel keeps this device's plan and saves it to the account");
  await until(async () => (await plan(A)).tasks.some(t => t.title === "C's own task"), 6000);
  check((await plan(A)).tasks.some(t => t.title === "C's own task"), 'and the other devices follow');
  let D = await device('D', { mobile: true });
  await addTask(D, "D's task", '10:00', [1]);
  D.answer = true;
  await D.click('nav [data-view=settings]'); await D.click('#signInBtn');
  await until(async () => (await plan(D)).tasks.some(t => t.title === "C's own task"), 4000);
  check((await plan(D)).tasks.some(t => t.title === "C's own task") && !(await plan(D)).tasks.some(t => t.title === "D's task"), 'OK uses the account plan on this device');

  step('Stays signed in');
  await B.reload(); await B.waitForSelector('#tabs button'); await sleep(800);
  await B.click('nav [data-view=settings]');
  check(/Signed in|Asha/.test(await B.textContent('#setBody')) && await B.locator('#signOutBtn').count() === 1, 'still signed in after reopening');
  check(B.dialogs.length === 0, 'no question on reopening');
  await A.reload(); await A.waitForSelector('#tabs button'); await sleep(800);
  check(await A.isHidden('#signCard') && A.dialogs.length === 0, 'phone still signed in after a restart');

  step('Sign out');
  await B.click('#signOutBtn'); await sleep(400);
  check(await B.locator('#signInBtn').count() === 1, 'website signed out');
  check((await plan(B)).tasks.some(t => t.title === "C's own task"), 'plan stays on the device after signing out');
  const before = DB['users/uid-asha'];
  await addTask(B, 'Offline only', '10:00', [1]); await sleep(1200);
  check(DB['users/uid-asha'] === before, 'changes after signing out are not sent');

  step('Cancelled sign-in');
  let E = await device('E', { native: true, cfg: { perm: 'granted', cancel: true } });
  await E.click('nav [data-view=settings]'); await E.click('#signInBtn'); await sleep(400);
  check(!/did not work/.test(await E.textContent('#tMsg')) && await E.locator('#signInBtn').count() === 1, 'backing out of Google sign-in is quiet');
  await E.context().close();
  for (const [err, want, what] of [
    ['No credentials available', /No Google account found on this phone.*\(No credentials available\)/, 'no Google account on the phone: says to add one, with the reason'],
    ['auth/network-request-failed', /Could not reach Google.*\(auth\/network-request-failed\)/, 'no connection: says so, with the reason'],
    ['Something odd [10]', /^Sign-in did not work\. Please try again\. \(Something odd \[10\]\)$/, 'any other problem: does not blame the internet, shows the reason']]) {
    E = await device('E', { native: true, cfg: { perm: 'granted', signInError: err } });
    await E.click('nav [data-view=settings]'); await E.click('#signInBtn'); await sleep(400);
    check(want.test(await E.textContent('#tMsg')), what, await E.textContent('#tMsg'));
    await E.context().close();
  }
  step('Google sign-in sheet fails on the phone');
  E = await device('E', { native: true, cfg: { perm: 'granted', acct: 'asha', sheetError: 'androidx.credentials.exceptions.GetCredentialUnsupportedException: Your device doesn\'t support credential manager' } });
  await E.click('nav [data-view=settings]'); await E.click('#signInBtn'); await sleep(800);
  const tries = await calls(E, 'signInWithGoogle');
  check(tries.length === 2 && tries[1] && tries[1].useCredentialManager === false, 'opens the classic Google account chooser instead', tries);
  check(/Asha/.test(await E.textContent('#setBody')) && await E.locator('#signOutBtn').count() === 1, 'and signs in', await E.textContent('#tMsg'));
  check(!/did not work|Could not reach/.test(await E.textContent('#tMsg')), 'with no error message');
  await E.context().close();
  E = await device('E', { native: true, cfg: { perm: 'granted', cancel: true } });

  step('Errors');
  for (const p of [A, B, C, D, E]) check(p.errors.length === 0, `no errors on device ${p.name}`, p.errors);

  await browser.close(); server.close();
  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
