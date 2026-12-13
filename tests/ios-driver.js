/* Runs inside the iPhone app in the simulator, for tests/ios-sim-test.js only (never shipped).
   The simulator's tapping tool cannot see inside the app's web page, so this script works the
   page from the inside and writes what it finds to Documents/ios-test.json. The test outside
   reads that file, taps iPhone's own "Allow" prompt when asked, takes screenshots and restarts
   the app when asked. */
(function () {
  const FS = () => window.Capacitor && window.Capacitor.Plugins.Filesystem;
  const LN = () => window.Capacitor && window.Capacitor.Plugins.LocalNotifications;
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const shown = el => !!el && !el.hidden && el.getBoundingClientRect().height > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
  const store = JSON.parse(localStorage.getItem('__iosTest') || '{"checks":[],"seq":0}');
  const keep = () => localStorage.setItem('__iosTest', JSON.stringify(store));
  async function report(extra) {
    Object.assign(store, extra || {}); store.seq++; keep();
    try { await FS().writeFile({ path: 'ios-test.json', directory: 'DOCUMENTS', encoding: 'utf8', data: JSON.stringify(store) }); } catch (e) { console.log('driver could not write', e); }
  }
  async function check(ok, what, extra) { store.checks.push({ ok: !!ok, what, extra: ok ? undefined : extra }); await report(); return ok; }
  async function until(fn, ms, every = 300) { const end = Date.now() + ms; for (;;) { let v; try { v = await fn(); } catch (e) {} if (v) return v; if (Date.now() > end) return null; await sleep(every); } }
  async function ask(want, ms = 60000) {   // ask the test outside to do something, and wait until it is done
    const id = store.seq + 1;
    await report({ want, wantId: id });
    const r = await until(async () => { try { const f = await FS().readFile({ path: 'ios-test-ack.json', directory: 'DOCUMENTS', encoding: 'utf8' }); return JSON.parse(f.data).ack >= id; } catch (e) { return false; } }, ms, 500);
    await report({ want: null });
    return r;
  }
  const shot = name => ask('shot:' + name, 20000);
  const tap = el => { el.scrollIntoView({ block: 'center' }); el.click(); };
  const pendingCount = async () => ((await LN().getPending()).notifications || []).filter(n => n.id < 300000000).length;

  async function first() {
    await until(() => document.querySelector('#tabs button'), 15000);
    await sleep(1500);
    await check(window.Capacitor && window.Capacitor.isNativePlatform() && document.documentElement.classList.contains('ios'), 'runs as the iPhone app');
    await check(await until(() => $('welcome').classList.contains('open'), 8000), 'welcome screen shows');
    await check(/Good (morning|afternoon|evening)/.test($('greet').textContent), 'plan screen is behind it', $('greet').textContent);
    await check([...document.querySelectorAll('.android-only')].every(e => !shown(e)), 'no Android-only tips on iPhone');
    await shot('first-start');
    tap($('wAllow'));
    await sleep(1200);
    await check(await ask('allow', 90000), 'iPhone asks to allow notifications, and the test taps Allow');
    await check(await until(() => shown($('wStep3')), 15000), '"All set. Reminders are on."', { step1: shown($('wStep1')), step2: shown($('wStep2')) });
    await shot('all-set');
    tap($('wDone'));
    await check(await until(() => /Reminders on/.test($('remBtn').textContent), 8000), 'header shows "Reminders on"', $('remBtn').textContent);
    const n = await until(async () => { const c = await pendingCount(); return c >= 59 ? c : 0; }, 10000);
    await check(n === 59, 'all 59 weekly reminders are set with the iPhone', n || await pendingCount());
    const pend = (await LN().getPending()).notifications || [];
    await check(pend.length <= 64, 'within the iPhone limit of 64 waiting reminders', pend.length);
    // the app may be saving the reminders again just now (after the permission alert), so look for a few seconds
    let last = pend;
    const walk = await until(async () => { last = (await LN().getPending()).notifications || []; return last.find(x => /Morning walk/.test(x.title) && x.schedule && x.schedule.on && x.schedule.on.weekday === 2); }, 10000, 500);
    await check(!!walk && walk.schedule.on.hour === 6 && walk.schedule.on.minute === 30, 'Monday 6:30 am walk is set for Monday 06:30', walk ? walk.schedule : { count: last.length, walks: last.filter(x => /walk/i.test(x.title)).map(x => [x.title, x.schedule]).slice(0, 6), first: last.slice(0, 3).map(x => [x.title, x.schedule]) });
    await shot('plan');

    for (const [v, re] of [['ideas', /Ideas to add/], ['progress', /How the week is going/], ['settings', /Make the planner yours/]]) {
      tap(document.querySelector(`nav [data-view=${v}]`));
      await check(await until(() => shown($('v-' + v)) && re.test($('v-' + v).textContent), 5000), 'opens ' + v);
      await shot(v);
    }
    await check(await until(() => /59 reminders set/.test(document.body.textContent), 10000), 'Settings says "59 reminders set"');
    await check(/iPhone app/.test(document.body.textContent), 'Settings says this is the iPhone app');
    tap(document.querySelector('nav [data-view=plan]'));
    await sleep(600);
    store.ticked = document.querySelector('#slots .chk').dataset.id;
    tap(document.querySelector('#slots .chk'));
    await sleep(500);
    const ticked = document.querySelector(`#slots .chk[data-id="${store.ticked}"]`);
    await check(ticked && ticked.getAttribute('aria-pressed') === 'true', 'tick a task');
    await shot('ticked');
    store.phase = 'restarted'; keep();
    await ask('restart', 30000);
  }

  async function second() {
    store.want = null; keep();   // the restart that was asked for has happened
    await until(() => document.querySelector('#tabs button'), 15000);
    await sleep(2500);
    await check(!$('welcome').classList.contains('open'), 'welcome does not show again');
    const box = document.querySelector(`#slots .chk[data-id="${store.ticked}"]`);
    await check(box && box.getAttribute('aria-pressed') === 'true', 'the tick is still there after a restart', store.ticked);
    tap($('fab'));
    await sleep(600);
    $('fTitle').value = 'Water the balcony plants'; $('fTitle').dispatchEvent(new Event('input', { bubbles: true }));
    $('fTime').value = '18:30'; $('fTime').dispatchEvent(new Event('input', { bubbles: true })); $('fTime').dispatchEvent(new Event('change', { bubbles: true }));
    await shot('editor');
    tap($('mSave'));
    await check(await until(() => /Water the balcony plants/.test($('slots').textContent), 5000), 'new task appears in the plan');
    const c = await until(async () => { const k = await pendingCount(); return k > 59 ? k : 0; }, 8000);
    await check(c > 59 && c <= 60, 'the new task gets its reminder (still within the iPhone limit)', c || await pendingCount());
    await shot('task-added');
    await report({ done: true });
  }

  addEventListener('error', e => { store.errors = (store.errors || []).concat(String(e.message)).slice(-10); keep(); });
  window.addEventListener('load', () => (store.phase === 'restarted' ? second() : first()).catch(async e => { await check(false, 'driver ran to the end', String(e && e.stack || e)); await report({ done: true }); }));
})();
