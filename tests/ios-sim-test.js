/* End-to-end test of the iPhone app in Apple's iPhone Simulator (run by CI on a Mac).
   The simulator's tapping tool (AXe) cannot see inside the app's web page, so a copy of the app
   gets tests/ios-driver.js added: it works the page from the inside (welcome, reminders, screens,
   a tick, a restart, a new task) and writes what it finds to a file in the app's Documents.
   This script installs that copy, taps iPhone's own "Allow notifications" prompt, takes the
   screenshots, restarts the app when asked, and reports the results.
   Usage: node tests/ios-sim-test.js path/to/App.app */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SRC = process.argv[2];
const BUNDLE = 'io.github.anandhavaradhan.weekdayplanner';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const run = (cmd, args, opt = {}) => { try { return execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...opt }); } catch (e) { if (opt.must) throw e; return String(e.stdout || '') + String(e.stderr || ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0, n = 0;
function check(ok, what, extra) { n++; if (ok) console.log('  PASS ' + what); else { failed++; console.log('  FAIL ' + what + (extra !== undefined ? '  →  ' + JSON.stringify(extra).slice(0, 800) : '')); } return ok; }
const step = s => console.log('\n## ' + s);
let shotN = 0, UDID;
const shot = name => run('xcrun', ['simctl', 'io', UDID, 'screenshot', path.join(SHOTS, String(++shotN).padStart(2, '0') + '-' + name + '.png')]);
async function until(fn, ms, every = 1000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(every); } }
const running = () => /weekdayplanner/.test(run('xcrun', ['simctl', 'spawn', UDID, 'launchctl', 'list']));
const launch = () => run('xcrun', ['simctl', 'launch', '--terminate-running-process', UDID, BUNDLE], { must: true });

/* ---- iPhone's own screens (alerts), as the accessibility tree sees them ---- */
function elements() {
  const out = run('axe', ['describe-ui', '--udid', UDID]);
  let tree; try { tree = JSON.parse(out.slice(out.indexOf('['))); } catch (e) { return []; }
  const list = [];
  const walk = node => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const f = node.frame || {};
    list.push({ label: node.AXLabel || '', title: node.title || '', x: (f.x || 0) + (f.width || 0) / 2, y: (f.y || 0) + (f.height || 0) / 2, w: f.width || 0, h: f.height || 0 });
    walk(node.children);
  };
  walk(tree);
  return list;
}
async function tapAllow() {
  const el = await until(() => elements().find(e => /^Allow$/.test(e.label || e.title) && e.w > 0), 15000, 800);
  if (el) { run('axe', ['tap', '-x', String(Math.round(el.x)), '-y', String(Math.round(el.y)), '--udid', UDID]); return 'its button'; }
  // fallback: the right-hand button of the centred alert
  const root = elements().reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a), { w: 393, h: 852 });
  run('axe', ['tap', '-x', String(Math.round(root.w * 0.66)), '-y', String(Math.round(root.h / 2 + 62)), '--udid', UDID]);
  return 'its position on screen';
}

/* ---- the app's Documents folder, where the driver writes ---- */
let DOCS;
const docs = () => DOCS || (DOCS = path.join(run('xcrun', ['simctl', 'get_app_container', UDID, BUNDLE, 'data']).trim(), 'Documents'));
const status = () => { try { return JSON.parse(fs.readFileSync(path.join(docs(), 'ios-test.json'), 'utf8')); } catch (e) { return null; } };
const ack = id => { fs.mkdirSync(docs(), { recursive: true }); fs.writeFileSync(path.join(docs(), 'ios-test-ack.json'), JSON.stringify({ ack: id })); };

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

  step('Install and first start');
  // a copy of the app with the test driver added (the shipped app never has it)
  const APP = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wp-')), 'App.app');
  run('cp', ['-R', SRC, APP], { must: true });
  const idx = path.join(APP, 'public', 'index.html');
  fs.copyFileSync(path.join(__dirname, 'ios-driver.js'), path.join(APP, 'public', 'ios-driver.js'));
  fs.writeFileSync(idx, fs.readFileSync(idx, 'utf8').replace('</body>', '<script src="ios-driver.js"></script>\n</body>'));
  run('codesign', ['--force', '--deep', '--sign', '-', APP], { must: true });
  run('xcrun', ['simctl', 'install', UDID, APP], { must: true });
  check(true, 'app installs');
  launch();
  await sleep(4000);
  check(running(), 'app is running (no crash at start-up)');

  step('Inside the app');
  let seen = 0, last = Date.now(), restarts = 0, printed = 0;
  for (;;) {
    const s = status();
    if (s && s.seq !== seen) {
      seen = s.seq; last = Date.now();
      for (; printed < s.checks.length; printed++) { const c = s.checks[printed]; check(c.ok, c.what, c.extra); }
      if (s.want && s.wantId) {
        if (s.want.startsWith('shot:')) shot(s.want.slice(5));
        else if (s.want === 'allow') { await sleep(1200); shot('permission'); console.log('  tapped Allow by ' + await tapAllow()); await sleep(1000); }
        else if (s.want === 'restart') {
          restarts++;
          run('xcrun', ['simctl', 'terminate', UDID, BUNDLE]); await sleep(1500);
          ack(s.wantId); launch(); await sleep(3000);
          check(running(), 'app starts again');
          continue;
        }
        ack(s.wantId);
      }
      if (s.done) break;
    }
    if (Date.now() - last > 90000) { check(false, 'the in-app test keeps going', s ? { want: s.want, checks: s.checks.length, errors: s.errors } : 'no results file'); shot('stuck'); break; }
    await sleep(700);
  }
  const s = status() || {};
  check(restarts === 1, 'the app was restarted once during the test', restarts);
  check(!(s.errors || []).length, 'no JavaScript errors in the app', s.errors);

  step('Crashes');
  const crashes = run('bash', ['-c', 'ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i "^App" || true']).trim();
  check(!crashes, 'no crash reports', crashes);

  console.log(`\n${n - failed} of ${n} checks passed.`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); try { shot('error'); } catch (x) {} process.exit(1); });
