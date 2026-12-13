/* Website tests: every screen, task flow and setting, on a phone and a desktop.
   Usage: node tests/web-test.js   (needs Playwright with Chromium) */
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const WWW = path.join(__dirname, '..', 'www');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(WWW, p);
  if (!f.startsWith(WWW) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

let failed = 0, n = 0;
const check = (ok, what, extra) => { n++; if (ok) console.log('  PASS ' + what); else { failed++; console.log('  FAIL ' + what + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); } return ok; };
const step = s => console.log('\n## ' + s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOTS = path.join(__dirname, 'shots-web'); fs.mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

const MON = '2026-12-14T09:00:00', SUN = '2026-12-13T10:00:00';
let URL_, browser;

async function open(opts = {}) {
  const ctx = await browser.newContext({ ...(opts.device || devices['Pixel 7']), permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true, colorScheme: opts.dark ? 'dark' : 'light' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|apis\.google\.com|gstatic/i.test(m.text())) errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  await page.clock.setFixedTime(new Date(opts.time || MON));
  // the "Get the app" pop-up has its own checks; keep it out of the way elsewhere
  if (!opts.install) await page.addInitScript(() => { if (!localStorage.getItem('wkplan.v1.ui')) localStorage.setItem('wkplan.v1.ui', JSON.stringify({ appOffered: true })); });
  if (opts.init) await page.addInitScript(opts.init);
  if (opts.noFirebase) await page.route('**/firebase-config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FIREBASE_CONFIG = null;' }));
  await page.goto(URL_);
  await page.waitForSelector('#tabs button');
  return { ctx, page, errors };
}
const store = (page, k = 'wkplan.v1') => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const SAMPLE_MON = 11; // sample tasks on Monday

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  URL_ = 'http://localhost:' + server.address().port + '/';
  browser = await chromium.launch();

  step('First visit on a phone (Monday 9 am)');
  let { ctx, page, errors } = await open();
  check(await page.textContent('#greet') === 'Good morning', 'greeting says Good morning');
  check(await page.locator('#tabs button').count() === 5, 'five day tabs (Mon to Fri)');
  check(await page.getAttribute('#tabs [data-day="1"]', 'aria-selected') === 'true', 'Monday is selected');
  check((await page.getAttribute('#tabs [data-day="1"]', 'class')).includes('today'), 'Monday is marked as today');
  check(await page.locator('#slots .task').count() === SAMPLE_MON, `Monday shows ${SAMPLE_MON} sample tasks`, await page.locator('#slots .task').count());
  check(await page.locator('#slots .part').count() === 3, 'three parts of the day');
  check(await page.isVisible('#sampleNote'), 'sample plan note shows');
  check(/Laundry/.test(await page.textContent('#nxTitle')) && /Up next/.test(await page.textContent('#nxWhen')), 'Up next shows the 9:30 laundry', await page.textContent('#nxWhen'));
  check(await page.textContent('#stDone') === '0/' + SAMPLE_MON, 'progress ring starts at 0');
  check(await page.locator('#arc circle').count() >= SAMPLE_MON, 'sun timeline draws the tasks');
  check(await page.waitForSelector('#signCard', { state: 'visible', timeout: 15000 }).then(() => true, () => false), 'shows the "Keep your plan safe" sign-in card (Firebase is set up)');
  check(await noOverflow(page), 'nothing sticks out sideways');
  await page.screenshot({ path: path.join(SHOTS, '01-plan.png') });

  step('Ticking tasks off');
  await page.click('#slots .task >> nth=0 >> .chk');
  check(await page.getAttribute('#slots .task >> nth=0 >> .chk', 'aria-pressed') === 'true', 'tick shows as done');
  check(await page.textContent('#stDone') === '1/' + SAMPLE_MON, 'ring counts 1 done');
  let s = await store(page);
  check((s.done['2026-12-14'] || []).length === 1, 'done is saved for 14 Dec');
  check(await page.isHidden('#sampleNote'), 'sample note goes away after a change');
  await page.click('#nxDone');
  check(await page.textContent('#stDone') === '2/' + SAMPLE_MON, 'Up next Done button works');
  await page.reload(); await page.waitForSelector('#tabs button');
  check(await page.textContent('#stDone') === '2/' + SAMPLE_MON, 'ticks survive a reload');
  await page.click('#slots .task >> nth=0 >> .chk');
  check(await page.textContent('#stDone') === '1/' + SAMPLE_MON, 'untick works');

  step('Adding, editing and deleting a task');
  await page.click('#fab');
  check(await page.isVisible('#modal.open'), 'editor opens from +');
  check(await page.inputValue('#fTime') === '09:30', 'new task time defaults to the next half hour', await page.inputValue('#fTime'));
  await page.click('#mSave');
  check(/name/.test(await page.textContent('#fErr')), 'asks for a name when empty');
  await page.fill('#fTitle', 'Call the plumber');
  await page.fill('#fTime', '11:15');
  await page.click('#fCats [data-fc="errand"]');
  await page.click('#fDays [data-fd="3"]');
  await page.click('#fDays [data-fd="1"]'); await page.click('#fDays [data-fd="3"]');
  await page.click('#mSave');
  check(/at least one day/.test(await page.textContent('#fErr')), 'asks for at least one day');
  await page.click('#fDays [data-fd="1"]'); await page.click('#fDays [data-fd="3"]');
  await page.click('#mSave');
  check(await page.isHidden('#modal.open'), 'editor closes on save');
  check(/Task added/.test(await page.textContent('#tMsg')), 'toast says Task added');
  check(await page.locator('#slots .task', { hasText: 'Call the plumber' }).count() === 1, 'new task on Monday');
  check(/11:15/.test(await page.locator('#slots .part >> nth=0').textContent()), 'new task sits in the morning at 11:15');
  await page.click('#tabs [data-day="3"]');
  check(await page.locator('#slots .task', { hasText: 'Call the plumber' }).count() === 1, 'new task on Wednesday too');
  check(await page.locator('#slots .task', { hasText: 'Call the plumber' }).textContent().then(t => t.includes('Errands')), 'shows its group');
  await page.click('#tabs [data-day="1"]');
  await page.click('#slots .task:has-text("Call the plumber") .tb');
  check(await page.textContent('#mTitle') === 'Edit task' && await page.inputValue('#fTitle') === 'Call the plumber', 'tapping a task opens it for editing');
  await page.fill('#fTitle', 'Call the electrician');
  await page.click('#fRem');
  await page.click('#mSave');
  s = await store(page);
  const el = s.tasks.find(t => t.title === 'Call the electrician');
  check(el && el.remind === false && el.days.join() === '1,3' && el.cat === 'errand', 'edit saved (name, reminder off, days kept)', el);
  await page.click('#slots .task:has-text("Call the electrician") .tb');
  await page.click('#mDel');
  check(await page.locator('#slots .task', { hasText: 'Call the electrician' }).count() === 0, 'delete removes it');
  await page.click('#tUndo');
  check(await page.locator('#slots .task', { hasText: 'Call the electrician' }).count() === 1, 'Undo brings it back');
  await page.click('#slots .part >> nth=1 >> .padd');
  check(await page.inputValue('#fTime') === '14:30', '"+ Add to afternoon" suggests an afternoon time', await page.inputValue('#fTime'));
  await page.keyboard.press('Escape');
  check(await page.isHidden('#modal.open'), 'Escape closes the editor');

  step('Other days');
  await page.click('#tabs [data-day="5"]');
  check(await page.textContent('#stDoneT') === 'done on Fri', 'ring label follows the selected day');
  check(/First on Friday/.test(await page.textContent('#nxWhen')), 'Up next shows Friday\'s first task');
  check(/Friday's/.test(await page.textContent('#shareBtn')), 'share button names Friday');
  await page.click('#tabs [data-day="1"]');

  step('Sharing the day');
  await page.click('#shareBtn');
  await sleep(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check(/^\*Monday\* · 14 Dec/.test(clip) && clip.includes('◻️') && clip.includes('*Morning*'), 'list copied in WhatsApp format', clip.slice(0, 80));

  step('Ideas');
  await page.click('nav [data-view=ideas]');
  check(await page.isVisible('#v-ideas'), 'Ideas opens');
  check(await page.getAttribute('#cats [data-cat=all]', 'aria-pressed') === 'true', 'Ideas starts on "All ideas"');
  check(await page.locator('#ilist [data-act=idea]').count() === 52 && await page.locator('#ilist .ihead').count() === 8, 'shows all 52 ideas under 8 group headings');
  check(await page.evaluate(() => { const c = document.getElementById('cats'); return c.scrollWidth <= c.clientWidth + 1 && [...c.children].every(b => b.getBoundingClientRect().right <= innerWidth); }), 'every group button is visible without scrolling sideways');
  await page.screenshot({ path: path.join(SHOTS, '02-ideas-all.png') });
  await page.click('#ilist [data-ik="bills"][data-i="0"]');
  check(await page.inputValue('#fTitle') === 'Pay electricity (EB) bill' && await page.getAttribute('#fCats [data-fc="bills"]', 'aria-pressed') === 'true', 'Add from the All list fills in the idea and its group');
  await page.click('#mCancel');
  await page.click('#cats [data-cat="plants"]');
  check(/Water the plants/.test(await page.textContent('#ilist')) && /already in your plan/.test(await page.textContent('#ilist')) && await page.locator('#ilist [data-act=idea]').count() === 5, 'tapping a group shows just that group, marking ones already planned');
  await page.click('#ilist [data-act=idea] >> nth=2');
  check(await page.inputValue('#fTitle') === 'Feed pets' && await page.inputValue('#fTime') === '08:00', 'Add fills in the idea');
  await page.click('#mSave');
  s = await store(page);
  check(s.tasks.some(t => t.title === 'Feed pets' && t.cat === 'plants' && t.days.join() === '1'), 'idea added to Monday as Plants & pets');
  check(await noOverflow(page), 'Ideas fits the screen');

  step('Progress');
  await page.click('nav [data-view=progress]');
  check(/Tasks done/.test(await page.textContent('#prog')), 'Progress opens');
  check(await page.locator('.tile b >> nth=0').textContent() === '1', 'counts 1 task done this week', await page.locator('.tile b >> nth=0').textContent());
  check(await page.locator('.bcol').count() === 5, 'five bars');
  await page.click('[data-pw="1"]');
  check(await page.locator('.tile b >> nth=0').textContent() === '0', 'last week shows 0');
  check(await noOverflow(page), 'Progress fits the screen');
  await page.screenshot({ path: path.join(SHOTS, '02-progress.png') });

  step('Settings: look');
  await page.click('nav [data-view=settings]');
  check(await page.isVisible('#signInBtn'), 'Account section with Sign in with Google');
  await page.waitForFunction(() => !document.getElementById('signInBtn').disabled, null, { timeout: 15000 }).catch(() => {});
  check(!(await page.isDisabled('#signInBtn')), 'Sign-in button is ready');
  await page.click('[data-set=theme][data-val=dark]');
  check(await page.getAttribute('html', 'data-theme') === 'dark', 'dark theme');
  await page.click('[data-set=size][data-val=xl]');
  check(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--z').trim()) === '1.25', 'extra large text');
  await page.click('[data-set=band][data-val="#1f4d3a"]');
  await page.click('[data-set=accent][data-val="#38bdf8"]');
  check(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()) === '#38bdf8', 'accent colour changes');
  await page.click('[data-set=font][data-val=classic]');
  check(await page.getAttribute('html', 'data-font') === 'classic', 'font changes');
  await page.fill('#sTitle', "Family Planner");
  await page.fill('#sName', 'Priya');
  check(/Good morning, Priya/.test(await page.textContent('.prev b')), 'greeting preview uses the name');
  check(await noOverflow(page), 'Settings fits the screen at extra large text');
  await page.screenshot({ path: path.join(SHOTS, '03-settings-dark-xl.png'), fullPage: true });
  await page.click('nav [data-view=plan]');
  check(await page.textContent('#appTitle') === "Family Planner" && await page.title() === "Family Planner", 'planner name shows in the header and tab');
  check(await page.textContent('#greet') === 'Good morning, Priya', 'greeting on the plan');
  check(await noOverflow(page), 'plan fits at extra large text');
  await page.screenshot({ path: path.join(SHOTS, '04-plan-dark-xl.png') });

  step('Settings: plan screen and screens');
  await page.click('nav [data-view=settings]');
  for (const k of ['showArc', 'showNext', 'showTips', 'showCats']) await page.click(`[data-tog=${k}]`);
  await page.click('[data-tog=hideDone]');
  await page.click('[data-tog=showIdeas]'); await page.click('[data-tog=showProgress]');
  check(await page.isHidden('nav [data-view=ideas]') && await page.isHidden('nav [data-view=progress]'), 'Ideas and Progress can be hidden');
  await page.click('nav [data-view=plan]');
  check(await page.isHidden('#arc') && await page.isHidden('#nextCard') && await page.locator('.tip').count() === 0 && await page.locator('.tx i').count() === 0, 'timeline, Up next, tips and group names hide');
  check(await page.locator('#slots .task.done').count() === 0 && await page.locator('.peek').count() === 1, 'finished tasks tuck away with a "Show finished" button');
  await page.click('.peek');
  check(await page.locator('#slots .task.done').count() === 1, 'Show finished reveals them');

  step('Settings: days, times and groups');
  await page.click('nav [data-view=settings]');
  await page.click('[data-tog=weekend]');
  await page.click('[data-set=clock][data-val="24"]');
  await page.fill('[data-part="0"]', 'Early');
  await page.locator('[data-part="0"]').dispatchEvent('change');
  await page.fill('#sE', '11:00'); await page.locator('#sE').dispatchEvent('change');
  check(/must start after/.test(await page.textContent('#tMsg')) && await page.inputValue('#sE') === '17:00', 'refuses an evening that starts before the afternoon');
  await page.fill('#sA', '13:00'); await page.locator('#sA').dispatchEvent('change');
  await page.fill('[data-catname="home"]', 'House');
  await page.locator('[data-catname="home"]').dispatchEvent('change');
  await page.click('[data-catc="health"]');
  await page.click('[data-catpick="health"][data-val="#e04848"]');
  await page.click('#addCat');
  s = await store(page, 'wkplan.v1.settings');
  const newKey = Object.keys(s.cats).find(k => s.cats[k].custom);
  check(!!newKey, 'a new group can be added');
  await page.fill(`[data-catname="${newKey}"]`, 'Temple'); await page.locator(`[data-catname="${newKey}"]`).dispatchEvent('change');
  s = await store(page, 'wkplan.v1.settings');
  check(s.cats.home.n === 'House' && s.cats.health.c === '#e04848' && s.cats[newKey].n === 'Temple' && s.aStart === '13:00' && s.parts[0] === 'Early', 'group names, colours and times save', s);
  await page.click('nav [data-view=plan]');
  check(await page.locator('#tabs button').count() === 7, 'Saturday and Sunday appear');
  check(/^Early/.test(await page.locator('.phead h2 >> nth=0').textContent()), 'renamed part of the day');
  check(/09:30|11:30/.test(await page.textContent('#slots')) && !/am|pm/.test(await page.textContent('#slots .tt')), '24-hour clock');
  await page.click('#fab');
  await page.click('#fCats [data-fc="' + newKey + '"]');
  await page.fill('#fTitle', 'Temple visit'); await page.click('#mSave');
  await page.click('nav [data-view=settings]');
  await page.click(`[data-catdel="${newKey}"]`);
  s = await store(page);
  check(s.tasks.find(t => t.title === 'Temple visit').cat === 'home', 'deleting a group moves its tasks to House');
  await page.click('#resetLook');
  s = await store(page, 'wkplan.v1.settings');
  check(s.theme === 'system' && s.size === 'm' && s.weekend === false && s.title === 'Weekday Planner', 'Reset look puts settings back, tasks stay');
  check((await store(page)).tasks.some(t => t.title === 'Temple visit'), 'tasks kept after reset');

  step('Backup and restore');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#expBtn')]);
  const backupPath = path.join(SHOTS, 'backup.json'); await dl.saveAs(backupPath);
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
  check(backup.app === 'weekday-planner' && backup.tasks.length > 15 && backup.settings && dl.suggestedFilename() === 'weekday-planner-backup-2026-12-14.json', 'backup file has tasks and settings');
  await page.click('#resetBtn');
  check(!(await store(page)).tasks.some(t => t.title === 'Temple visit'), 'Start again restores the sample plan');
  backup.settings.title = 'Restored'; fs.writeFileSync(backupPath, JSON.stringify(backup));
  await page.click('nav [data-view=settings]');
  await page.setInputFiles('#impFile', backupPath);
  await sleep(400);
  check((await store(page)).tasks.some(t => t.title === 'Temple visit') && await page.textContent('#appTitle') === 'Restored', 'loading the backup brings tasks and settings back');
  const bad = path.join(SHOTS, 'bad.json'); fs.writeFileSync(bad, '{"hello":1}');
  await page.setInputFiles('#impFile', bad); await sleep(300);
  check(/not a Weekday Planner backup/.test(await page.textContent('#tMsg')), 'a wrong file is refused');
  check(errors.length === 0, 'no errors on the page', errors);
  await ctx.close();

  step('Reminders on the website');
  ({ ctx, page, errors } = await open({ time: '2026-12-14T06:31:00', init: () => localStorage.setItem('wkplan.v1.ui', JSON.stringify({ webRem: true })) }));
  await page.waitForSelector('#alarm.open', { timeout: 5000 }).catch(() => {});
  check(await page.isVisible('#alarm.open') && /Morning walk/.test(await page.textContent('#aTitle')), 'reminder pops up for the 6:30 walk');
  check(await page.textContent('#remBtn') === 'Reminders on', 'header says Reminders on');
  await page.click('#aDone');
  check((await store(page)).done['2026-12-14'].length === 1, 'Mark done from the reminder');
  await ctx.close();
  ({ ctx, page, errors } = await open({ time: '2026-12-14T06:31:00', init: () => localStorage.setItem('wkplan.v1.ui', JSON.stringify({ webRem: true })) }));
  await page.waitForSelector('#alarm.open', { timeout: 5000 });
  await page.click('#aSnooze');
  const fired = await store(page, 'wkplan.v1.fired');
  check(Object.values(fired)[0] > Date.parse('2026-12-14T06:31:00') + 9 * 60e3, 'Snooze waits 10 minutes');
  await ctx.close();

  step('Sunday (weekend hidden)');
  ({ ctx, page, errors } = await open({ time: SUN }));
  check(/Showing next week/.test(await page.textContent('#dateLine')), 'says it is showing next week');
  check(/14 Dec/.test(await page.textContent('#tabs [data-day="1"]')) && await page.getAttribute('#tabs [data-day="1"]', 'aria-selected') === 'true', 'Monday 14 Dec selected');
  check(await page.textContent('#greet') === 'Good morning', 'greeting');
  await ctx.close();

  step('Evening and a tiny phone');
  ({ ctx, page, errors } = await open({ time: '2026-12-16T19:40:00', device: { viewport: { width: 320, height: 640 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true } }));
  check(await page.textContent('#greet') === 'Good evening', 'Good evening');
  check(/Write tomorrow's shopping list|Lay out/.test(await page.textContent('#nxTitle')), 'Up next follows the clock', await page.textContent('#nxTitle'));
  for (const v of ['plan', 'ideas', 'progress', 'settings']) { await page.click(`nav [data-view=${v}]`); check(await noOverflow(page), v + ' fits a 320px phone'); }
  await page.screenshot({ path: path.join(SHOTS, '05-small-settings.png') });
  await ctx.close();

  step('Desktop and tablet');
  for (const [label, dev] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['tablet', devices['Galaxy Tab S4']]]) {
    ({ ctx, page, errors } = await open({ device: dev, dark: label === 'tablet' }));
    check(await page.evaluate(() => getComputedStyle(document.getElementById('nav')).position) === 'fixed', label + ': navigation is in place');
    for (const v of ['plan', 'ideas', 'progress', 'settings']) { await page.click(`nav [data-view=${v}]`); check(await noOverflow(page), `${label}: ${v} fits`); }
    await page.click('nav [data-view=plan]');
    await page.screenshot({ path: path.join(SHOTS, `06-${label}.png`) });
    check(errors.length === 0, label + ': no errors', errors);
    await ctx.close();
  }

  step('Without accounts, and with old saved data');
  ({ ctx, page, errors } = await open({ noFirebase: true, init: () => localStorage.setItem('wkplan.v1', JSON.stringify({ tasks: [{ id: 'a', title: 'Old task', time: '9:5', cat: 'gone', days: [1, '2', 9] }], done: { '2026-12-14': ['a'] } })) }));
  check(await page.isHidden('#signCard'), 'no sign-in card when accounts are not set up');
  await page.click('nav [data-view=settings]');
  check(await page.locator('#signInBtn').count() === 0, 'no Account section');
  await page.click('nav [data-view=plan]');
  check(await page.locator('#slots .task').count() === 1 && await page.textContent('#stDone') === '1/1', 'older saved plans still load');
  check(errors.length === 0, 'no errors', errors);
  await ctx.close();

  step('"Get the app" pop-up');
  ({ ctx, page, errors } = await open({ install: true }));
  await page.route('https://github.com/**', r => r.fulfill({ status: 200, headers: { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment; filename=' + r.request().url().split('/').pop() }, body: 'apk' }));
  let apiUp = true;
  await page.route('https://api.github.com/**', r => apiUp ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ tag_name: 'v1.0.0', assets: [{ name: 'WeekdayPlanner-1.0.0.apk', browser_download_url: 'https://github.com/anandhavaradhan/planner/releases/download/v1.0.0/WeekdayPlanner-1.0.0.apk' }] }) }) : r.abort());
  check(!!(await page.waitForSelector('#install.open', { timeout: 4000 }).catch(() => null)), 'Android phone: the pop-up offers the app on the first visit');
  check(await page.isVisible('#gApk') && /^Install app$/.test((await page.textContent('#gApk')).trim()), 'it has an "Install app" button');
  check(await page.getAttribute('#gApk', 'href') === 'https://github.com/anandhavaradhan/planner/releases/latest/download/WeekdayPlanner.apk', 'the button downloads the real Android app (latest version)');
  check(await page.isHidden('#gIos') && await page.isHidden('#gSteps'), 'no iPhone steps on Android; no install steps until tapped');
  await shot(page, 'install-android');
  const [apkDl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('#gApk')]);
  check(!!apkDl && apkDl.suggestedFilename() === 'WeekdayPlanner-1.0.0.apk', 'tapping it downloads the newest published app, whatever its file is called', apkDl && apkDl.suggestedFilename());
  check(await page.isVisible('#gSteps') && /Open.*Install/s.test(await page.textContent('#gSteps')), 'then it shows how to finish: Open, then Install');
  await shot(page, 'install-android-steps');
  apiUp = false;
  const [apkDl2] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }).catch(() => null), page.click('#gApk')]);
  check(!!apkDl2 && apkDl2.suggestedFilename() === 'WeekdayPlanner.apk', 'if GitHub cannot be asked, it still downloads WeekdayPlanner.apk', apkDl2 && apkDl2.suggestedFilename());
  await page.click('#gLater');
  check(await page.isHidden('#install'), '"Not now" closes it');
  await page.reload(); await page.waitForSelector('#tabs button'); await sleep(2200);
  check(!(await page.evaluate(() => document.getElementById('install').classList.contains('open'))), 'it does not pop up again after a reload');
  await page.evaluate(() => localStorage.setItem('wkplan.v1.ui', JSON.stringify({ ...JSON.parse(localStorage.getItem('wkplan.v1.ui')), appOffered: false })));
  await page.reload(); await page.waitForSelector('#tabs button'); await sleep(2200);
  check(!(await page.evaluate(() => document.getElementById('install').classList.contains('open'))), 'nor when only the saved settings remember it (as when an account brings them)');
  await page.click('nav [data-view=settings]');
  await page.click('#getAppBtn');
  check(await page.evaluate(() => document.getElementById('install').classList.contains('open')), 'Settings › Get the app opens it again');
  await page.click('#gLater');
  await page.click('nav [data-view=ideas]');
  check(await page.isVisible('#getAppLink'), 'Ideas still has a "Get the app" link');
  check(errors.length === 0, 'no errors', errors);
  await ctx.close();

  ({ ctx, page, errors } = await open({ install: true, device: devices['iPhone 13'] }));
  check(!!(await page.waitForSelector('#install.open', { timeout: 4000 }).catch(() => null)), 'iPhone: the pop-up shows on the first visit');
  check(await page.isVisible('#gIos') && /Add to Home Screen/.test(await page.textContent('#gIos')) && await page.isHidden('#gApk'), 'it explains Share › Add to Home Screen (no Android download)');
  await shot(page, 'install-iphone');
  check(errors.length === 0, 'no errors', errors);
  await ctx.close();

  ({ ctx, page, errors } = await open({ install: true, device: devices['Desktop Chrome'] }));
  await sleep(2200);
  check(!(await page.evaluate(() => document.getElementById('install').classList.contains('open'))), 'computer: no pop-up unless the browser offers to install');
  await page.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); });
  check(!!(await page.waitForSelector('#install.open', { timeout: 4000 }).catch(() => null)) && await page.isVisible('#gPwaBtn'), 'when the browser offers it, the pop-up shows "Install app"');
  await page.click('#gPwaBtn');
  check(await page.evaluate(() => window.__prompted === true) && await page.isHidden('#install'), '"Install app" opens the browser\'s own install');
  check(errors.length === 0, 'no errors', errors);
  await ctx.close();

  step('Website files');
  ({ ctx, page } = await open({ noFirebase: true }));
  const files = await page.evaluate(async () => { const src = await (await fetch('sw.js')).text(); const list = eval(src.match(/const FILES = (\[[\s\S]*?\]);/)[1]); const out = {}; for (const f of list) out[f] = (await fetch(f)).status; return out; });
  check(Object.values(files).every(s => s === 200), 'every offline file exists', files);
  const man = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  check(man.name && man.icons.length >= 2 && man.start_url, 'app manifest is valid');
  await ctx.close();

  await browser.close(); server.close();
  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch(async e => { console.error(e); process.exit(1); });
