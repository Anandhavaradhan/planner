/* Weekday Planner. Plain JS, no build step.
   Runs as a website (PWA) and inside the Android app (Capacitor). */
(() => {
'use strict';

/* ================= platform ================= */
const Cap = window.Capacitor;
const NATIVE = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const IOS = NATIVE && !!Cap.getPlatform && Cap.getPlatform() === 'ios';   // the iPhone / iPad app
/* Many Android phones stop apps in the background to save battery, which can make reminders late
   or silent. One setting fixes it; where it is depends on the make of phone. */
const BATTERY_TIPS = {
 samsung: ['Samsung', 'Open <b>Settings › Apps › Weekday Planner › Battery</b> and choose <b>Unrestricted</b>.'],
 oneplus: ['OnePlus', 'Open <b>Settings › Apps › App management › Weekday Planner › Battery usage</b>. Turn on <b>Allow background activity</b>, and <b>Allow auto launch</b> if you see it.'],
 oppo: ['Oppo', 'Open <b>Settings › Apps › App management › Weekday Planner › Battery usage</b>. Turn on <b>Allow background activity</b> and <b>Allow auto launch</b>.'],
 realme: ['Realme', 'Open <b>Settings › Apps › App management › Weekday Planner › Battery usage</b>. Turn on <b>Allow background activity</b> and <b>Allow auto launch</b>.'],
 xiaomi: ['Xiaomi, Redmi and POCO', 'Open <b>Settings › Apps › Manage apps › Weekday Planner</b>. Turn on <b>Autostart</b>, then tap <b>Battery saver</b> and choose <b>No restrictions</b>.'],
 vivo: ['Vivo and iQOO', 'Open <b>Settings › Battery › Background power consumption management</b>, find <b>Weekday Planner</b> and choose <b>Allow</b>. Also turn on <b>Autostart</b> for it under <b>Settings › Apps</b>, if you see it.'],
 huawei: ['Huawei and Honor', 'Open <b>Settings › Battery › App launch</b>, find <b>Weekday Planner</b>, switch it to <b>Manage manually</b> and turn on all three switches.'],
 other: ['this phone', 'Open <b>Settings › Apps › Weekday Planner › Battery</b> and choose <b>Unrestricted</b> (on some phones: <b>Don\'t optimise</b>).']
};
let BRAND = 'other';
const brandOf = m => { m = String(m || '').toLowerCase(); return /oneplus/.test(m) ? 'oneplus' : /samsung/.test(m) ? 'samsung' : /xiaomi|redmi|poco/.test(m) ? 'xiaomi' : /oppo/.test(m) ? 'oppo' : /realme/.test(m) ? 'realme' : /vivo|iqoo/.test(m) ? 'vivo' : /huawei|honor/.test(m) ? 'huawei' : 'other'; };
const tipHtml = () => { const [name, how] = BATTERY_TIPS[BRAND]; return `<b>So reminders always ring on ${BRAND === 'other' ? 'time' : 'a ' + name + ' phone'}:</b> ${how}`; };
const plugin = name => NATIVE && Cap.Plugins ? (Cap.Plugins[name] || null) : null;
const Device = plugin('Device');
const Updater = plugin('CapacitorUpdater');
// Live updates: tell the updater straight away that this version of the app started fine.
// (If a downloaded update ever fails to start, the app goes back to the version before it.)
if (Updater) Updater.notifyAppReady().catch(() => {});
const LN = plugin('LocalNotifications'), Prefs = plugin('Preferences'), Share = plugin('Share'), FS = plugin('Filesystem'), App = plugin('App');
const VERSION = window.APP_VERSION || 'dev';
const REPO = 'anandhavaradhan/planner';
const KEY = 'wkplan.v1';
const root = document.documentElement;
if (NATIVE) root.classList.add('native', IOS ? 'ios' : 'android');

/* ================= built-in data ================= */
const BASE_CATS = {
 home:{n:'Home upkeep',c:'#3f8fd2'},
 laundry:{n:'Laundry',c:'#8a63d2'},
 errand:{n:'Errands & shopping',c:'#d2833f'},
 bills:{n:'Bills & admin',c:'#c2410c'},
 family:{n:'Family & kids',c:'#d23f7a'},
 health:{n:'Health',c:'#0f8b8d'},
 me:{n:'Me time',c:'#b8860b'},
 plants:{n:'Plants & pets',c:'#4c9a2a'}
};
const ALL = [1,2,3,4,5];
const SAMPLE = [
 ['Morning walk or yoga, 20 min','06:30','health',ALL],
 ['Pack school bags and check diary','07:15','family',ALL],
 ['Laundry: wash and hang to dry','09:30','laundry',[1,4]],
 ['Bathroom cleaning','10:00','home',[2]],
 ['Vegetables, milk and groceries shopping','10:00','errand',[3]],
 ['Change bedsheets and pillow covers','10:00','home',[5]],
 ['Sweep and mop the house','10:30','home',[1,3,5]],
 ['Dust fans, shelves and windows','10:30','home',[4]],
 ['Water the plants','11:30','plants',ALL],
 ['Rest or short nap','13:30','health',ALL],
 ['Fold and iron clothes','14:30','laundry',[2,5]],
 ['Check bills: EB, phone recharge, gas booking','15:00','bills',[3]],
 ['Bank or post office errands','15:00','errand',[4]],
 ['Homework time with the kids','16:00','family',ALL],
 ['Call parents or a relative','17:30','family',[1,3,5]],
 ['Evening walk','18:00','health',[2,4]],
 ["Write tomorrow's shopping list",'19:30','errand',ALL],
 ["Lay out tomorrow's clothes and uniforms",'20:30','family',ALL],
 ['Phone away, read for 15 min','21:15','me',ALL],
 ['Plan next week, 10 min','16:30','me',[5]]
];
const IDEAS = {
 home:[['Sweep and mop the floors','10:30'],['Dusting: fans, shelves, TV','10:30'],['Bathroom and toilet cleaning','10:00'],['Wipe sink and counters','11:00'],['Clean out the fridge','11:00'],['Declutter one drawer or shelf','15:30'],['Clean windows and grills','10:00'],['Take out trash and recycling','08:30'],['Wash doormats and curtains','09:30']],
 laundry:[['Laundry: wash and dry','09:30'],['Fold and put clothes away','14:30'],['Ironing','15:00'],['Sort clothes to donate or mend','15:30'],['Give clothes to the tailor','11:00']],
 errand:[['Vegetables and groceries','10:00'],['Order water can or milk','08:00'],['Pharmacy refill','11:00'],['Bank or post office','15:00'],['Pick up tailoring or repairs','16:30'],['Write the shopping list','19:30']],
 bills:[['Pay electricity (EB) bill','15:00'],['Phone and DTH recharge','15:00'],['Book gas cylinder','15:00'],['School or tuition fees','15:00'],['Check bank messages and expenses','20:00'],['Renew insurance or documents','15:00']],
 family:[['Pack school bags and check diary','07:15'],['School drop or pick-up','15:30'],['Homework time with the kids','16:00'],['Call parents or relatives','17:30'],['Family walk or play time','18:00'],["Lay out tomorrow's clothes",'20:30'],['Limit screen time tonight','19:00']],
 health:[['Morning walk or yoga','06:30'],['Stretching, 10 min','07:00'],['Drink water check','11:00'],['Take vitamins or medicines','08:30'],['Afternoon rest','13:30'],['Book or follow up a doctor visit','11:30'],['Evening walk','18:00']],
 me:[['Read for 15 min','21:15'],['Hobby: stitching, drawing or music','15:30'],['Learn something online, 20 min','14:30'],['Prayer or meditation','06:00'],['Catch up with a friend','16:30'],['Plan next week','16:30'],['Journal: 3 good things today','21:30']],
 plants:[['Water the plants','11:30'],['Add compost or fertiliser','09:00'],['Feed pets','08:00'],['Walk the dog','18:30'],['Clean pet bowls and bedding','10:30']]
};
const GROUP_COLORS = ['#3f8fd2','#8a63d2','#d2833f','#c2410c','#d23f7a','#0f8b8d','#b8860b','#4c9a2a','#e04848','#2f9e6e','#7c5cff','#6b7280'];
const BANDS = [['#23305e','Indigo'],['#13294b','Navy'],['#0f4c63','Ocean'],['#1f4d3a','Forest'],['#4a2550','Plum'],['#5c1f2b','Maroon'],['#4a3324','Coffee'],['#2b2f36','Charcoal']];
const ACCENTS = [['#f5a524','Marigold'],['#ff7a59','Coral'],['#f06292','Rose'],['#a78bfa','Lilac'],['#38bdf8','Sky'],['#34d399','Mint'],['#a3c93a','Lime'],['#facc15','Sunshine']];

/* ================= settings ================= */
const DEF = {
 title:'Weekday Planner', name:'',
 theme:'system', band:'#23305e', accent:'#f5a524', size:'m', font:'rounded', density:'comfy',
 showArc:true, showNext:true, showTips:true, showCats:true, hideDone:false, celebrate:true,
 showIdeas:true, showProgress:true,
 weekend:false, clock:'12', aStart:'12:00', eStart:'17:00', parts:['Morning','Afternoon','Evening'],
 cats:{}, lead:0, snooze:10, chime:true,
 appOffered:false   // the "Get the app" pop-up was shown (kept with the account, so it shows once)
};
const copy = o => JSON.parse(JSON.stringify(o));
const isHex = v => /^#[0-9a-f]{6}$/i.test(v || '');
const isTime = v => /^\d{2}:\d{2}$/.test(v || '') && +v.slice(0,2) < 24 && +v.slice(3) < 60;
function cleanSettings(raw){
 const o = copy(DEF);
 if (!raw || typeof raw !== 'object') return o;
 for (const k of Object.keys(DEF)) {
  const v = raw[k]; if (v === undefined || v === null) continue;
  if (k === 'parts') { if (Array.isArray(v) && v.length === 3) o.parts = v.map((x,i) => typeof x === 'string' && x.trim() ? x.slice(0,24) : DEF.parts[i]); }
  else if (k === 'cats') {
   if (typeof v === 'object') for (const [ck, cv] of Object.entries(v)) {
    if (!cv || typeof cv !== 'object' || !/^[\w-]{1,40}$/.test(ck)) continue;
    const custom = !BASE_CATS[ck];
    const e = {};
    if (typeof cv.n === 'string' && cv.n.trim()) e.n = cv.n.slice(0,30);
    if (isHex(cv.c)) e.c = cv.c;
    if (custom) { if (!e.n) continue; e.c = e.c || GROUP_COLORS[0]; e.custom = true; }
    o.cats[ck] = e;
   }
  }
  else if (typeof v === typeof DEF[k]) o[k] = v;
 }
 if (!isHex(o.band)) o.band = DEF.band;
 if (!isHex(o.accent)) o.accent = DEF.accent;
 if (!isTime(o.aStart) || !isTime(o.eStart) || toMin(o.aStart) >= toMin(o.eStart)) { o.aStart = DEF.aStart; o.eStart = DEF.eStart; }
 o.title = o.title.slice(0,40); o.name = o.name.slice(0,30);
 return o;
}
let S = copy(DEF);

/* ================= plan data ================= */
let uid = 0; const nid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + (uid++).toString(36);
const sample = () => ({v:1, updated:0, tasks:SAMPLE.map(([title,time,cat,days]) => ({id:nid(), title, time, cat, days:[...days], remind:true})), done:{}});
let state = sample();
let fired = {};

/* ================= helpers ================= */
const $ = s => document.getElementById(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2,'0');
const ymd = d => d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
function toMin(t){ const [h,m] = String(t).split(':').map(Number); return h*60+m; }
const fromMin = m => pad(Math.floor(m/60)%24)+':'+pad(m%60);
function fmtParts(t){ const [h,m] = t.split(':').map(Number); if (S.clock === '24') return [pad(h)+':'+pad(m), '']; return [(h%12||12)+':'+pad(m), h<12?'am':'pm']; }
const fmt = t => fmtParts(t).join(' ').trim();
function fmtH(t){ const [h,m] = t.split(':').map(Number); if (S.clock === '24' || m) return fmt(t); return (h%12||12)+' '+(h<12?'am':'pm'); }
const now = () => new Date();
const hexRgb = h => [1,3,5].map(i => parseInt(h.slice(i,i+2),16));
const mix = (a, b, t) => { const x = hexRgb(a), y = hexRgb(b); return '#'+x.map((v,i) => pad(Math.round(v+(y[i]-v)*t).toString(16))).join(''); };
const lum = h => { const [r,g,b] = hexRgb(h).map(v => { v /= 255; return v <= .03928 ? v/12.92 : Math.pow((v+.055)/1.055, 2.4); }); return .2126*r+.7152*g+.0722*b; };

/* ================= days ================= */
const DN = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], DF = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const visDays = () => S.weekend ? [1,2,3,4,5,6,7] : [1,2,3,4,5];
const dayNumOf = d => d.getDay() === 0 ? 7 : d.getDay();
function todayNum(){ const n = dayNumOf(now()); return visDays().includes(n) ? n : 0; }
function calMonday(weeksBack){ const d = now(); d.setHours(0,0,0,0); d.setDate(d.getDate()-(dayNumOf(d)-1)-7*(weeksBack||0)); return d; }
function weekMonday(){ const d = calMonday(0); if (!todayNum()) d.setDate(d.getDate()+7); return d; }   // weekend with Sat/Sun hidden: show next week
function dateFor(day){ const d = weekMonday(); d.setDate(d.getDate()+day-1); return d; }
let sel = todayNum() || 1;

/* ================= groups and parts of the day ================= */
function cats(){
 const o = {};
 for (const [k,v] of Object.entries(BASE_CATS)) o[k] = {n:v.n, c:v.c, ...(S.cats[k]||{})};
 for (const [k,v] of Object.entries(S.cats)) if (!BASE_CATS[k] && v.custom) o[k] = {n:v.n, c:v.c, custom:true};
 return o;
}
const catOf = t => cats()[t.cat] || cats().home;
function parts(){
 return [
  {n:S.parts[0], r:'until '+fmtH(S.aStart), c:'var(--m)', tip:'Heavy jobs first, while energy is high.', add:'09:30'},
  {n:S.parts[1], r:fmtH(S.aStart)+' – '+fmtH(S.eStart), c:'var(--a)', tip:'Rest first, then lighter work.', add:fromMin(Math.min(toMin(S.aStart)+150, toMin(S.eStart)-30))},
  {n:S.parts[2], r:'after '+fmtH(S.eStart), c:'var(--e)', tip:'Family time and getting tomorrow ready.', add:fromMin(Math.min(toMin(S.eStart)+90, 1410))}
 ];
}
const slotOf = t => { const m = toMin(t); return m < toMin(S.aStart) ? 0 : m < toMin(S.eStart) ? 1 : 2; };

/* ================= tasks ================= */
const byTime = (a,b) => toMin(a.time)-toMin(b.time);
function tasksFor(day){ return state.tasks.filter(t => t.days.includes(day)).sort(byTime); }
function doneList(date){ return state.done[ymd(date)] || []; }
function isDone(id, day){ return doneList(dateFor(day)).includes(id); }
function setDoneKey(id, k, v){ let a = (state.done[k]||[]).filter(x => x !== id); if (v) a.push(id); state.done[k] = a; save(); }
function setDone(id, day, v){ setDoneKey(id, ymd(dateFor(day)), v); }

/* ================= storage: localStorage on the web, Capacitor Preferences in the app ================= */
function cleanState(raw){
 if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) return null;
 const seen = new Set(), C = cats();
 const tasks = raw.tasks.filter(t => t && typeof t.title === 'string' && t.title.trim()).map(t => {
  const id = typeof t.id === 'string' && t.id && !seen.has(t.id) ? t.id : nid(); seen.add(id);
  const days = [...new Set((Array.isArray(t.days)?t.days:[]).map(Number).filter(n => n>=1 && n<=7))].sort();
  return {id, title:t.title.trim().slice(0,80), time:isTime(t.time)?t.time:'10:00', cat:C[t.cat]?t.cat:'home', days:days.length?days:[1], remind:t.remind!==false};
 });
 const done = {};
 if (raw.done && typeof raw.done === 'object') for (const [k,v] of Object.entries(raw.done)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v)) done[k] = v.filter(x => typeof x === 'string');
 return {v:1, updated:Number(raw.updated)||0, tasks, done};
}
const readLocal = k => { try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } };
const writeLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} };
async function readPref(k){ if (!Prefs) return null; try { const r = await Prefs.get({key:k}); return r && r.value ? JSON.parse(r.value) : null; } catch(e){ return null; } }
function writePref(k, v){ if (Prefs) Prefs.set({key:k, value:JSON.stringify(v)}).catch(()=>{}); }
async function load(){
 S = cleanSettings((await readPref(KEY+'.settings')) || readLocal(KEY+'.settings'));
 state = cleanState((await readPref(KEY)) || readLocal(KEY)) || sample();
 fired = readLocal(KEY+'.fired') || {};
}
function persist(){ writeLocal(KEY, state); writePref(KEY, state); }
// Every change gets a number higher than any version seen so far (here or in the account), so a phone whose clock is behind still wins with newer edits.
function touch(){ localRev = Math.max(Date.now(), localRev + 1, seenRev + 1); writeLocal(KEY+'.rev', localRev); pushSoon(); }
function save(){
 state.updated = Date.now(); touch();
 const keys = Object.keys(state.done).sort(); while (keys.length > 28) delete state.done[keys.shift()];
 persist();
 $('sampleNote').hidden = true;
}
function saveSettings(){ writeLocal(KEY+'.settings', S); writePref(KEY+'.settings', S); }
const saveFired = () => writeLocal(KEY+'.fired', fired);
const ui = readLocal(KEY+'.ui') || {};
let localRev = readLocal(KEY+'.rev') || 0, seenRev = 0;   // seenRev: newest version seen in the account
const saveUi = () => writeLocal(KEY+'.ui', ui);

/* ================= look ================= */
const mq = matchMedia('(prefers-color-scheme: dark)');
function applySettings(){
 const dark = S.theme === 'dark' || (S.theme !== 'light' && mq.matches);
 root.setAttribute('data-theme', dark ? 'dark' : 'light');
 const band = dark ? mix(S.band, '#04060d', .42) : S.band;
 const set = (k, v) => root.style.setProperty(k, v);
 set('--band', band);
 set('--tabSel', dark ? mix(S.band, '#ffffff', .16) : S.band);
 set('--acc', S.accent);
 set('--accInk', lum(S.accent) > .4 ? '#1d2340' : '#ffffff');
 set('--z', {s:.9, m:1, l:1.12, xl:1.25}[S.size] || 1);
 root.dataset.font = S.font; root.dataset.density = S.density;
 const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = band;
 document.title = S.title || 'Weekday Planner';
 $('appTitle').textContent = S.title || 'Weekday Planner';
 document.querySelector('[data-view=ideas]').hidden = !S.showIdeas;
 document.querySelector('[data-view=progress]').hidden = !S.showProgress;
}
mq.addEventListener && mq.addEventListener('change', () => { applySettings(); renderView(); });

/* ================= views ================= */
let view = 'plan';
function go(v){
 if ((v === 'ideas' && !S.showIdeas) || (v === 'progress' && !S.showProgress)) v = 'plan';
 view = v;
 document.querySelectorAll('.view').forEach(x => x.hidden = x.id !== 'v-'+v);
 document.querySelectorAll('.rail button').forEach(b => b.dataset.view === v ? b.setAttribute('aria-current','page') : b.removeAttribute('aria-current'));
 window.scrollTo(0,0);
 renderView();
}
function renderView(){ if (view === 'plan') renderPlan(); else if (view === 'ideas') renderIdeas(); else if (view === 'progress') renderProgress(); else renderSettings(); }
$('nav').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) go(b.dataset.view); });

/* ================= plan ================= */
const tick = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const bell = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" role="img" aria-label="Reminder on"><path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 21h4"/></svg>';
const peek = {};
function greeting(){ const h = now().getHours(); return (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (firstName() ? ', '+firstName() : ''); }
function firstName(){ return S.name || (user && user.displayName ? user.displayName.split(' ')[0] : ''); }
function taskHtml(t, d){
 const c = catOf(t), [tm, ap] = fmtParts(t.time);
 return `<li class="task${d?' done':''}" style="--cc:${c.c}"><button type="button" class="tb" data-act="edit" data-id="${t.id}"><span class="tt"><b>${tm}</b>${ap?`<small>${ap}</small>`:''}</span><span class="tx"><b>${esc(t.title)}</b><span>${S.showCats?`<i>${esc(c.n)}</i>`:''}${t.remind?bell:''}</span></span></button><button type="button" class="chk" data-act="toggle" data-id="${t.id}" aria-pressed="${d}" aria-label="${esc(t.title)}: ${d?'done, tap to undo':'mark done'}">${tick}</button></li>`;
}
function renderPlan(){
 if (!visDays().includes(sel)) sel = todayNum() || 1;
 const tn = todayNum();
 $('greet').textContent = greeting();
 $('dateLine').textContent = now().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long'}) + (tn ? '' : ' · Showing next week');
 $('tabs').innerHTML = visDays().map(n => {
  const dt = dateFor(n), list = tasksFor(n), dn = list.filter(t => isDone(t.id, n)).length;
  return `<button type="button" role="tab" data-day="${n}" aria-selected="${n===sel}" class="${n===tn?'today':''}" aria-label="${DF[n-1]} ${dt.getDate()}${n===tn?', today':''}, ${dn} of ${list.length} done"><b>${DN[n-1]}</b><small>${dt.getDate()} ${dt.toLocaleDateString('en-IN',{month:'short'})}</small><span class="mini"><i style="width:${list.length?dn/list.length*100:0}%"></i></span></button>`;
 }).join('');
 const list = tasksFor(sel);
 $('slots').innerHTML = parts().map((s, si) => {
  const items = list.filter(t => slotOf(t.time) === si);
  const doneN = items.filter(t => isDone(t.id, sel)).length;
  let shown = items, hiddenN = 0;
  if (S.hideDone && !peek[si]) { shown = items.filter(t => !isDone(t.id, sel)); hiddenN = items.length - shown.length; }
  const body = shown.length ? shown.map(t => taskHtml(t, isDone(t.id, sel))).join('') : `<li class="empty">${items.length ? 'All done here. Well done!' : 'Nothing planned. Enjoy the free time.'}</li>`;
  return `<section class="part" style="--c:${s.c}"><div class="phead"><h2>${esc(s.n)}</h2><span>${s.r}</span>${items.length?`<span class="cnt">${doneN}/${items.length}</span>`:''}</div>${S.showTips?`<p class="tip">${s.tip}</p>`:''}<ul>${body}</ul>${hiddenN||(S.hideDone&&peek[si]&&doneN)?`<button type="button" class="peek" data-act="peek" data-slot="${si}">${peek[si]?'Hide finished tasks':`Show ${hiddenN} finished`}</button>`:''}<button type="button" class="padd" data-act="add" data-slot="${si}">+ Add to ${esc(s.n.toLowerCase())}</button></section>`;
 }).join('');
 $('shareDay').textContent = sel === tn ? "today's" : DF[sel-1]+"'s";
 $('arc').toggleAttribute('hidden', !S.showArc);   // an <svg> has no .hidden property
 $('signCard').hidden = !(ACCOUNTS && fb && !user && !ui.hideSignCard);
 stats(); drawArc();
}
function nextTask(){
 const list = tasksFor(sel).filter(t => !isDone(t.id, sel));
 if (sel !== todayNum()) return list[0] ? {t:list[0], label:'First on '+DF[sel-1]} : null;
 const nm = now().getHours()*60 + now().getMinutes();
 const up = list.find(t => toMin(t.time) >= nm - 30);
 if (up) return {t:up, label: toMin(up.time) <= nm ? 'Now' : 'Up next'};
 return list.length ? {t:list[list.length-1], label:'Still to do'} : null;
}
let nextId = null;
function stats(){
 const list = tasksFor(sel), done = list.filter(t => isDone(t.id, sel)).length;
 $('stDone').textContent = done + '/' + list.length;
 $('stDoneT').textContent = sel === todayNum() ? 'done today' : 'done on '+DN[sel-1];
 $('ringArc').style.strokeDashoffset = 113.1 * (1 - (list.length ? done/list.length : 0));
 const nx = nextTask();
 $('nextCard').hidden = !S.showNext;
 nextId = nx ? nx.t.id : null;
 $('nxWhen').textContent = nx ? nx.label + ' · ' + fmt(nx.t.time) : (list.length ? 'All done' : 'Free day');
 $('nxTitle').textContent = nx ? nx.t.title : (list.length ? 'Everything is ticked off. Well done!' : 'Nothing planned');
 $('nxDone').hidden = !nx;
}
$('signCardBtn').onclick = () => signIn();
$('signCardX').onclick = () => { ui.hideSignCard = true; saveUi(); $('signCard').hidden = true; };
$('nxDone').onclick = () => { if (nextId) toggle(nextId, true); };
const arc = $('arc');
function drawArc(){
 if (!S.showArc || view !== 'plan') return;
 const W = arc.clientWidth || 600, H = 120, L = 20, R = W-20, B = H-22, top = 22;
 const pos = m => { const f = Math.min(1, Math.max(0, (m-360)/960)); return [L+(R-L)*f, B-(B-top)*Math.sin(Math.PI*f)]; };
 let p = ''; for (let i = 0; i <= 60; i++) { const [x,y] = pos(360+960*i/60); p += (i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1); }
 const dim = 'rgba(255,255,255,.28)', lab = 'rgba(255,255,255,.7)';
 const marks = [[360,'6 am','06:00'],[720,'noon','12:00'],[1020,'5 pm','17:00'],[1320,'10 pm','22:00']].map(([m,l,t]) => { const x = L+(R-L)*(m-360)/960; return `<text x="${x}" y="${H-4}" fill="${lab}" font-size="12" font-weight="700" font-family="inherit" text-anchor="${m===360?'start':m===1320?'end':'middle'}">${S.clock==='24'?t:l}</text>`; }).join('');
 const bandFill = getComputedStyle(root).getPropertyValue('--band').trim() || '#23305e';
 const dots = tasksFor(sel).map(t => { const [x,y] = pos(toMin(t.time)), c = catOf(t).c, d = isDone(t.id, sel); return `<circle cx="${x}" cy="${y}" r="6.5" fill="${d?c:bandFill}" stroke="${c}" stroke-width="3"><title>${esc(fmt(t.time)+' '+t.title)}</title></circle>`; }).join('');
 let sun = '';
 if (sel === todayNum()) { const nm = now().getHours()*60+now().getMinutes(); if (nm >= 360 && nm <= 1320) { const [x,y] = pos(nm); sun = `<circle cx="${x}" cy="${y}" r="16" fill="none" stroke="${S.accent}" stroke-width="3" opacity=".45"/><circle cx="${x}" cy="${y}" r="10" fill="${S.accent}"/>`; } }
 arc.setAttribute('viewBox', `0 0 ${W} ${H}`);
 arc.innerHTML = `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="${dim}"/><path d="${p}" fill="none" stroke="${dim}" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>${marks}${dots}${sun}`;
}
if ('ResizeObserver' in window) new ResizeObserver(drawArc).observe(arc); else addEventListener('resize', drawArc);

function toggle(id, v){
 const was = isDone(id, sel);
 if (v === undefined) v = !was;
 setDone(id, sel, v); renderPlan();
 if (v && sel === todayNum()) {
  clearDelivered(id);
  const list = tasksFor(sel);
  if (S.celebrate && list.length && list.every(t => isDone(t.id, sel))) toast('Everything done for today. Wonderful!', {ms:6000});
 }
}

/* ================= ideas ================= */
let ideaCat = 'all';   // start with every idea; the group buttons narrow it down
function renderIdeas(){
 const C = cats(), keys = ideaCat === 'all' || !IDEAS[ideaCat] ? Object.keys(IDEAS) : [ideaCat];
 $('ideaDay').textContent = DF[sel-1];
 $('cats').innerHTML = `<button type="button" data-cat="all" class="all" aria-pressed="${!IDEAS[ideaCat]}">All ideas</button>` +
  Object.keys(IDEAS).map(k => `<button type="button" data-cat="${k}" style="--cc:${C[k].c}" aria-pressed="${k===ideaCat}">${esc(C[k].n)}</button>`).join('');
 const have = new Set(state.tasks.map(t => t.title.toLowerCase()));
 const item = (k, [t,tm], i) => `<li style="--cc:${C[k].c}"><div><b>${esc(t)}</b><span>Suggested ${fmt(tm)}${have.has(t.toLowerCase())?' · already in your plan':''}</span></div><button type="button" data-act="idea" data-ik="${k}" data-i="${i}" aria-label="Add ${esc(t)}">Add</button></li>`;
 $('ilist').innerHTML = keys.map(k => (keys.length > 1 ? `<li class="ihead" style="--cc:${C[k].c}"><h3>${esc(C[k].n)}</h3></li>` : '') + IDEAS[k].map((x, i) => item(k, x, i)).join('')).join('');
 $('getApp').hidden = NATIVE || STANDALONE;
}

/* ================= progress ================= */
let progWeek = 0;
function renderProgress(){
 const C = cats(), days = visDays(), mon = calMonday(progWeek), tdy = ymd(now());
 const rows = days.map(n => {
  const d = new Date(mon); d.setDate(d.getDate()+n-1);
  const planned = tasksFor(n), dl = doneList(d);
  const done = planned.filter(t => dl.includes(t.id));
  return {n, d, planned, done, future: ymd(d) > tdy, today: ymd(d) === tdy};
 });
 const past = rows.filter(r => !r.future);
 const P = past.reduce((a,r) => a+r.planned.length, 0), D = past.reduce((a,r) => a+r.done.length, 0);
 const pct = P ? Math.round(D/P*100) : 0;
 const best = past.filter(r => r.planned.length).sort((a,b) => b.done.length/b.planned.length - a.done.length/a.planned.length || b.done.length - a.done.length)[0];
 const full = past.filter(r => r.planned.length && r.done.length === r.planned.length).length;
 const max = Math.max(1, ...rows.map(r => r.planned.length));
 const bars = rows.map(r => {
  const h = r.planned.length/max*100, f = r.planned.length ? r.done.length/r.planned.length*100 : 0;
  return `<div class="bcol${r.today?' today':''}" title="${DF[r.n-1]}: ${r.done.length} of ${r.planned.length} done"><span class="bnum">${r.future?'–':r.done.length+'/'+r.planned.length}</span><div class="btrack" style="height:${Math.max(h,3)}%"><div class="bfill" style="height:${r.future?0:f}%"></div></div><span class="bday">${DN[r.n-1]}</span></div>`;
 }).join('');
 const g = {};
 for (const r of past) for (const t of r.planned) { const k = C[t.cat] ? t.cat : 'home'; g[k] = g[k] || {p:0, d:0}; g[k].p++; if (r.done.includes(t)) g[k].d++; }
 const groups = Object.entries(g).sort((a,b) => b[1].p - a[1].p).map(([k,v]) => `<div style="--cc:${C[k].c}"><div class="gl"><span>${esc(C[k].n)}</span><span>${v.d} of ${v.p}</span></div><div class="gbar" role="img" aria-label="${esc(C[k].n)}: ${v.d} of ${v.p} done"><i style="width:${v.d/v.p*100}%"></i></div></div>`).join('');
 const range = mon.toLocaleDateString('en-IN',{day:'numeric',month:'short'}) + ' – ' + new Date(mon.getTime()+(days.length-1)*864e5).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
 $('prog').innerHTML = `
  <div class="ptop"><div class="seg" role="group" aria-label="Which week">
   <button type="button" data-pw="0" aria-pressed="${progWeek===0}">This week</button>
   <button type="button" data-pw="1" aria-pressed="${progWeek===1}">Last week</button>
   <button type="button" data-pw="2" aria-pressed="${progWeek===2}">2 weeks ago</button></div></div>
  <div class="tiles">
   <div class="tile"><small>Tasks done</small><b>${D}</b><span>of ${P} so far</span></div>
   <div class="tile"><small>Done rate</small><b>${pct}%</b><span>${pct>=80?'Excellent week':pct>=50?'Good going':P?'Every tick counts':'Nothing yet'}</span></div>
   <div class="tile"><small>Days fully done</small><b>${full}</b><span>${best&&best.done.length?'Best day: '+DF[best.n-1]:'Tick off a few tasks to see this'}</span></div>
  </div>
  <div class="card"><h3>Each day <small style="color:var(--muted);font-weight:700;font-size:14px">· ${range}</small></h3><div class="bars">${bars}</div>
   <div class="legend"><span><i style="background:var(--acc)"></i>Done</span><span><i style="background:var(--soft);box-shadow:inset 0 0 0 1px var(--line)"></i>Planned</span></div></div>
  ${groups ? `<div class="card"><h3>By group</h3><div class="grows">${groups}</div></div>` : ''}`;
}
$('prog').addEventListener('click', e => { const b = e.target.closest('[data-pw]'); if (b) { progWeek = +b.dataset.pw; renderProgress(); } });

/* ================= settings ================= */
const seg = (key, opts, label) => `<div class="seg" role="group"${label?` aria-label="${label}"`:''}>${opts.map(([v,l]) => `<button type="button" data-set="${key}" data-val="${v}" aria-pressed="${String(S[key])===String(v)}">${l}</button>`).join('')}</div>`;
const tog = (key, b, sm) => `<button type="button" class="tg" role="switch" data-tog="${key}" aria-checked="${!!S[key]}"><span><b>${b}</b>${sm?`<small>${sm}</small>`:''}</span><i></i></button>`;
const sws = (key, list) => `<div class="sws">${list.map(([c,n]) => `<button type="button" class="sw" style="--s:${c}" data-set="${key}" data-val="${c}" aria-pressed="${S[key].toLowerCase()===c}" aria-label="${n}" title="${n}"></button>`).join('')}</div>`;
let palOpen = null;
function renderSettings(){
 const C = cats();
 const groups = Object.entries(C).map(([k,c]) => `<div class="grow"><button type="button" class="dot" style="--s:${c.c}" data-catc="${k}" aria-label="Change colour of ${esc(c.n)}"></button><input type="text" data-catname="${k}" value="${esc(c.n)}" maxlength="30" aria-label="Group name">${c.custom?`<button type="button" class="x" data-catdel="${k}" aria-label="Delete ${esc(c.n)}">×</button>`:''}</div>${palOpen===k?`<div class="pal">${GROUP_COLORS.map(g => `<button type="button" class="sw" style="--s:${g}" data-catpick="${k}" data-val="${g}" aria-pressed="${c.c.toLowerCase()===g}" aria-label="Colour ${g}"></button>`).join('')}</div>`:''}`).join('');
 $('setBody').innerHTML = `
${accountHtml()}
 <div class="sec"><h4>Make it yours</h4>
  <label class="fl" for="sTitle">Planner name</label><input type="text" id="sTitle" data-text="title" value="${esc(S.title)}" maxlength="40" placeholder="Weekday Planner">
  <label class="fl" for="sName">Your name <small>for the greeting</small></label><input type="text" id="sName" data-text="name" value="${esc(S.name)}" maxlength="30" placeholder="${esc(firstName() || 'Your first name')}">
  <p class="prev">Preview: <b>${esc(greeting())}</b></p>
 </div>

 <div class="sec"><h4>Look</h4>
  <span class="fl">Theme</span>${seg('theme',[['system','Automatic'],['light','Light'],['dark','Dark']],'Theme')}
  <span class="fl">Header colour</span>${sws('band', BANDS)}
  <span class="fl">Accent colour <small>buttons and highlights</small></span>${sws('accent', ACCENTS)}
  <span class="fl">Text size</span>${seg('size',[['s','Small'],['m','Normal'],['l','Large'],['xl','Extra large']],'Text size')}
  <span class="fl">Font</span>${seg('font',[['rounded','Rounded'],['simple','Simple'],['classic','Classic']],'Font')}
  <span class="fl">Spacing</span>${seg('density',[['comfy','Roomy'],['compact','Compact']],'Spacing')}
 </div>

 <div class="sec"><h4>Plan screen</h4>
  ${tog('showArc','Sun timeline','The arc showing your day from 6 am to 10 pm')}
  ${tog('showNext','Up next card','Your next task, with a quick Done button')}
  ${tog('showTips','Tips','A short tip under each part of the day')}
  ${tog('showCats','Group names','Show the group under each task')}
  ${tog('hideDone','Hide finished tasks','Ticked tasks tuck away until you ask to see them')}
  ${tog('celebrate','Cheer me on','A happy message when the whole day is done')}
 </div>

 <div class="sec"><h4>Screens</h4>
  ${tog('showIdeas','Ideas','A library of tasks to add')}
  ${tog('showProgress','Progress','Weekly chart of what you got done')}
 </div>

 <div class="sec"><h4>Days and times</h4>
  ${tog('weekend','Include Saturday and Sunday','Plan all seven days of the week')}
  <span class="fl">Clock</span>${seg('clock',[['12','12-hour (1:30 pm)'],['24','24-hour (13:30)']],'Clock')}
  <span class="fl">Names for the parts of the day</span>
  <div class="cols3">${S.parts.map((p,i) => `<input type="text" data-part="${i}" value="${esc(p)}" maxlength="24" aria-label="Part ${i+1} name">`).join('')}</div>
  <div class="cols2">
   <div><label class="fl" for="sA">${esc(S.parts[1])} starts at</label><input type="time" id="sA" data-time="aStart" value="${S.aStart}"></div>
   <div><label class="fl" for="sE">${esc(S.parts[2])} starts at</label><input type="time" id="sE" data-time="eStart" value="${S.eStart}"></div>
  </div>
 </div>

 <div class="sec"><h4>Groups</h4>
  <p class="prev">Tap a colour dot to change it. Rename any group.</p>
  ${groups}
  <button type="button" class="addg" id="addCat">+ Add a group</button>
 </div>

 <div class="sec"><h4>Reminders</h4>
  ${NATIVE ? `<button type="button" class="sbtn" id="remSetBtn"><div><b>Reminder permission</b><span id="remSetNote">Checking…</span></div></button>` + (IOS ? '' : `<p class="prev btip" id="battTip">${tipHtml()}</p>`) : `<p class="prev">On the website, reminders ring only while the page is open. ${/Android/i.test(navigator.userAgent)?'The Android app rings even when closed.':''}</p>`}
  <span class="fl">Remind me <small>how early</small></span>${seg('lead',[[0,'On time'],[5,'5 min'],[10,'10 min'],[15,'15 min']],'Remind me how early')}
  <span class="fl">Snooze for</span>${seg('snooze',[[5,'5 min'],[10,'10 min'],[15,'15 min'],[30,'30 min']],'Snooze for')}
  ${NATIVE ? '' : tog('chime','Chime sound','Play a soft chime with each reminder')}
 </div>

 <div class="sec"><h4>Backup and sharing</h4>
  ${NATIVE || STANDALONE ? '' : `<button type="button" class="sbtn" id="getAppBtn"><div><b>Get the app</b><span>${ANDROID_WEB ? 'Install the Android app, so reminders ring even when the screen is off.' : 'Put the planner on your home screen, like an app.'}</span></div></button>`}
  <button type="button" class="sbtn" id="expBtn"><div><b>Save a backup</b><span>A small file with your tasks and settings. Keep it safe, or send it to another phone or a relative.</span></div></button>
  <button type="button" class="sbtn" id="impBtn"><div><b>Load a backup</b><span>Replace this plan with one from a backup file.</span></div></button>
 </div>

 <div class="sec"><h4>Start over</h4>
  <button type="button" class="sbtn" id="resetLook"><div><b>Reset look and settings</b><span>Back to the original colours and options. Your tasks stay.</span></div></button>
  <button type="button" class="sbtn warn" id="resetBtn"><div><b>Start again with the sample plan</b><span>Removes your own tasks. Save a backup first if unsure.</span></div></button>
 </div>
 <p class="sver">${esc(S.title||'Weekday Planner')} ${esc(VERSION)} · ${NATIVE?(IOS?'iPhone app':'Android app'):'website'} · <a href="https://github.com/${REPO}" rel="noopener">About</a></p>`;
 if (NATIVE) remStatus().then(async s => {
  let txt = s.text;
  if (s.ok) { try { await reschedQ; const c = ((await LN.getPending()).notifications || []).filter(n => n.id < SNOOZE_BASE).length; txt += ' ' + c + ' reminder' + (c === 1 ? '' : 's') + ' set.'; } catch(e){} }
  const el = $('remSetNote'); if (el) el.textContent = txt;
 });
}
let remTimer;
function commit(rerender){
 saveSettings(); touch(); applySettings();
 if (rerender !== false) { const y = window.scrollY; renderSettings(); window.scrollTo(0, y); }
 clearTimeout(remTimer); remTimer = setTimeout(resched, 1500);
}
const sb = $('setBody');
sb.addEventListener('click', async e => {
 const b = e.target.closest('button'); if (!b) return;
 if (b.dataset.set) { const k = b.dataset.set; S[k] = typeof DEF[k] === 'number' ? +b.dataset.val : b.dataset.val; commit(); }
 else if (b.dataset.tog) { S[b.dataset.tog] = !S[b.dataset.tog]; if (b.dataset.tog === 'weekend') sel = todayNum() || 1; commit(); }
 else if (b.dataset.catc) { palOpen = palOpen === b.dataset.catc ? null : b.dataset.catc; commit(); }
 else if (b.dataset.catpick) { const k = b.dataset.catpick; S.cats[k] = {...(S.cats[k]||{}), c:b.dataset.val}; palOpen = null; commit(); }
 else if (b.dataset.catdel) {
  const k = b.dataset.catdel, n = state.tasks.filter(t => t.cat === k).length;
  if (!confirm(`Delete the group "${cats()[k].n}"?` + (n ? ` Its ${n} task${n>1?'s':''} will move to ${cats().home.n}.` : ''))) return;
  state.tasks.forEach(t => { if (t.cat === k) t.cat = 'home'; }); delete S.cats[k]; save(); commit();
 }
 else if (b.id === 'addCat') {
  const k = 'u' + nid(), used = Object.values(cats()).map(c => c.c);
  S.cats[k] = {n:'New group', c:GROUP_COLORS.find(c => !used.includes(c)) || GROUP_COLORS[0], custom:true};
  commit(); const inp = sb.querySelector(`[data-catname="${k}"]`); if (inp) { inp.focus(); inp.select(); }
 }
 else if (b.id === 'remSetBtn') reminderFlow();
 else if (b.id === 'signInBtn') signIn();
 else if (b.id === 'signOutBtn') signOutNow();
 else if (b.id === 'expBtn') exportBackup();
 else if (b.id === 'getAppBtn') openInstall();
 else if (b.id === 'impBtn') { $('impFile').value = ''; $('impFile').click(); }
 else if (b.id === 'resetLook') { if (confirm('Reset the look and settings? Your tasks stay.')) { const keepCats = S.cats; S = copy(DEF); S.cats = Object.fromEntries(Object.entries(keepCats).filter(([,v]) => v.custom)); commit(); toast('Settings reset'); } }
 else if (b.id === 'resetBtn') { if (confirm('Start again with the sample plan? Your own tasks will be removed.')) { state = sample(); persist(); resched(); $('sampleNote').hidden = false; toast('Sample plan restored'); go('plan'); } }
});
sb.addEventListener('input', e => {
 const el = e.target;
 if (el.dataset.text) { S[el.dataset.text] = el.value.slice(0, 40); commit(false); const pv = sb.querySelector('.prev b'); if (pv) pv.textContent = greeting(); }
 else if (el.dataset.part) { S.parts[+el.dataset.part] = el.value.trim() || DEF.parts[+el.dataset.part]; commit(false); }
 else if (el.dataset.catname) { const v = el.value.trim(); if (v) { S.cats[el.dataset.catname] = {...(S.cats[el.dataset.catname]||{}), n:v.slice(0,30)}; commit(false); } }
});
sb.addEventListener('change', e => {
 const el = e.target;
 if (el.dataset.time) {
  const next = {...S, [el.dataset.time]: el.value};
  if (!isTime(el.value) || toMin(next.aStart) >= toMin(next.eStart)) { toast(`${S.parts[2]} must start after ${S.parts[1].toLowerCase()}.`); el.value = S[el.dataset.time]; return; }
  S[el.dataset.time] = el.value; commit();
 } else if (el.dataset.part || el.dataset.catname) commit();
});

/* ================= sheets ================= */
const openSheet = id => $(id).classList.add('open');
const closeSheet = id => $(id).classList.remove('open');
const openSheets = () => [...document.querySelectorAll('.modal.open')];
document.querySelectorAll('.modal').forEach(m => m.addEventListener('click', e => { if (e.target === m && m.id !== 'welcome') closeSheet(m.id); }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') openSheets().forEach(m => m.id !== 'welcome' && closeSheet(m.id)); });

/* ================= editor ================= */
let editing = null, fDays = [], fCat = 'home', fRem = true;
function drawEditor(){
 const C = cats();
 $('fCats').innerHTML = Object.entries(C).map(([k,c]) => `<button type="button" data-fc="${k}" style="--cc:${c.c}" aria-pressed="${k===fCat}">${esc(c.n)}</button>`).join('');
 $('fDays').innerHTML = visDays().map(n => `<button type="button" data-fd="${n}" aria-pressed="${fDays.includes(n)}" aria-label="${DF[n-1]}">${DN[n-1]}</button>`).join('');
 $('fRem').setAttribute('aria-checked', fRem);
 $('fRemNote').textContent = fRem ? (S.lead ? `${S.lead} minutes before, on each of these days` : 'At this time on each of these days') : 'No reminder for this task';
}
function openEditor(t, preset){
 editing = t ? t.id : null;
 const v = t || preset;
 $('mTitle').textContent = t ? 'Edit task' : 'New task';
 $('fTitle').value = v.title || ''; $('fTime').value = v.time || '10:00';
 fCat = cats()[v.cat] ? v.cat : 'home'; fRem = v.remind !== false;
 fDays = [...(v.days || [sel])]; drawEditor();
 $('mDel').hidden = !t; $('fErr').textContent = '';
 openSheet('modal');
 if (!v.title) setTimeout(() => $('fTitle').focus(), 80);
}
$('fCats').addEventListener('click', e => { const b = e.target.closest('[data-fc]'); if (b) { fCat = b.dataset.fc; drawEditor(); } });
$('fDays').addEventListener('click', e => { const b = e.target.closest('[data-fd]'); if (!b) return; const n = +b.dataset.fd; fDays = fDays.includes(n) ? fDays.filter(x => x !== n) : [...fDays, n]; drawEditor(); });
$('fRem').onclick = () => { fRem = !fRem; drawEditor(); };
$('form').addEventListener('submit', e => {
 e.preventDefault();
 const title = $('fTitle').value.trim(), time = $('fTime').value;
 if (!title) { $('fErr').textContent = 'Please give the task a name.'; $('fTitle').focus(); return; }
 if (!isTime(time)) { $('fErr').textContent = 'Please pick a time.'; return; }
 if (!fDays.length) { $('fErr').textContent = 'Pick at least one day.'; return; }
 // keep days that are hidden (Sat/Sun) when editing with the weekend switched off
 const hidden = editing ? state.tasks.find(t => t.id === editing).days.filter(d => !visDays().includes(d)) : [];
 const data = {title, time, cat:fCat, days:[...new Set([...fDays, ...hidden])].sort(), remind:fRem};
 if (editing) Object.assign(state.tasks.find(t => t.id === editing), data); else state.tasks.push({id:nid(), ...data});
 save(); closeSheet('modal'); renderView(); resched();
 toast(editing ? 'Task updated' : 'Task added');
});
$('mCancel').onclick = () => closeSheet('modal');
let lastDel = null;
$('mDel').onclick = () => {
 const i = state.tasks.findIndex(t => t.id === editing); if (i < 0) return;
 lastDel = {t:state.tasks[i], i}; state.tasks.splice(i, 1);
 save(); closeSheet('modal'); renderView(); resched();
 toast('Task deleted', {label:'Undo', onClick:() => { if (lastDel) { state.tasks.splice(lastDel.i, 0, lastDel.t); lastDel = null; save(); renderView(); resched(); } }});
};
$('fab').onclick = () => {
 const nm = now().getHours()*60 + now().getMinutes();
 const time = sel === todayNum() && nm < 1380 ? fromMin(Math.ceil((nm+30)/30)*30) : '10:00';
 openEditor(null, {time, cat:'home', days:[sel]});
};

/* ================= toast ================= */
let tTimer, tAction = null;
function toast(msg, opt){
 opt = opt || {};
 $('tMsg').textContent = msg; tAction = opt.onClick || null;
 $('tUndo').textContent = opt.label || ''; $('tUndo').hidden = !opt.label;
 $('toast').classList.add('open'); clearTimeout(tTimer);
 tTimer = setTimeout(() => $('toast').classList.remove('open'), opt.ms || 4500);
}
$('tUndo').onclick = () => { const f = tAction; tAction = null; $('toast').classList.remove('open'); if (f) f(); };

/* ================= clicks in the page ================= */
document.addEventListener('click', e => {
 const b = e.target.closest('[data-act],[data-day],[data-cat]'); if (!b || b.closest('#setBody')) return;
 if (b.dataset.day) { sel = +b.dataset.day; renderPlan(); return; }
 if (b.dataset.cat) { ideaCat = b.dataset.cat; renderIdeas(); window.scrollTo(0, 0); return; }
 const id = b.dataset.id, a = b.dataset.act;
 if (a === 'toggle') toggle(id);
 else if (a === 'edit') openEditor(state.tasks.find(t => t.id === id));
 else if (a === 'add') openEditor(null, {time:parts()[+b.dataset.slot].add, cat:'home', days:[sel]});
 else if (a === 'peek') { const s = +b.dataset.slot; peek[s] = !peek[s]; renderPlan(); }
 else if (a === 'idea') { const k = b.dataset.ik, [t, tm] = IDEAS[k][+b.dataset.i]; openEditor(null, {title:t, time:tm, cat:k, days:[sel]}); }
});

/* ================= share the day's list (WhatsApp etc.) ================= */
function dayText(){
 const list = tasksFor(sel);
 const head = '*' + DF[sel-1] + '* · ' + dateFor(sel).toLocaleDateString('en-IN',{day:'numeric',month:'short'});
 const body = parts().map((s, si) => {
  const it = list.filter(t => slotOf(t.time) === si);
  return it.length ? '\n*' + s.n + '*\n' + it.map(t => (isDone(t.id, sel) ? '✅ ' : '◻️ ') + fmt(t.time) + '  ' + t.title).join('\n') : '';
 }).filter(Boolean).join('\n');
 return head + '\n' + (body || '\nNothing planned.');
}
$('shareBtn').onclick = async () => {
 const text = dayText(), title = DF[sel-1] + ' plan';
 try {
  if (Share) { await Share.share({title, text, dialogTitle:'Send the list'}); return; }
  if (navigator.share) { await navigator.share({title, text}); return; }
 } catch(err) { if (err && (err.name === 'AbortError' || /cancel/i.test(err.message||''))) return; }
 try { await navigator.clipboard.writeText(text); toast('List copied. Paste it into WhatsApp or notes.'); }
 catch(err) { location.href = 'https://wa.me/?text=' + encodeURIComponent(text); }
};

/* ================= backup ================= */
async function exportBackup(){
 const data = JSON.stringify({app:'weekday-planner', exported:new Date().toISOString(), ...state, settings:S}, null, 1);
 const name = 'weekday-planner-backup-' + ymd(now()) + '.json';
 try {
  if (NATIVE && FS && Share) {
   const r = await FS.writeFile({path:name, data, directory:'CACHE', encoding:'utf8'});
   await Share.share({title:'Weekday Planner backup', files:[r.uri], dialogTitle:'Save or send the backup'});
  } else {
   const a = document.createElement('a');
   a.href = URL.createObjectURL(new Blob([data], {type:'application/json'})); a.download = name;
   document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
   toast('Backup saved to your downloads.');
  }
 } catch(err) { if (!/cancel/i.test((err && err.message) || '')) toast('Could not save the backup.'); }
}
$('impFile').onchange = async () => {
 const f = $('impFile').files[0]; if (!f) return;
 let raw = null; try { raw = JSON.parse(await f.text()); } catch(e){}
 const oldS = S;
 if (raw && raw.settings) S = cleanSettings(raw.settings);
 const next = cleanState(raw);
 if (!next || !next.tasks.length) { S = oldS; toast('That file is not a Weekday Planner backup.'); return; }
 if (!confirm('Replace your current plan with this backup (' + next.tasks.length + ' tasks)?')) { S = oldS; return; }
 state = next; save(); saveSettings(); applySettings(); renderView(); resched();
 toast('Backup loaded: ' + next.tasks.length + ' tasks');
};

/* ================= reminders on the website (while the page is open) ================= */
let audio = null, remOn = false, current = null;
function chime(){ if (!audio || !S.chime) return; try { const t = audio.currentTime; [0,.25,.5].forEach((d,i) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = [784,988,1175][i]; g.gain.setValueAtTime(0,t+d); g.gain.linearRampToValueAtTime(.25,t+d+.02); g.gain.exponentialRampToValueAtTime(.001,t+d+.6); o.connect(g).connect(audio.destination); o.start(t+d); o.stop(t+d+.65); }); } catch(e){} }
async function webRemindersOn(){
 try { audio = audio || new (window.AudioContext||window.webkitAudioContext)(); await audio.resume(); } catch(e){ audio = null; }
 remOn = true; ui.webRem = true; saveUi(); chime();
 try { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); } catch(e){}
 $('remBtn').textContent = 'Reminders on'; $('remBtn').classList.add('on');
 toast('Reminders are on while this page stays open.');
 check();
}
function check(){
 if (!NATIVE && remOn) {
  const tn = todayNum();
  if (tn) {
   const d = now(), nm = d.getHours()*60+d.getMinutes(), day = ymd(d);
   for (const t of tasksFor(tn)) {
    if (!t.remind || isDone(t.id, tn)) continue;
    const m = toMin(t.time) - S.lead, k = day+'|'+t.id;
    if (nm < m || nm > m+60) continue;
    if (fired[k] && fired[k] > Date.now()) continue;
    fired[k] = 9e15;
    const old = ymd(new Date(Date.now()-7*864e5)); for (const key of Object.keys(fired)) if (key.slice(0,10) < old) delete fired[key];
    saveFired(); ring(t, k); break;
   }
  }
 }
 if (view === 'plan') { stats(); drawArc(); }
}
function ring(t, k){
 current = {t, k};
 $('aTime').textContent = (S.lead ? 'In '+S.lead+' min' : 'Now') + ' · ' + fmt(t.time);
 $('aTitle').textContent = t.title; $('aSnooze').textContent = 'Snooze ' + S.snooze + ' min';
 $('alarm').classList.add('open'); chime();
 try { if (Notification.permission === 'granted') new Notification(t.title, {body:fmt(t.time), icon:'icons/icon-192.png'}); } catch(e){}
 document.title = '⏰ ' + t.title;
}
function closeAlarm(){ $('alarm').classList.remove('open'); document.title = S.title || 'Weekday Planner'; current = null; }
$('aDone').onclick = () => { if (current) { setDoneKey(current.t.id, ymd(now()), true); renderView(); } closeAlarm(); };
$('aSnooze').onclick = () => { if (current) { fired[current.k] = Date.now() + S.snooze*60000; saveFired(); toast('Snoozed for ' + S.snooze + ' minutes'); } closeAlarm(); };
$('aClose').onclick = closeAlarm;

/* ================= reminders in the Android app (real notifications, even when closed) ================= */
const SNOOZE_BASE = 300000000, IOS_MAX = 60;   // IOS_MAX leaves room for snoozes under the iPhone's limit of 64
const hash = s => { let h = 0; for (const ch of s) h = (h*31 + ch.charCodeAt(0)) | 0; return Math.abs(h) % 199999 + 1; };
async function remStatus(){
 if (!LN) return {ok:false, text:''};
 let display = 'prompt', exact = 'granted';
 try { display = (await LN.checkPermissions()).display; } catch(e){}
 try { exact = (await LN.checkExactNotificationSetting()).exact_alarm || 'granted'; } catch(e){}
 const ok = display === 'granted';
 return {ok, display, exact, text: !ok ? 'Off. Tap to turn reminders on.' : exact !== 'granted' ? 'On, but they may be a few minutes late. Tap to fix.' : 'On. Reminders ring on time.'};
}
let reschedQ = Promise.resolve();
function resched(){ if (!LN) return Promise.resolve(); reschedQ = reschedQ.then(doResched).catch(e => console.warn('reschedule failed', e)); return reschedQ; }
async function registerActions(){
 // foreground: on iPhone the buttons open the app, so the tick or snooze is saved straight away
 await LN.registerActionTypes({types:[{id:'TASK', actions:[{id:'done', title:'Done', foreground:true}, {id:'snooze', title:'Snooze ' + S.snooze + ' min', foreground:true}]}]});
}
async function doResched(){
 const st = await remStatus();
 updRemUi(st);
 try { await registerActions(); } catch(e){}
 // Cancel everything scheduled before (except snoozes), then schedule afresh.
 let old = readLocal(KEY+'.ids') || [];
 try { const p = await LN.getPending(); for (const n of p.notifications || []) if (n.id < SNOOZE_BASE) old.push(n.id); } catch(e){}
 old = [...new Set(old)];
 if (old.length) await LN.cancel({notifications:old.map(id => ({id}))});
 if (!st.ok) { writeLocal(KEY+'.ids', []); return; }
 const used = new Set(), list = [], vis = visDays();
 for (const t of state.tasks) {
  if (!t.remind) continue;
  let h = hash(t.id); while (used.has(h)) h = h % 199999 + 1; used.add(h);
  for (const d of t.days) {
   if (!vis.includes(d)) continue;
   let m = toMin(t.time) - S.lead, day = d;
   if (m < 0) { m += 1440; day = d === 1 ? 7 : d - 1; }
   list.push({
    id: h*10 + d,
    title: t.title,
    body: (S.lead ? 'In ' + S.lead + ' min · ' : '') + fmt(t.time) + ' · ' + catOf(t).n,
    channelId: 'reminders', actionTypeId: 'TASK',
    smallIcon: 'ic_stat_sun', iconColor: S.accent.toUpperCase(),
    extra: {taskId:t.id, day:d},
    isExactNotification: st.exact === 'granted',
    sound: IOS ? 'default' : undefined,
    schedule: {on:{weekday: day === 7 ? 1 : day + 1, hour:Math.floor(m/60), minute:m%60, second:0}, allowWhileIdle:true}
   });
  }
 }
 if (IOS && list.length > IOS_MAX) {
  // An iPhone keeps at most 64 waiting reminders. Keep the soonest ones; the rest are set the next time the app opens.
  const nowD = now(), nowDay = dayNumOf(nowD), nowM = nowD.getHours()*60 + nowD.getMinutes();
  const ahead = n => { const day = n.schedule.on.weekday === 1 ? 7 : n.schedule.on.weekday - 1, m = n.schedule.on.hour*60 + n.schedule.on.minute; let d = (day - nowDay + 7) % 7; if (d === 0 && m <= nowM) d = 7; return d*1440 + m - nowM; };
  list.sort((a, b) => ahead(a) - ahead(b)); list.length = IOS_MAX;
 }
 if (list.length) await LN.schedule({notifications:list});
 writeLocal(KEY+'.ids', list.map(n => n.id));
}
function updRemUi(st){
 if (!NATIVE) return;
 $('remBtn').textContent = st.ok ? 'Reminders on' : 'Turn on reminders';
 $('remBtn').classList.toggle('on', st.ok);
}
async function snooze(n){
 await LN.schedule({notifications:[{
  id: SNOOZE_BASE + (n.id % SNOOZE_BASE), title: n.title, body: 'Snoozed · ' + (n.body || ''),
  channelId:'reminders', actionTypeId:'TASK', smallIcon:'ic_stat_sun', iconColor:S.accent.toUpperCase(), sound: IOS ? 'default' : undefined,
  extra: n.extra || {}, isExactNotification:false, schedule:{at:new Date(Date.now() + S.snooze*60000), allowWhileIdle:true}
 }]});
}
async function clearDelivered(taskId){
 if (!LN) return;
 try { const r = await LN.getDeliveredNotifications(); const n = (r.notifications || []).filter(x => x.extra && x.extra.taskId === taskId); if (n.length) await LN.removeDeliveredNotifications({notifications:n}); } catch(e){}
}
async function onAction(ev){
 const n = ev.notification || {}, ex = n.extra || {};
 const task = state.tasks.find(t => t.id === ex.taskId);
 if (ev.actionId === 'done' && task) {
  setDoneKey(task.id, ymd(now()), true);
  sel = todayNum() || sel; go('plan'); toast('Marked done: ' + task.title);
 } else if (ev.actionId === 'snooze') {
  try { await snooze(n); toast('Snoozed for ' + S.snooze + ' minutes'); } catch(e){ console.warn('snooze', e && e.message || e); toast('Could not snooze this reminder.'); }
 } else if (task) { sel = todayNum() || +ex.day || sel; go('plan'); }
 try { await LN.removeDeliveredNotifications({notifications:[n]}); } catch(e){}
}

/* first-run welcome and reminder setup */
function showStep(n){ ['wStep1','wStep2','wStep3'].forEach((id,i) => $(id).hidden = i !== n-1); openSheet('welcome'); }
async function reminderFlow(){ const st = await remStatus(); showStep(!st.ok ? 1 : st.exact !== 'granted' ? 2 : 3); }
function finishWelcome(){ closeSheet('welcome'); ui.welcomed = true; saveUi(); resched(); if (view === 'settings') renderSettings(); }
const waitingOnStep1 = () => $('welcome').classList.contains('open') && !$('wStep1').hidden;
$('wAllow').onclick = async () => {
 const asked = LN.requestPermissions().catch(e => console.warn('permission request', e));
 // Some phones are slow to pass on the answer (or lose it): also look for ourselves every second.
 const seen = (async () => {
  for (let i = 0; i < 120; i++) {
   await new Promise(r => setTimeout(r, 1000));
   if (!waitingOnStep1() || (await remStatus()).ok) return;
  }
  return new Promise(() => {});
 })();
 await Promise.race([asked, seen]);
 if (!waitingOnStep1()) return;   // already moved on
 // ask Android what was actually allowed, rather than trusting the dialog's answer
 let st = await remStatus();
 if (!st.ok) { await new Promise(r => setTimeout(r, 600)); st = await remStatus(); }
 if (!st.ok) {
  finishWelcome();
  toast('Reminders are off. To allow them: ' + (IOS ? 'Settings › Notifications › Weekday Planner' : 'Settings › Apps › Weekday Planner › Notifications') + '.', {ms:9000});
  return;
 }
 showStep(st.exact !== 'granted' ? 2 : 3); resched();
};
// Back from Android's permission dialog: if the answer is slow to arrive, move on anyway once reminders are allowed.
async function welcomeCatchUp(){
 if (!waitingOnStep1()) return;
 await new Promise(r => setTimeout(r, 1500));
 if (!waitingOnStep1()) return;
 const st = await remStatus();
 if (st.ok) showStep(st.exact !== 'granted' ? 2 : 3);
}
$('wExact').onclick = async () => { try { await LN.changeExactNotificationSetting(); } catch(e){} showStep(3); resched(); };
$('wLater').onclick = () => { showStep(3); resched(); };
$('wSkip').onclick = finishWelcome;
$('wDone').onclick = finishWelcome;
$('remBtn').onclick = () => { if (NATIVE) reminderFlow(); else if (!remOn) webRemindersOn(); else toast('Reminders are on while this page stays open.'); };

async function setupNative(){
 if (!IOS) {
  try { if (Device) BRAND = brandOf((await Device.getInfo()).manufacturer); } catch(e){}
  $('wTip').innerHTML = tipHtml();
  if (view === 'settings') renderSettings();
 }
 if (!IOS) { try { await LN.createChannel({id:'reminders', name:'Task reminders', description:'A reminder at each task time', importance:5, visibility:1, vibration:true, lights:true, lightColor:'#F5A524'}); } catch(e){ console.warn(e); } }
 try { await registerActions(); } catch(e){ console.warn(e); }
 try { await LN.addListener('localNotificationActionPerformed', onAction); } catch(e){ console.warn(e); }
 if (App) {
  App.addListener('backButton', () => {
   const open = openSheets();
   if (open.length) { const m = open[open.length-1]; if (m.id === 'welcome') finishWelcome(); else closeSheet(m.id); }
   else if ($('alarm').classList.contains('open')) closeAlarm();
   else if (view !== 'plan') go('plan');
   else App.minimizeApp();
  });
  App.addListener('resume', () => { renderView(); resched(); checkUpdate(); welcomeCatchUp(); });
 }
 const st = await remStatus();
 updRemUi(st);
 if (!st.ok && !ui.welcomed) showStep(1);
 resched();
 updatedNotice();
 checkUpdate();
}

/* ================= app updates =================
   Each release on GitHub carries the Android app, the iPhone app and app-update-X.Y.Z.zip (the
   app's screens and features). When a release has the same first two numbers as the installed app
   (1.1.0 → 1.1.4), the app downloads the zip quietly and switches to it the next time it is opened:
   no taps needed. A release with new first numbers (1.1 → 1.2) changes the app's native parts, so
   the app shows "A new version of the app is ready" with a Download button instead. */
const newer = (a, b) => { const p = s => s.replace(/^v/, '').split(/[.-]/).slice(0,3).map(n => parseInt(n,10) || 0); const x = p(a), y = p(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const series = v => String(v || '').replace(/^v/, '').split(/[.-]/).slice(0,2).join('.');
let updating = false;
async function checkUpdate(){
 if (!/^\d+\.\d+\.\d+$/.test(VERSION) || updating) return;   // only release builds check
 updating = true;
 try {
  let installed = VERSION;   // the version of the installed app itself (not of a live update)
  try { if (App && App.getInfo) installed = (await App.getInfo()).version || VERSION; } catch(e){}
  if (Date.now() - (ui.lastUpdateCheck || 0) >= 3*3600e3) {
   const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', {headers:{Accept:'application/vnd.github+json'}});
   if (!r.ok) return;
   const rel = await r.json(), assets = rel.assets || [];
   const pkg = assets.filter(a => (IOS ? /\.ipa$/i : /\.apk$/i).test(a.name)).sort((a, b) => a.name.length - b.name.length)[0];
   const web = assets.find(a => /^app-update-\d+\.\d+\.\d+\.zip$/.test(a.name));
   Object.assign(ui, {lastUpdateCheck:Date.now(), updateTag:rel.tag_name, updateUrl:pkg ? pkg.browser_download_url : rel.html_url, webUrl:web ? web.browser_download_url : '', webSum:web && /^sha256:[0-9a-f]{64}$/i.test(web.digest || '') ? web.digest.slice(7) : ''}); saveUi();
  }
  const tag = ui.updateTag;
  if (!tag || !newer(tag, VERSION)) return;
  const tries = (ui.liveTries || {})[tag] || 0;
  if (Updater && ui.webUrl && ui.webSum && series(tag) === series(installed) && tries < 2) {
   if (ui.liveReady === tag) return;   // already downloaded; it switches on when the app is next opened
   ui.liveTries = {[tag]: tries + 1}; saveUi();
   const b = await Updater.download({url:ui.webUrl, version:tag.replace(/^v/, ''), checksum:ui.webSum});
   await Updater.next({id:b.id});
   ui.liveReady = tag; saveUi();
   return;
  }
  toast('A new version of the app is ready.', {label:'Download', ms:15000, onClick:() => { location.href = ui.updateUrl; }});
 } catch(e){ console.warn('update check', e && e.message || e); }
 finally { updating = false; }
}
function updatedNotice(){
 if (!NATIVE) return;
 if (ui.ranVersion && ui.ranVersion !== VERSION && newer(VERSION, ui.ranVersion)) setTimeout(() => toast('The app was updated to version ' + VERSION + '.', {ms:6000}), 1200);
 if (ui.ranVersion !== VERSION) { ui.ranVersion = VERSION; ui.liveReady = null; saveUi(); }
}

/* ================= "Get the app" pop-up (website only) =================
   Android: downloads the real app (Android then asks the person to confirm the install).
   iPhone and iPad: how to add the planner to the Home Screen.
   Computers and other browsers: the browser's own install, when it offers one. */
const ANDROID_WEB = !NATIVE && /Android/i.test(navigator.userAgent);
const IOS_WEB = !NATIVE && (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const STANDALONE = !NATIVE && ((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
let pwaPrompt = null;
function openInstall(){
 const pwa = !ANDROID_WEB && !IOS_WEB && !!pwaPrompt;
 $('gAndroid').hidden = !ANDROID_WEB; $('gIos').hidden = !IOS_WEB; $('gPwa').hidden = !pwa;
 $('gOther').hidden = ANDROID_WEB || IOS_WEB || pwa;
 $('gSteps').hidden = !ui.apkTapped;
 openSheet('install');
}
// The pop-up comes up by itself only once: once on this device, and once for a signed-in account.
let accountsReady = false;   // set once we know whether someone is signed in (see initAccounts)
function offerWhenReady(tries = 0){
 // wait until we know who is signed in, and for their account's settings, so it is once per account
 if ((!accountsReady || (user && firstSnap)) && tries < 25) { setTimeout(() => offerWhenReady(tries + 1), 400); return; }
 if (NATIVE || STANDALONE || ui.appOffered || S.appOffered) return;
 if (!ANDROID_WEB && !IOS_WEB && !pwaPrompt) return;
 if (openSheets().length) { setTimeout(() => offerWhenReady(tries), 1500); return; }
 markOffered();
 openInstall();
}
function markOffered(){
 ui.appOffered = true; saveUi();
 if (S.appOffered) return;
 S.appOffered = true; saveSettings();
 if (user && !firstSnap) touch();   // signed in: save it to the account (otherwise it goes up with the next sign-in)
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); pwaPrompt = e; if (!ANDROID_WEB) setTimeout(offerWhenReady, 1200); });
addEventListener('appinstalled', () => { pwaPrompt = null; closeSheet('install'); });
$('gApk').onclick = async e => {
 // Ask GitHub for the newest release's app file, so the download never depends on one exact name.
 // If GitHub cannot be asked, the button's own link (the newest WeekdayPlanner.apk) is used.
 e.preventDefault();
 const btn = $('gApk'); let url = btn.href;
 btn.textContent = 'Getting the app…';
 try {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
  const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', {headers:{Accept:'application/vnd.github+json'}, signal:ctl.signal});
  clearTimeout(t);
  if (r.ok) { const rel = await r.json(), a = (rel.assets || []).filter(x => /\.apk$/i.test(x.name)).sort((x, y) => x.name.length - y.name.length)[0]; if (a) url = a.browser_download_url; }
 } catch(err){}
 ui.apkTapped = Date.now(); saveUi();
 $('gSteps').hidden = false; btn.textContent = 'Download again';
 location.href = url;
};
$('gPwaBtn').onclick = async () => { if (!pwaPrompt) return; pwaPrompt.prompt(); try { await pwaPrompt.userChoice; } catch(e){} pwaPrompt = null; closeSheet('install'); };
$('gLater').onclick = () => closeSheet('install');
$('getAppLink').onclick = openInstall;

/* ================= accounts and sync (Firebase) =================
   Sign in once with Google and stay signed in. The plan, ticks and settings are kept in
   Firestore at users/{uid} and follow you to every phone, tablet and the website.
   The device keeps its own copy too, so everything works offline. */
const FB_CONFIG = window.FIREBASE_CONFIG || null;
const FA = plugin('FirebaseAuthentication');
const ACCOUNTS = !!FB_CONFIG && (!NATIVE || !!FA);   // the app needs its Google sign-in part; without it, no account features
const LOCAL_ONLY = ['size', 'density'];          // text size and spacing stay per device
let fb = null, fbAuth = null, fbDb = null, user = null, unsub = null, pushTimer = null, syncState = 'off', lastSync = 0, firstSnap = true;
async function initAccounts(){
 if (!ACCOUNTS) { accountsReady = true; return; }
 try { fb = await import('./vendor/firebase.js'); } catch(e){ console.warn('accounts unavailable', e); accountsReady = true; return; }
 const app = fb.initializeApp(FB_CONFIG);
 fbAuth = fb.initializeAuth(app, NATIVE
  ? {persistence:[fb.indexedDBLocalPersistence, fb.browserLocalPersistence]}
  : {persistence:[fb.indexedDBLocalPersistence, fb.browserLocalPersistence], popupRedirectResolver:fb.browserPopupRedirectResolver});
 fbDb = fb.initializeFirestore(app, {localCache: fb.persistentLocalCache()});
 fb.onAuthStateChanged(fbAuth, u => { user = u; accountsReady = true; onUser(); });
 if (!NATIVE) fb.getRedirectResult(fbAuth).catch(e => console.warn(e));
 if (view === 'settings') renderSettings();
}
function accountHtml(){
 if (!ACCOUNTS) return '';
 if (!user) return `<div class="sec acct"><h4>Account</h4>
  <p class="prev">Sign in to keep your plan safe and the same on your phone, tablet and the website. You stay signed in.</p>
  <button type="button" class="gbtn" id="signInBtn"${fb?'':' disabled'}><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.7-4.1-13.6-9.8l-7.8 6.1C6.6 42.6 14.6 48 24 48z"/></svg><span>${fb?'Sign in with Google':'Loading…'}</span></button>
 </div>`;
 const pic = user.photoURL ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer">` : `<span>${esc((user.displayName||user.email||'?')[0].toUpperCase())}</span>`;
 return `<div class="sec acct"><h4>Account</h4>
  <div class="who"><div class="av">${pic}</div><div><b>${esc(user.displayName || 'Signed in')}</b><span>${esc(user.email || '')}</span></div></div>
  <p class="sync ${syncState}" id="syncNote">${syncText()}</p>
  <button type="button" class="sbtn" id="signOutBtn"><div><b>Sign out</b><span>Your plan stays on this device, but stops syncing.</span></div></button>
 </div>`;
}
function syncText(){
 if (syncState === 'ok') return 'Saved to your account' + (lastSync ? ' · ' + new Date(lastSync).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}) : '');
 if (syncState === 'syncing') return 'Syncing…';
 if (syncState === 'offline') return 'Offline. Changes will sync when you are back online.';
 if (syncState === 'error') return 'Could not sync right now. Your plan is safe on this device.';
 return '';
}
function setSync(st){ syncState = st; if (st === 'ok') lastSync = Date.now(); const el = $('syncNote'); if (el) { el.textContent = syncText(); el.className = 'sync ' + st; } }
async function signIn(){
 if (!fb) return;
 try {
  if (NATIVE) {
   if (!FA) throw new Error('Google sign-in is not available in this version of the app.');
   const r = await googleOnPhone();
   const tok = r && r.credential && r.credential.idToken;
   if (!tok) throw new Error('Google did not return a sign-in.');
   const cred = fb.GoogleAuthProvider.credential(tok);
   try { await fb.signInWithCredential(fbAuth, cred); }
   catch(e){   // a phone that has only just come online: one more try before giving up
    if (!/network-request-failed/.test(e.code || '')) throw e;
    await new Promise(ok => setTimeout(ok, 2000));
    await fb.signInWithCredential(fbAuth, cred);
   }
  } else {
   const p = new fb.GoogleAuthProvider(); p.setCustomParameters({prompt:'select_account'});
   try { await fb.signInWithPopup(fbAuth, p); }
   catch(e){ if (/popup-blocked|operation-not-supported|popup-closed-by-browser/.test(e.code || '')) await fb.signInWithRedirect(fbAuth, p); else throw e; }
  }
 } catch(e) {
  const why = String((e && (e.code || e.message)) || e || '').replace(/^Firebase: /, '').trim();
  if (isCancel(e)) return;
  console.warn('sign-in', e);
  toast(signInHelp(why) + (why ? ' (' + why.slice(0, 160) + ')' : ''), {ms:15000});
 }
}
const isCancel = e => /cancel|popup-closed-by-user|12501/i.test(((e && e.code) || '') + ' ' + ((e && e.message) || ''));
// Android: Google's newer sign-in sheet (Credential Manager) fails on some phones, depending on the make
// and its settings. When it fails for any reason other than the person backing out, open the classic
// Google account chooser instead, which works on every phone with Google Play services.
async function googleOnPhone(){
 try { return await FA.signInWithGoogle(); }
 catch(e1){
  if (IOS || isCancel(e1)) throw e1;
  console.warn('sign-in: the Google sign-in sheet failed, trying the account chooser', e1);
  try { return await FA.signInWithGoogle({useCredentialManager: false}); }
  catch(e2){
   if (isCancel(e2)) throw e2;
   const r1 = String(e1.code || e1.message || e1), r2 = String(e2.code || e2.message || e2);
   throw new Error(r2 === r1 ? r2 : r2 + '; first try: ' + r1);
  }
 }
}
// Say what went wrong, in plain words; the short reason in brackets helps when someone asks for help.
function signInHelp(why){
 if (navigator.onLine === false || /network-request-failed|network ?error|timed? ?out|UnknownHost|unreachable|ERR_INTERNET/i.test(why)) return 'Could not reach Google. Check the internet connection and try again.';
 if (/no credential|NoCredential|no google account|account.*not found/i.test(why)) return 'No Google account found on this phone. Add one in the phone\'s Settings › Accounts, then try again.';
 if (/play services|GooglePlayServices|SERVICE_VERSION_UPDATE|update google/i.test(why)) return 'Google Play services needs an update. Update it from the Play Store, then try again.';
 if (/popup-blocked/i.test(why)) return 'The browser blocked the sign-in window. Allow pop-ups for this site and try again.';
 return 'Sign-in did not work. Please try again.';
}
async function signOutNow(){
 if (!confirm('Sign out? Your plan stays on this device but stops syncing.')) return;
 try { if (FA) await FA.signOut(); } catch(e){}
 try { await fb.signOut(fbAuth); } catch(e){}
 toast('Signed out');
}
function onUser(){
 if (unsub) { unsub(); unsub = null; }
 if (view === 'settings') renderSettings(); else if (view === 'plan') renderPlan();
 if (!user) { setSync('off'); return; }
 setSync('syncing'); firstSnap = true;
 const ref = fb.doc(fbDb, 'users', user.uid);
 unsub = fb.onSnapshot(ref, {includeMetadataChanges:true}, snap => {
  if (snap.metadata.hasPendingWrites) { setSync(navigator.onLine === false ? 'offline' : 'syncing'); return; }
  if (snap.metadata.fromCache && firstSnap) return;            // wait for the server's copy on first load
  const d = snap.exists() ? snap.data() : null;
  if (d && d.rev) seenRev = Math.max(seenRev, d.rev);
  if (firstSnap) { firstSnap = false; firstSync(d); }
  else if (d && (d.rev || 0) > localRev) applyRemote(d);
  else if (d && (d.rev || 0) < localRev) pushSoon();   // the account has an older copy than this device: bring it up to date
  setSync(snap.metadata.fromCache ? 'offline' : 'ok');
 }, err => { console.warn(err); setSync('error'); });
}
function firstSync(d){
 const linked = ui.syncedUid === user.uid;
 if (!d || !d.plan) { pushNow(); }
 else if (linked || !state.updated) { if ((d.rev || 0) > localRev) applyRemote(d); else if (localRev > (d.rev || 0)) pushNow(); }
 else {
  const n = Array.isArray(d.plan.tasks) ? d.plan.tasks.length : 0;
  if (confirm(`Your account already has a saved plan (${n} tasks). Use it on this device?\n\nChoose Cancel to keep this device's plan and save it to your account instead.`)) applyRemote(d, true);
  else { touch(); }
 }
 if (!linked) toast('Signed in as ' + (user.displayName || user.email) + '. Your plan now syncs.', {ms:6000});
 ui.syncedUid = user.uid; saveUi();
 if (ui.appOffered && !S.appOffered) { S.appOffered = true; saveSettings(); touch(); }
}
function syncedSettings(){ const o = copy(S); LOCAL_ONLY.forEach(k => delete o[k]); return o; }
function applyRemote(d, force){
 if (!force && (d.rev || 0) <= localRev) return;
 const next = cleanState(d.plan);
 if (d.settings) { const keep = {}; LOCAL_ONLY.forEach(k => keep[k] = S[k]); S = cleanSettings({...d.settings, ...keep}); writeLocal(KEY+'.settings', S); writePref(KEY+'.settings', S); }
 if (next) { state = next; persist(); }
 localRev = d.rev || Date.now(); writeLocal(KEY+'.rev', localRev);
 $('sampleNote').hidden = !!state.updated;
 applySettings(); renderView(); resched();
}
function pushSoon(){ if (!fb || !user) return; clearTimeout(pushTimer); pushTimer = setTimeout(pushNow, 700); }
function pushNow(){
 if (!fb || !user) return;
 clearTimeout(pushTimer);
 if (!localRev) { localRev = Date.now(); writeLocal(KEY+'.rev', localRev); }
 setSync('syncing');
 fb.setDoc(fb.doc(fbDb, 'users', user.uid), {plan:JSON.parse(JSON.stringify(state)), settings:syncedSettings(), rev:localRev, savedAt:fb.serverTimestamp(), from:NATIVE?'app':'web', v:1})
  .then(() => setSync('ok')).catch(e => { console.warn(e); setSync('error'); });
}
addEventListener('online', () => { if (user) pushSoon(); });

/* ================= start ================= */
async function start(){
 await load();
 applySettings();
 sel = todayNum() || 1;
 $('sampleNote').hidden = !!state.updated;
 go('plan');
 if (!NATIVE && ui.webRem) { remOn = true; $('remBtn').textContent = 'Reminders on'; $('remBtn').classList.add('on'); }
 if (!NATIVE && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
 setInterval(check, 20000); setTimeout(check, 1500);
 if (NATIVE && LN) setupNative();
 initAccounts();
 if (!NATIVE) setTimeout(offerWhenReady, 1500);
}
start();
})();
