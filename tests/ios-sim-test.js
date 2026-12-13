/* End-to-end test of the iPhone app in Apple's iPhone Simulator (run by CI on a Mac).
   Installs the app, walks through the welcome and the notification permission, checks reminders
   are set, ticks a task, restarts the app, and saves screenshots to tests/shots.
   Taps go through AXe (https://github.com/cameroncooke/AXe), which reads the accessibility tree.
   Usage: node tests/ios-sim-test.js path/to/App.app */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const APP = process.argv[2];
const BUNDLE = 'io.github.anandhavaradhan.weekdayplanner';
const SHOTS = path.join(__dirname, 'shots');
const LOG = path.join(SHOTS, 'app-output.txt');
fs.mkdirSync(SHOTS, { recursive: true });
const run = (cmd, args, opt = {}) => { try { return execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opt }); } catch (e) { if (opt.must) throw e; return String(e.stdout || '') + String(e.stderr || ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0, n = 0;
function check(ok, what, extra) { n++; if (ok) console.log('  PASS ' + what); else { failed++; console.log('  FAIL ' + what + (extra !== undefined ? '  →  ' + JSON.stringify(extra).slice(0, 800) : '')); } return ok; }
const step = s => console.log('\n## ' + s);
let shotN = 0, UDID;
const shot = name => run('xcrun', ['simctl', 'io', UDID, 'screenshot', path.join(SHOTS, String(++shotN).padStart(2, '0') + '-' + name + '.png')]);

/* ---- the screen, as the accessibility tree sees it ---- */
function elements() {
  const out = run('axe', ['describe-ui', '--udid', UDID]);
  let tree; try { tree = JSON.parse(out.slice(out.indexOf('['))); } catch (e) { return []; }
  const list = [];
  const walk = node => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const f = node.frame || {};
    list.push({ label: node.AXLabel || '', value: node.AXValue || '', title: node.title || '', type: node.type || node.role || '', x: (f.x || 0) + (f.width || 0) / 2, y: (f.y || 0) + (f.height || 0) / 2, w: f.width || 0 });
    walk(node.children);
  };
  walk(tree);
  return list;
}
const text = () => elements().map(e => [e.label, e.value, e.title].filter(Boolean).join(' ')).join(' | ');
const findAll = re => elements().filter(e => re.test(e.label) || re.test(e.value) || re.test(e.title));
async function until(fn, ms, every = 1000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(every); } }
async function tap(re, { pick = 'first', ms = 10000 } = {}) {
  const els = await until(() => { const f = findAll(re).filter(e => e.w > 0); return f.length ? f : null; }, ms, 700);
  if (!els) return null;
  const el = pick === 'lowest' ? els.reduce((a, b) => (b.y > a.y ? b : a)) : els[0];
  run('axe', ['tap', '-x', String(Math.round(el.x)), '-y', String(Math.round(el.y)), '--udid', UDID]);
  await sleep(900);
  return el;
}
const seen = (re, ms = 8000) => until(() => re.test(text()), ms, 700);
const running = () => /weekdayplanner/.test(run('xcrun', ['simctl', 'spawn', UDID, 'launchctl', 'list']));
function launch() {
  run('xcrun', ['simctl', 'launch', '--terminate-running-process', '--stdout=' + LOG, '--stderr=' + LOG, UDID, BUNDLE], { must: true });
}

(async () => {
  step('Simulator');
  const devs = JSON.parse(run('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { must: true })).devices;
  const runtimes = Object.keys(devs).filter(r => /iOS/.test(r)).sort();
  const rt = runtimes[runtimes.length - 1];
  const phone = devs[rt].filter(d => /^iPhone/.test(d.name)).sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))
    .find(d => !/Pro Max|Plus|Air|e$/.test(d.name)) || devs[rt].find(d => /^iPhone/.test(d.name));
  UDID = phone.udid;
  console.log('  ' + phone.name + ' on ' + rt.replace(/.*SimRuntime\./, ''));
  run('xcrun', ['simctl', 'boot', UDID]);
  run('xcrun', ['simctl', 'bootstatus', UDID, '-b'], { must: true });
  run('xcrun', ['simctl', 'ui', UDID, 'appearance', 'light']);
  // A web page inside an app is only shown to the accessibility tree (which AXe reads) when
  // accessibility is switched on, as it is for VoiceOver or Xcode's UI tests.
  for (const k of ['AccessibilityEnabled', 'ApplicationAccessibilityEnabled', 'AutomationEnabled'])
    run('xcrun', ['simctl', 'spawn', UDID, 'defaults', 'write', 'com.apple.Accessibility', k, '-bool', 'true']);

  step('Install and first start');
  run('xcrun', ['simctl', 'install', UDID, APP], { must: true });
  check(true, 'app installs');
  launch();
  await sleep(9000);
  shot('first-start');
  check(running(), 'app is running (no crash at start-up)');
  check(!!(await seen(/Welcome!/, 20000)), 'welcome screen shows', text().slice(0, 400));
  check(/Good (morning|afternoon|evening)/.test(text()), 'plan screen is behind it');
  check(!/Tip for Samsung/.test(text()), 'no Android-only tips on iPhone');

  step('Turn on reminders');
  check(!!(await tap(/^Turn on reminders$/, { pick: 'lowest' })), 'tap "Turn on reminders"');
  await sleep(1500); shot('permission');
  const allow = await tap(/^Allow$/, { ms: 12000 });
  check(!!allow, 'iPhone asks to allow notifications, and we tap Allow', text().slice(0, 400));
  check(!!(await seen(/All set/, 10000)), '"All set. Reminders are on."', text().slice(0, 400));
  shot('all-set');
  await tap(/^Start planning$/);
  check(!!(await seen(/Reminders on/, 8000)), 'header shows "Reminders on"');
  shot('plan');

  step('Screens');
  for (const v of ['Ideas', 'Progress', 'Settings']) {
    await tap(new RegExp('^' + v + '$'), { pick: 'lowest' });
    check(!!(await seen(v === 'Ideas' ? /Ideas to add/ : v === 'Progress' ? /How the week is going/ : /Make the planner yours/, 6000)), 'opens ' + v);
    shot(v.toLowerCase());
  }
  const remNote = await until(() => (text().match(/On\. Reminders ring on time\.? ?\d+ reminders? set/) || [])[0], 10000);
  check(/59 reminders set/.test(remNote || ''), 'Settings: all 59 weekly reminders are set with the iPhone', remNote || text().match(/Reminder permission[^|]*\|[^|]*/));
  check(!/Sign in with Google/.test(text()) || fs.existsSync(path.join(__dirname, '..', 'ios/App/App/GoogleService-Info.plist')), 'sign-in only shows when Google sign-in is built in');

  step('Tick a task and restart');
  await tap(/^Plan$/, { pick: 'lowest' });
  const box = await tap(/: mark done$/);
  check(!!box, 'tap a task\'s tick box');
  const label = box ? box.label.replace(/: mark done$/, '') : '';
  check(!!(await seen(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ': done, tap to undo'), 5000)), 'task shows as done', label);
  shot('ticked');
  run('xcrun', ['simctl', 'terminate', UDID, BUNDLE]);
  await sleep(1500);
  launch(); await sleep(7000);
  check(running(), 'app starts again');
  check(!(await seen(/Welcome!/, 3000)), 'welcome does not show again');
  check(!!(await seen(new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ': done, tap to undo'), 8000)), 'the tick is still there after a restart');
  shot('after-restart');

  step('Add a task');
  await tap(/^Add a task$/);
  await sleep(800);
  run('axe', ['type', 'Water the balcony plants', '--udid', UDID]);
  await sleep(500);
  await tap(/^Save$/);
  check(!!(await seen(/Water the balcony plants/, 6000)), 'new task appears in the plan');
  shot('task-added');

  step('App output');
  const out = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '';
  const errs = out.split('\n').filter(l => /\[error\]|Uncaught|TypeError|ReferenceError|Fatal|Thread \d+ Crashed/i.test(l));
  console.log('  ' + out.split('\n').filter(l => /⚡️|error|warn/i.test(l)).slice(0, 30).join('\n  '));
  check(errs.length === 0, 'no errors from the app', errs.slice(0, 10));
  const crashes = run('bash', ['-c', 'ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i "^App" || true']).trim();
  check(!crashes, 'no crash reports', crashes);

  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); try { shot('error'); console.log(text().slice(0, 2000)); } catch (x) {} process.exit(1); });
